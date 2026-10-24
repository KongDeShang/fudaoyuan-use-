import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { MAX_ATTACH_MB } from '../src/renderer/src/utils/policy'
import { MAX_BYTES } from '../src/main/docsIpc.js'

/**
 * 政策页与导入弹窗的接线（批次七 · 7A）。
 *
 * 和 docsView.test.js 一样，这里读源码而不是挂载组件：vitest 跑在 node 环境，
 * 而这几条要钉的都是"源码里有没有出现某个东西""两个值的先后顺序"。
 *
 * 钉的是四件**能静默坏掉**的事：
 *   ① 「标签」的候选项是**实时**从库里读的（写成普通数组或裸传 computed，
 *      要么候选永远停在打开这一页时的那几个，要么整页/整个弹窗打不开）。
 *   ② 附件清单没读到过时，不许把"不确定"说成"文件丢了" —— 那会让整屏记录
 *      都亮起"附件不在这台电脑上"，而真相只是某一问失败了。
 *   ③ 删记录要连附件一起删，而且**在用户按下确认之前**就把这件事说清楚。
 *   ④ 附件落盘失败时不能硬存记录，否则库里会出现一条"声称有附件、文件却不在"
 *      的记录 —— 那是这个功能最不该有的状态。
 */

const ROOT = path.resolve(__dirname, '..')
/**
 * 去掉注释后再断言（与 docsView.test.js 同一套写法）。
 *
 * 这几个组件里恰好都有"把过去的错法写在注释里"的地方 —— 比如导入弹窗那段
 * `/只入库了前/.test(parseNote)` 的说明。那注释是**好**注释：它记下了为什么
 * 判据不能是文案。但"不许拿文案当判据"这条规则如果连着注释一起查，
 * 就会因为这段正确的注释而变红，最后只能被改松到什么都拦不住。
 */
const stripComments = (src) =>
  src.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const read = (p) => stripComments(fs.readFileSync(path.join(ROOT, p), 'utf8'))

const VIEW = 'src/renderer/src/views/Policy.vue'
const DIALOG = 'src/renderer/src/components/policy/PolicyImportDialog.vue'
const BRIDGE = 'src/renderer/src/utils/ebridge.js'

describe('政策页真的有入口了', () => {
  it('四个附件通道在界面上都有调用方（否则就是"功能在、界面是死的"）', () => {
    const src = read(VIEW) + read(DIALOG)
    for (const fn of ['addPolicyFile', 'openPolicyFile', 'deletePolicyFile', 'listPolicyFiles']) {
      expect(src, `${fn} 在界面上没人调用`).toContain(fn)
    }
  })

  it('ebridge 四个包装都在，且非 Electron 环境老实返回做不到', () => {
    const src = read(BRIDGE)
    for (const fn of ['addPolicyFile', 'openPolicyFile', 'deletePolicyFile', 'listPolicyFiles']) {
      expect(src).toContain(`export async function ${fn}`)
    }
    expect(src).toContain("policy?.addFile")
  })

  it('导入入口与手动新增都在（导入是这一批的主角，手动那条不能因此消失）', () => {
    const src = read(VIEW)
    expect(src).toContain('PolicyImportDialog')
    expect(src).toContain('importRef')
    expect(src).toContain('openAdd')
  })
})

describe('① 标签候选项来自库里，而且是「实时读」的', () => {
  it('knownTags 是从库里算出来的', () => {
    expect(read(VIEW), '找不到 knownTags 的定义').toContain('const knownTags =')
  })

  it('formFields 的标签选项写成**函数形式**，不裸传那个 computed', () => {
    // 这里以前是 `options: knownTags`，踩了两个坑：
    //   · formFields 是普通数组、setup 里只求值一次 —— 打开这一页时库里有多少标签，
    //     候选就永远是那几个，新加的标签选不出来；
    //   · 反过来说它必须定义在 formFields 之前，写反就是 TDZ 的 ReferenceError，
    //     整页打不开（这一条最早就是为它钉的）。
    // 改成箭头之后求值推迟到渲染时：TDZ 没了、候选也跟着库走。
    // 但**必须带 .value** —— 少写这一截，resolveOptions 拿到的就是我们自己算出来的
    // computed 对象，Element Plus 会拿它去序列化键，抛「Converting circular structure
    // to JSON」，打开「手动新增」就弹崩溃提示（真发生过）。
    const src = read(VIEW)
    expect(src, '标签选项不再是函数形式了').toContain('options: () => knownTags.value')
  })

  it('标签字段走的是 EditorModal 的 tags 类型，而不是一个免费的 input', () => {
    expect(read(VIEW)).toMatch(/type: 'tags'/)
    expect(read('src/renderer/src/components/modal/EditorModal.vue')).toContain("field.type === 'tags'")
  })
})

