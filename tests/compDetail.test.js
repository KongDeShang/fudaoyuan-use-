import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  splitCompClass, compClassLabel, compClassKind, compClassTone, isKnownCompClass
} from '../src/renderer/src/utils/compClass'
import { COMP_CLASSES } from '../src/renderer/src/utils/constants/status'

/**
 * 竞赛专项（批次七 · 7F）。
 *
 * 计划里那三行拆开就是这里的每一组断言：
 *   · 竞赛条目字段：类别（A/B/C 类 + A1/A2/A3 级）、通知文件（上传）、官网链接
 *   · 详情页三样并列（类别徽标 / 查看通知文件 / 访问官网）
 *   · 竞赛列表卡片显示类别
 *   · 验收：竞赛详情三样齐全，外链可用
 *
 * 源码扫描而不是挂载组件：要钉的是"源码里有没有出现某个东西"和"两件事的先后
 * 顺序"（与 policyView.test.js 同一套写法）。
 */

const ROOT = path.resolve(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

const DRAWER = 'src/renderer/src/components/comp/CompDetailDrawer.vue'
const TAG = 'src/renderer/src/components/comp/CompClassTag.vue'
const VIEW = 'src/renderer/src/views/Comp.vue'
const BRIDGE = 'src/renderer/src/utils/ebridge.js'
const PRELOAD = 'src/preload/index.js'

// ---------------------------------------------------------------- 类别读数

describe('竞赛类别的读数（A/B/C 类 + 分级）', () => {
  it("'A1' 拆成一个字母 + 一个数字", () => {
    expect(splitCompClass('A1')).toEqual({ letter: 'A', level: '1' })
    expect(splitCompClass('C3')).toEqual({ letter: 'C', level: '3' })
  })

  it('小写和前后空格也认（用户手打进来的就是这种）', () => {
    expect(splitCompClass(' b2 ')).toEqual({ letter: 'B', level: '2' })
  })

  it('可读的那份把两个维度都写出来', () => {
    expect(compClassLabel('A1')).toBe('A 类 · 1 级')
    expect(compClassKind('A1')).toBe('A 类')
  })

  it('认不出来的**原样返回**，不猜它是哪一类', () => {
    // 老数据里这个字段允许是自由文本（它一直是可选的），
    // 把 '国家级' 硬拆成字母数字只会造出一个假类别
    for (const v of ['国家级', 'A', 'A4', 'D1', '1A', '']) {
      expect(splitCompClass(v), `${v} 被当成了合法编码`).toBe(null)
      expect(isKnownCompClass(v)).toBe(false)
    }
    expect(compClassLabel('国家级')).toBe('国家级')
    expect(compClassKind('国家级')).toBe('')
  })

  it('三档配色分得开，认不出的走默认档', () => {
    expect(compClassTone('A1')).toBe('a')
    expect(compClassTone('B3')).toBe('b')
    expect(compClassTone('C2')).toBe('c')
    expect(compClassTone('国家级')).toBe('x')
  })

  it('库里那 9 个编码一个不落地都认得出来', () => {
    // 这条是防"改了 COMP_CLASSES 却没改这里的正则"：两边必须同步
    expect(COMP_CLASSES.length).toBeGreaterThan(0)
    for (const c of COMP_CLASSES) {
      expect(isKnownCompClass(c), `${c} 认不出来`).toBe(true)
    }
    expect(COMP_CLASSES.filter(isKnownCompClass).length).toBe(COMP_CLASSES.length)
  })
})

// ---------------------------------------------------------------- 详情三样

describe('详情页三样并列（类别徽标 / 通知文件 / 官网链接）', () => {
  const src = read(DRAWER)

  it('三块都在，标题就是计划里那三样', () => {
    const titles = [...src.matchAll(/class="cd-block__title">([^<]+)</g)].map((m) => m[1].trim())
    expect(titles).toEqual(['竞赛类别', '通知文件', '官网链接'])
  })

  it('三块是**并排**的，不是换行堆叠', () => {
    // 挤成一行两块、第三块掉到下一行，读起来就不是"三样并列"了
    expect(src).toMatch(/\.cd-three\s*\{[^}]*display:\s*grid/)
    expect(src).toMatch(/\.cd-three\s*\{[^}]*grid-template-columns:\s*repeat\(3,/)
  })

  it('类别徽标用的是共用组件（四处使用的徽标只有一份样式）', () => {
    expect(src).toContain('CompClassTag')
    expect(read(TAG)).toContain('comp-class-tag {')
    // 列表页不再自带一份徽标样式
    expect(read(VIEW), 'Comp.vue 里又出现了第二份徽标样式').not.toMatch(/^\.comp-class-tag\s*\{/m)
  })

  it('类别旁边给了可读的那份（光看 A1 不知道是什么意思）', () => {
    expect(src).toContain('compClassLabel')
    expect(src).toContain('cd-class__label')
  })
})

// ---------------------------------------------------------------- 官网链接

describe('官网链接：是 http/https 才做成链接', () => {
  const src = read(DRAWER)

  it('走的是共用那个 safeUrl，不是自己写一段判断', () => {
    expect(src).toMatch(/from '\.\.\/\.\.\/utils\/safeUrl'/)
    expect(src).toContain('safeUrl(props.record && props.record.url)')
    // 自己再写一份就成了两套口径：详情页放行、别处不放行
    expect(src).not.toMatch(/startsWith\(['"]https?:/)
  })

  it('认不出来的值原样显示成文字，并说清为什么不能点', () => {
    expect(src).toMatch(/v-else-if="safeRecordUrl"/)
    expect(src).toMatch(/不是一个 http\/https 地址，不能直接打开/)
    // 那一段里不能出现 href —— 放了 href 就等于"点了没反应"
    const warn = src.slice(src.indexOf('不是一个 http/https 地址'))
    expect(warn.slice(0, 200)).not.toContain(':href')
  })

  it('没有填链接时如实说没填，而不是留一块空白', () => {
    expect(src).toContain('这条记录没有填官网链接')
  })

  it('外链是新窗口打开且不带 referrer 之外的权力（rel=noopener）', () => {
    expect(src).toMatch(/<a :href="safeRecordUrl" target="_blank" rel="noopener"/)
  })
})

// ---------------------------------------------------------------- 通知文件

describe('通知文件：上传、打开、定位、替换、移除', () => {
  const src = read(DRAWER)

  it('五个动作在界面上都有调用方（否则就是"功能在、界面是死的"）', () => {
    for (const fn of ['addCompNotice', 'openCompNotice', 'deleteCompNotice', 'listCompNotices', 'revealCompNotice']) {
      expect(src, `${fn} 在界面上没人调用`).toContain(fn)
    }
  })

  it('用的是 comp 那条通道，不是顺手复用 policy 的', () => {
    // 复用 policy 的会把通知文件写进 policy-files —— 两个清单互相认错文件
    expect(src).not.toContain('addPolicyFile')
    expect(src).not.toContain('listPolicyFiles')
    expect(src).toMatch(/from '\.\.\/\.\.\/utils\/ebridge'/)
  })

  it('先落盘、再改记录、最后删旧文件', () => {
    const iSave = src.indexOf('await addCompNotice')
    const iRecord = src.indexOf('record.notice = {')
    const iDelete = src.lastIndexOf('await deleteCompNotice')
    expect(iSave).toBeGreaterThan(-1)
    expect(iRecord).toBeGreaterThan(iSave)
    expect(iDelete).toBeGreaterThan(iRecord)
  })

  it('落盘失败当场 return，不往下写记录', () => {
    const block = src.slice(src.indexOf('await addCompNotice'), src.indexOf('record.notice = {'))
    expect(block).toMatch(/res\.ok === false/)
    expect(block, '落盘失败必须当场 return，否则会留下一条指向空文件的记录').toMatch(/\breturn\b/)
  })

  it('移除的顺序**反过来**：先改记录，再删文件', () => {
    // 反过来（先删文件、再改记录）一旦改记录失败，记录就指着一个已删除的文件 ——
    // 那是这个功能最不该有的状态
    const fn = src.match(/async function removeNotice\(\)\s*\{[\s\S]*?\n\}/)
    expect(fn, '找不到 removeNotice').not.toBe(null)
    expect(fn[0].indexOf('record.notice = null')).toBeGreaterThan(-1)
    expect(fn[0].indexOf('record.notice = null')).toBeLessThan(fn[0].indexOf('deleteCompNotice'))
  })

  it('「文件早就不在」与「刚删掉」分得开', () => {
    expect(src).toMatch(/del\.removed === false/)
    expect(src).toContain('早就不在本机')
  })

  it('文件不在本机时，警告里**不提那两个已被藏起来的按钮**', () => {
    // 「用系统程序打开」「打开所在文件夹」是 v-if="noticePresent"，
    // 文件不在时屏幕上根本没有它们。让人去点一个不存在的按钮，比什么都不说更糟。
    const warn = src.match(/<div v-if="!noticePresent" class="cd-warn">([\s\S]*?)<\/div>/)
    expect(warn, '找不到"文件不在本机"那段话').not.toBe(null)
    expect(warn[1]).toContain('替换文件')            // 指那个真在的出口
    expect(warn[1]).not.toContain('用系统程序打开')
    expect(warn[1]).not.toContain('打开所在文件夹')
  })

  it('改记录会写操作日志并标脏（不然退出时这次改动不落盘）', () => {
    expect(src).toMatch(/logChangeTo\(store, \{\s*collection: 'comp'/)
    expect(src).toMatch(/store\.markDirty\('comp'\)/)
  })

  it('体积上限用的是那个共用的数，不是自己写死一个', () => {
    expect(src).toContain('MAX_ATTACH_MB')
    expect(src).not.toMatch(/const MAX_ATTACH/)
  })
})

// ---------------------------------------------------------------- 清单门闩

describe('没读到清单时不许说"文件不在这台电脑上"', () => {
  const src = read(DRAWER)

  it('noticePresent 有一道 filesKnown 门闩', () => {
    expect(src).toContain('filesKnown')
    expect(src).toMatch(/if \(!filesKnown\.value\) return true/)
  })

  it('清单只在**读成功之后**才算数（失败时退回"不确定"，不是空集合）', () => {
    const fn = src.slice(src.indexOf('async function refreshFiles'), src.indexOf('function onClosed'))
    expect(fn).toMatch(/filesKnown\.value = true/)
    expect(fn).toMatch(/catch[\s\S]*filesKnown\.value = false/)
  })

  it('关掉抽屉就把"读过清单"这件事清掉', () => {
    // 否则下次打开若读失败，会拿上一次的旧名单冒充这一次的答案
    const fn = src.match(/function onClosed\(\)\s*\{[\s\S]*?\n\}/)[0]
    expect(fn).toContain('filesKnown.value = false')
  })

  it('换一条记录会重新读（抽屉是同一个实例复用的）', () => {
    expect(src).toMatch(/props\.record && props\.record\.id/)
    expect(src).toMatch(/watch\([\s\S]{0,300}immediate: true/)
  })
})

// ---------------------------------------------------------------- 列表与表单

describe('竞赛列表卡片显示类别，赛事名就是详情入口', () => {
  const src = read(VIEW)

  it('列表行里用徽标组件显示类别', () => {
    expect(src).toMatch(/<CompClassTag v-if="record\.compClass" :code="record\.compClass" \/>/)
  })

  it('赛事名做成可达的入口，另有一个「详情」按钮', () => {
    expect(src).toMatch(/role="button"[\s\S]{0,200}@click="openCompDetail\(record\)"/)
    expect(src).toContain('查看详情：')
    expect(src).toMatch(/<el-button link size="small" @click="openCompDetail\(record\)">详情<\/el-button>/)
    // 行里已经有「编辑」「删除」，整行做成按钮就会按钮套按钮
    expect(src).toMatch(/v-activate/)
  })

  it('列表上的两个小标只说"记录上填了没有"，不断言文件在不在本机', () => {
    // "文件在不在"要看 comp-files 的清单 —— 那件事只有详情抽屉说得了
    const block = src.slice(src.indexOf('comp-item__meta'), src.indexOf('StatusBadge :label="record.status'))
    expect(block).toContain('record.notice')
    expect(block).toContain('record.url')
    expect(block).not.toContain('不在这台电脑上')
  })

  it('表单里有官网链接、有一条「没有就留空」的说明', () => {
    expect(src).toMatch(/key: 'url'/)
    expect(src).toContain('官网链接')
  })

  it('通知文件**不在**弹窗表单里（弹窗没有"文件"这一档字段）', () => {
    const fields = src.slice(src.indexOf('const compFormFields'), src.indexOf('const awardFormFields'))
    expect(fields).not.toMatch(/key: 'notice'/)
    // 也不许出现 notice 字样 —— 它属于详情抽屉
    expect(fields).not.toContain('notice')
  })

  it('详情抽屉挂在页面上，而且切页签会关掉它', () => {
    expect(src).toMatch(/<CompDetailDrawer v-model="compDetailOpen" :record="compDetailRecord" \/>/)
    const switchTab = src.match(/function switchTab\(\)\s*\{[\s\S]*?\n\}/)[0]
    expect(switchTab).toContain('compDetailOpen.value = false')
  })
})

// ---------------------------------------------------------------- 通道接线

describe('通知文件的 IPC 通道从头到尾接上了', () => {
  it('preload 暴露了 comp 那一组、通道名是 comp:*', () => {
    const src = read(PRELOAD)
    expect(src).toMatch(/comp: \{/)
    for (const ch of ['addFile', 'openFile', 'deleteFile', 'listFiles', 'readFile', 'revealFile']) {
      expect(src, `comp:${ch} 没在 preload 里`).toContain(`ipcRenderer.invoke('comp:${ch}'`)
    }
  })

  it('ebridge 五个包装都在，且非 Electron 环境老实返回做不到', () => {
    const src = read(BRIDGE)
    for (const fn of ['addCompNotice', 'openCompNotice', 'deleteCompNotice', 'listCompNotices', 'revealCompNotice']) {
      expect(src, `${fn} 没有导出`).toContain(`export async function ${fn}`)
    }
    expect(src).toContain('comp?.addFile')
  })

  it('主进程把它注册上了，而且指到 comp-files', () => {
    const idx = read('src/main/index.js')
    expect(idx).toContain('registerCompIpc')
    const ipc = read('src/main/compIpc.js')
    expect(ipc).toMatch(/channelPrefix: 'comp'/)
    expect(ipc).toMatch(/dirName: 'comp-files'/)
  })

  it('渲染层没有绕过 ebridge 直接喊 window.electronAPI', () => {
    expect(read(DRAWER)).not.toContain('window.electronAPI')
    expect(read(VIEW)).not.toContain('window.electronAPI')
  })
})