describe('② 没读到清单时不许说"文件丢了"', () => {
  it('filePresent 有一道 filesKnown 门闩', () => {
    const src = read(VIEW)
    expect(src).toContain('filesKnown')
    expect(src).toMatch(/if \(!filesKnown\.value\) return true/)
  })

  it('清单只在**读成功之后**才算数（失败时退回"不确定"，不是空集合）', () => {
    const src = read(VIEW)
    const fn = src.slice(src.indexOf('async function refreshFiles'), src.indexOf('function filePresent'))
    expect(fn).toMatch(/filesKnown\.value = true/)
    // 失败那一支不得把它置真
    expect(fn).toMatch(/catch[\s\S]*filesKnown\.value = false/)
  })
})

describe('③ 删记录要连附件一起删，且提前说清', () => {
  it('onAfterDelete 删附件', () => {
    const src = read(VIEW)
    expect(src).toMatch(/onAfterDelete/)
    expect(src).toMatch(/deletePolicyFile\(\{ storedName: record\.file\.storedName \}\)/)
  })

  it('确认文案在按下确认之前就点明附件会被删掉', () => {
    const src = read(VIEW)
    const fn = src.slice(src.indexOf('confirmText:'), src.indexOf('const knownTags'))
    expect(fn).toContain('附件')
    expect(fn).toMatch(/record\?\.file/)
  })

  it('「附件早就不在」与「刚删掉」分得开', () => {
    const src = read(VIEW)
    expect(src).toMatch(/res\.removed === false/)
    expect(src).toContain('附件早就不在本机')
  })
})

describe('④ 附件没存下就不许硬存记录', () => {
  it('addPolicyFile 失败时 return，不往下写记录', () => {
    const src = read(DIALOG)
    const block = src.slice(src.indexOf('const res = await addPolicyFile'), src.indexOf('attached = {'))
    expect(block).toMatch(/res\.ok === false/)
    expect(block, '落盘失败必须当场 return，否则会留下一条指向空文件的记录').toMatch(/\breturn\b/)
    expect(block).not.toContain('store.policy.push')
  })

  it('先落盘、再通过 mutation 写记录（顺序反了就会留下指向空文件的记录）', () => {
    const src = read(DIALOG)
    expect(src.indexOf('addPolicyFile')).toBeLessThan(src.indexOf('mutation.createRecord'))
  })

  it('入库走 mutation，由统一写入层负责审计和标脏', () => {
    const src = read(DIALOG)
    expect(src).toContain("collection: 'policy'")
    expect(src).toContain("auditExtra: { action: '导入' }")
    expect(src).not.toContain('store.policy.push')
  })
})

describe('体积上限三处同源', () => {
  it('弹窗用的是 policy.js 的 MAX_ATTACH_MB，不是自己写死一个数', () => {
    const src = read(DIALOG)
    expect(src).toContain('MAX_ATTACH_MB')
    // 自己再定一份就成了三个数各说各话：界面放行、主进程拒收
    expect(src).not.toMatch(/const MAX_ATTACH/)
    expect(src).toMatch(/from '\.\.\/\.\.\/utils\/policy'/)
  })

  it('那个数等于主进程的 64MB', () => {
    expect(MAX_ATTACH_MB * 1024 * 1024).toBe(MAX_BYTES)
  })
})

describe('解析状态在界面上说得清', () => {
  it('提不出字会显示出来（用户才知道为什么检索找不到它）', () => {
    const src = read(DIALOG)
    expect(src).toContain('parseNote')
    expect(src).toMatch(/unsupportedNote/)
  })

  it('截断与否用解析器给的布尔值判断，不是拿文案做正则', () => {
    const src = read(DIALOG)
    // 映射现在只有一份（7C 起详情抽屉的「替换文件」「现在提取」共用它）：
    // 弹窗把解析结果整份递给 parsedFromResult，不再自己拼
    // `truncated: parseResult.value.truncated` 那样的字面量。
    expect(src).toMatch(/parsedFromResult\(parseResult\.value\)/)
    expect(src, '不许拿给用户看的文案当判据').not.toMatch(/test\(parseNote/)
    // 那条规则跟着映射搬到了 utils/policy.js —— 到这里接着钉住它
    const pol = read('src/renderer/src/utils/policy.js')
    expect(pol).toMatch(/truncated: !!result\.truncated/)
  })

  it('正文预览只是预览，不预填进「正文」字段（否则同一段文字存两份）', () => {
    const src = read(DIALOG)
    const meta = src.slice(src.indexOf('const form = reactive'), src.indexOf('const rules ='))
    expect(meta).not.toContain('content')
  })
})
