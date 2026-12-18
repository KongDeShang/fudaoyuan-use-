import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  previewKind, policyPages, policyText, parseableExt, parsedFromResult,
  normalizeParsed
} from '../src/renderer/src/utils/policy'
import { LOG_ACTIONS } from '../src/renderer/src/utils/operationLog'

/**
 * 详情抽屉的内嵌预览（批次七 · 7C）。
 *
 * 分两段钉：
 *   ① **口径**：哪种文件用哪种方式看（previewKind）、一条记录的正文是哪一份
 *      （policyPages）、解析结果怎么落进记录（parsedFromResult）。这三件事都是纯函数，
 *      但它们的**取值必须只有一份** —— 抽屉、列表页、导入弹窗读的是同一个答案。
 *   ② **接线**：抽屉里那几条"会静默坏掉"的规矩（关掉时要释放、替换文件的顺序、
 *      三种"看不到"要分开说）。这一段的钉法与其他 View 的测试相同：读源码。
 */

const ROOT = path.resolve(__dirname, '..')
const stripComments = (src) =>
  src.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
const read = (p) => stripComments(fs.readFileSync(path.join(ROOT, p), 'utf8'))

const DRAWER = 'src/renderer/src/components/policy/PolicyDetailDrawer.vue'
const VIEW = 'src/renderer/src/views/Policy.vue'
const PDFVIEW = 'src/renderer/src/utils/pdfView.js'

describe('previewKind：哪种文件用哪种方式看', () => {
  it('PDF 走画布，大小写与路径都认', () => {
    expect(previewKind('通知.pdf')).toBe('pdf')
    expect(previewKind('通知.PDF')).toBe('pdf')
    expect(previewKind('C:\\政策\\通知.Pdf')).toBe('pdf')
  })

  it('常见图片走 <img> 的 blob:（生产 CSP 的 img-src 本来就放行 blob:）', () => {
    for (const name of ['a.jpg', 'a.jpeg', 'a.png', 'a.GIF', 'a.bmp', 'a.webp']) {
      expect(previewKind(name), name).toBe('image')
    }
  })

  it('docx / txt / md 显示已提取的正文', () => {
    for (const name of ['a.docx', 'a.txt', 'a.md']) {
      expect(previewKind(name), name).toBe('text')
    }
  })

  /**
   * 这两条是**刻意不在里面**的，而且理由不一样 —— 都是"归进去就是一个骗人的界面"：
   * 前者会得到一个永远加载失败的空框，后者会得到一个点下去必然失败的按钮。
   */
  it('.tif/.tiff 是图片，但 Chromium 画不出来 —— 不算 image', () => {
    expect(previewKind('扫描件.tif')).toBe('none')
    expect(previewKind('扫描件.tiff')).toBe('none')
  })

  it('.doc/.rtf/.csv 是有字的，但这一版没有它们的解析器 —— 不算 text', () => {
    for (const name of ['老文件.doc', 'a.rtf', 'a.csv']) {
      expect(previewKind(name), name).toBe('none')
      // 同一个理由：点了也提不出正文
      expect(parseableExt(name), name).toBe(false)
    }
  })

  it('压缩包 / 老式二进制 / 无扩展名 / 空名字 → none', () => {
    for (const name of ['a.zip', 'a.rar', 'a.7z', 'a.xlsx', 'a.ppt', '没有扩展名', '', null, undefined]) {
      expect(previewKind(name), String(name)).toBe('none')
    }
  })

  it('说"能显示正文"的，就必须真的提得出来（否则抽屉里那个按钮必然失败）', () => {
    for (const name of ['a.docx', 'a.txt', 'a.md']) {
      expect(previewKind(name)).toBe('text')
      expect(parseableExt(name), name).toBe(true)
    }
  })
})

describe('policyPages：原文优先，但"提不出字"时退回手打的正文', () => {
  it('解析出来的正文优先，页号归一成数字', () => {
    const r = { parsed: { pages: [{ n: 1, text: '第一条' }, { n: 2, text: '第二条' }] } }
    expect(policyPages(r)).toEqual([{ n: 1, text: '第一条' }, { n: 2, text: '第二条' }])
    expect(policyText(r)).toBe('第一条\n第二条')
  })

  it('页号为 null 的（docx / txt 没有页的概念）原样保留，不编成 0', () => {
    expect(policyPages({ parsed: { pages: [{ n: null, text: '正文' }] } }))
      .toEqual([{ n: null, text: '正文' }])
  })

  /**
   * 这一条是 7A 那个坑的另一面：扫描件 PDF **解析成功、一个字都没有**。
   * 那时"原文"是空的，用户手打的「正文」才是这条记录唯一的正文 ——
   * 有字才算有原文，空页不算。
   */
  it('解析成功但一个字都没有 → 退回手打的正文（扫描件就是这个样子）', () => {
    const r = { parsed: { kind: 'pdf', pages: [{ n: 1, text: '' }], chars: 0 }, content: '手打摘录' }
    expect(policyPages(r)).toEqual([{ n: null, text: '手打摘录' }])
  })

  it('解析出来的有字时**不拼接**手打正文（两份混起来就不是原文了）', () => {
    const r = { parsed: { pages: [{ n: 1, text: '原文' }] }, content: '手打摘录' }
    expect(policyText(r)).toBe('原文')
  })

  it('两份都没有 → 空数组（不是 null：调用方直接 .length 用）', () => {
    expect(policyPages({})).toEqual([])
    expect(policyPages(null)).toEqual([])
    expect(policyPages({ content: '' })).toEqual([])
  })
})

describe('parsedFromResult：解析失败不编一份出来', () => {
  const okResult = {
    ok: true, kind: 'pdf', pages: [{ n: 1, text: '正文' }], chars: 2,
    truncated: false, note: '', at: '2026-10-05T00:00:00.000Z'
  }

  it('成功 → 六个键都映射过来', () => {
    expect(parsedFromResult(okResult)).toEqual({
      kind: 'pdf', pages: [{ n: 1, text: '正文' }], chars: 2,
      truncated: false, note: '', at: '2026-10-05T00:00:00.000Z'
    })
  })

  it('truncated 取的是布尔值，不是真值（数字 0 / 空串都不该成 true）', () => {
    expect(parsedFromResult({ ...okResult, truncated: 0 }).truncated).toBe(false)
    expect(parsedFromResult({ ...okResult, truncated: '' }).truncated).toBe(false)
    expect(parsedFromResult({ ...okResult, truncated: 1 }).truncated).toBe(true)
  })

  it('解析成功但一个字都没提出 → **仍然留一份**（与"从没解析过"是两件事）', () => {
    const r = parsedFromResult({
      ...okResult, pages: [{ n: 1, text: '' }], chars: 0,
      note: '这份 PDF 里没有可复制的文字（多半是扫描件）'
    })
    expect(r).not.toBeNull()
    expect(r.chars).toBe(0)
    expect(r.note).toContain('扫描件')
  })

  /**
   * 失败时返回 null，理由不是"省事"：`parsed.kind` 说的是"按哪种格式解析的"，
   * 失败时给不出真话，而空 kind 会被 normalizeParsed 整个丢掉 —— 那是一条
   * **会被悄悄清掉**的记录（下次加载就没了，界面上什么都不会变）。
   */
  it('三种失败一律返回 null，不编一份空 kind 的记录出来', () => {
    for (const reason of ['unsupported', 'empty', 'failed']) {
      expect(parsedFromResult({ ok: false, reason, error: '原因' }), reason).toBeNull()
    }
    expect(parsedFromResult(null)).toBeNull()
    expect(parsedFromResult(undefined)).toBeNull()
  })

  it('存下来的形状必须能过 normalizeParsed —— 过不了就等于存了一份会被清掉的东西', () => {
    const r = parsedFromResult(okResult)
    const back = normalizeParsed(r)
    expect(back).not.toBeNull()
    expect(back.kind).toBe('pdf')
    expect(back.pages).toEqual([{ n: 1, text: '正文' }])
  })
})

describe('pdfView：为什么是画布，不是 iframe', () => {
  const src = read(PDFVIEW)

  it('不管 CSP 怎么做都走 pdfjs 画进 canvas', () => {
    expect(src).toMatch(/borrowPdfDocument/)
    expect(src).toMatch(/canvasContext/)
  })

  it('高分屏要按 devicePixelRatio 放大，否则正文是糊的', () => {
    expect(src).toMatch(/devicePixelRatio/)
    expect(src).toMatch(/transform/)
  })

  it('每一页画完就 cleanup（翻十几页不至于把 worker 的内存堆起来）', () => {
    expect(src).toMatch(/page\.cleanup\(\)/)
  })

  it('release 幂等，且释放之后再画要报错而不是静默画个空的', () => {
    expect(src).toMatch(/if \(closed\) return Promise\.resolve\(\)/)
    expect(src).toMatch(/已经关掉了/)
  })

  it('纸是白的：显式给 background，不然深色主题下正文糊在背景里', () => {
    expect(src).toMatch(/background: '#ffffff'/)
  })
})

describe('抽屉接线：会静默坏掉的那几条', () => {
  const src = read(DRAWER)

  it('预览不用 iframe / embed / object（打包后的 CSP 会拦掉，开发环境却看不出来）', () => {
    expect(src).not.toMatch(/<iframe/)
    expect(src).not.toMatch(/<embed/)
    expect(src).not.toMatch(/<object/)
    expect(src).not.toMatch(/file:\/\//)
    // 唯一的口径来自 utils/policy.js，不在组件里再写一份扩展名清单
    expect(src).toMatch(/previewKind/)
    expect(src).toMatch(/from '\.\.\/\.\.\/utils\/policy'/)
  })

  it('三种"看不到"分开说，不能都长成一个空白框', () => {
    // ① 这一类文件本来就不内嵌预览
    expect(src).toContain('不能内嵌预览')
    // ② 能预览、但还没有正文（并且要说出**为什么**没有 —— 扫描件 vs 没提取过）
    expect(src).toContain('还没有提取到正文')
    expect(src).toMatch(/parsed\.note/)
    // ③ 附件根本不在本机
    expect(src).toContain('不在这台电脑上')
  })

  /**
   * 10d 之后多了一类很常见的记录：**有正文、没附件**（纯网页通知的正文是归档时
   * 从原文页抓回来的）。它必须显示出来 —— 政策问答检索、引用的就是那一段，
   * 少了这一支，用户点 AI 的出处进来看到的是"没有可预览的内容"，而 AI 刚引用了它。
   *
   * 下面两条钉的是"分开说"：有正文是一种，两样都没有是另一种，不许合成一句。
   */
  it('有正文、没附件的那一支必须在，并且复用正文渲染（含 AI 引用那条的高亮与滚动）', () => {
    expect(src).toMatch(/v-if="!record\.file && pages\.length"/)
    expect(src).toContain('归档时从原文页抓回来的')
    // 复用同一份高亮渲染，而不是再写一段纯文本 —— 点 AI 的出处要能高亮到那一条
    const at = src.indexOf('!record.file && pages.length')
    const block = src.slice(at, src.indexOf('</template>', at))
    expect(block).toContain('highlighted')
    expect(block).toContain('pd-hit')
    expect(block).toContain('textBodyRef')
  })

  it('两样都没有 → 点明"搜不到它、也引不到它"，不是一句"没有可预览的内容"', () => {
    expect(src).toMatch(/v-else-if="!record\.file"[\s\S]{0,160}也没有正文/)
    expect(src).toMatch(/搜不到它，政策问答也引不到它/)
  })

  /**
   * 截图看出来的两条（7c-4-missing.png），**都不是测试能自动发现的**：
   *   · 提示里让人去点「用系统程序打开」，而那两个按钮是 v-if="filePresent" ——
   *     附件不在本机的这一刻，屏幕上根本没有它们。指着一个不存在的按钮就是撒谎。
   *   · 同一段原因（附件不随备份导出…）在附件区和预览区各说了一遍，字面几乎一样，
   *     连读两遍像两件事。原因只说一遍，预览区指回去。
   */
  it('附件不在本机时，提示里不提那两个已经藏起来的按钮', () => {
    const at = src.indexOf('!filePresent" class="pd-warn"')
    expect(at).toBeGreaterThan(-1)
    const warn = src.slice(at, src.indexOf('</div>', at))
    expect(warn).toContain('替换文件')
    expect(warn).not.toContain('用系统程序打开')
    expect(warn).not.toContain('打开所在文件夹')
  })

  it('那两个按钮只在文件真的在本机时才渲染（提示与按钮说的是同一件事）', () => {
    expect(src).toMatch(/v-if="filePresent"[^>]*@click="openExternally"/)
    expect(src).toMatch(/v-if="filePresent"[^>]*@click="reveal"/)
  })

  it('「附件不在本机」的原因只说一遍：预览区指回「附件」，不重抄', () => {
    const at = src.indexOf('v-else-if="!filePresent"')
    expect(at).toBeGreaterThan(-1)
    const block = src.slice(at, src.indexOf('</div>', at))
    expect(block).toContain('见上面的「附件」')
    expect(block).not.toContain('不随备份导出')
  })

  it('没有附件 / 正在读 / 读失败 / 不在本机，各是一支，不许落到画布那一支上去', () => {
    expect(src).toMatch(/v-if="!record\.file"/)
    expect(src).toMatch(/v-else-if="loading"/)
    expect(src).toMatch(/v-else-if="loadError"/)
    expect(src).toMatch(/v-else-if="!filePresent"/)
  })

  it('画页面要等 canvas 挂上 DOM（loading 还是 true 时 canvasRef 是空的）', () => {
    const load = src.slice(src.indexOf('async function load()'), src.indexOf('/** 只列我们真的会内嵌预览的那几种'))
    const off = load.indexOf('loading.value = false')
    const draw = load.indexOf('await renderCurrent()')
    expect(off).toBeGreaterThan(-1)
    expect(draw).toBeGreaterThan(off)
    expect(load.slice(off, draw)).toMatch(/nextTick/)
  })

  it('关抽屉与组件卸载都要收尾：PDF 从 worker 里放掉、blob URL 撤销', () => {
    const teardown = src.slice(src.indexOf('function teardown()'), src.indexOf('function onClosed()'))
    expect(teardown).toMatch(/release\(\)/)
    expect(teardown).toMatch(/revokeObjectURL/)
    expect(src).toMatch(/onBeforeUnmount\(teardown\)/)
    const closed = src.slice(src.indexOf('function onClosed()'))
    expect(closed.slice(0, closed.indexOf('\n}'))).toMatch(/teardown\(\)/)
  })

  it('换一条记录也要重读（抽屉是同一个实例复用的）', () => {
    expect(src).toMatch(/watch\(\[\(\) => props\.modelValue, \(\) => props\.record/)
  })

  /**
   * AI 的出处是「跳到 /policy 并带上 ?policy=」——页面挂载时抽屉就已经是打开状态，
   * watch 没有"从关到开"那次变化。少了 immediate，表现是**抽屉开着、抬头和附件都在、
   * 预览框一片空白**（没有"正在读取"，也没有报错，只有一对点了没反应的翻页按钮）——
   * 用户顺着 AI 给的出处点过来，落在第一个空框上。
   */
  it('挂载时抽屉就是开着的也要读（AI 的出处就是这么进来的）', () => {
    const at = src.indexOf('watch([() => props.modelValue')
    expect(at).toBeGreaterThan(-1)
    expect(src.slice(at, at + 400)).toMatch(/immediate: true/)
  })

  it('三个附件入口都在：用系统程序打开 / 打开文件夹 / 替换文件', () => {
    expect(src).toMatch(/openPolicyFile/)
    expect(src).toMatch(/revealPolicyFile/)
    expect(src).toMatch(/addPolicyFile/)
  })

  /**
   * 替换的顺序：先落盘 → 再改记录 → 最后删旧文件。
   * 写反了就会出现"记录指着新文件名、文件却没存下"，或者"旧文件先删了、
   * 新文件存失败"，两种都是这条记录最不该有的状态。
   */
  it('替换文件：先落盘、再改记录、最后删旧件', () => {
    const fn = src.slice(src.indexOf('async function onReplacePicked'), src.indexOf('async function extractNow'))
    const add = fn.indexOf('addPolicyFile')
    const assign = fn.indexOf('record.file =')
    const del = fn.indexOf('deletePolicyFile')
    expect(add).toBeGreaterThan(-1)
    expect(assign).toBeGreaterThan(add)
    expect(del).toBeGreaterThan(assign)
  })

  it('中途失败不留孤儿文件（新存的那份要删回去）', () => {
    const fn = src.slice(src.indexOf('async function onReplacePicked'), src.indexOf('async function extractNow'))
    const tail = fn.slice(fn.indexOf('catch (err)'))
    expect(tail).toMatch(/deletePolicyFile/)
    expect(tail).toMatch(/saved\.storedName/)
  })

  it('「现在提取」只在真的提得出来、且当前不是只读时出现（一个必然失败的按钮比没有更糟）', () => {
    expect(src).toMatch(/parseableExt/)
    expect(src).toMatch(/v-if="canExtract && !readonly"/)
  })

  /**
   * 这两条走的是**扩写正文 / 换附件**，不是「编辑」：
   * 字段差异两侧都是对象（一个 parsed、一个 file），走「编辑」只会把两份 JSON
   * 截成 300 字糊进日志里，人读不出来 —— 而且「编辑但一个字段都没变」那条规矩
   * 会让它干脆不记（对象比对下来是一样的）。
   */
  it('替换 / 提取都留痕，且用的动作词在筛选项里', () => {
    expect(src).toMatch(/action: '替换附件'/)
    expect(src).toMatch(/action: '提取正文'/)
    expect(LOG_ACTIONS).toContain('替换附件')
    expect(LOG_ACTIONS).toContain('提取正文')
    // 两者都标脏，否则退出时不落盘
    expect(src.match(/markDirty\('policy'\)/g) || []).toHaveLength(2)
  })

  it('外链不是 http/https 时原样显示成文字，不放 href（点了没反应也是缺陷）', () => {
    expect(src).toMatch(/safeUrl/)
    expect(src).toMatch(/target="_blank"/)
    expect(src).toMatch(/rel="noopener"/)
    expect(src).toContain('不是一个 http/https 地址')
  })
})

describe('列表页的入口', () => {
  const src = read(VIEW)

  it('标题是入口，且有键盘可达的样子（role/tabindex/激活指令）', () => {
    const at = src.indexOf('policy-item__open')
    expect(at).toBeGreaterThan(-1)
    const tag = src.slice(at, src.indexOf('>', at))
    expect(tag).toMatch(/role="button"/)
    expect(tag).toMatch(/tabindex="0"/)
    expect(tag).toMatch(/v-activate/)
    expect(tag).toMatch(/openDetail\(/)
  })

  it('「详情」按钮在主行和历史版本行上都有（不然展开出来的那几条没有入口）', () => {
    expect(src.match(/@click="openDetail\(/g)).toHaveLength(3)
  })

  it('抽屉拿到的 filePresent 是算出来的，不是写死的 true', () => {
    expect(src).toMatch(/:file-present="detailFilePresent"/)
    expect(src).toMatch(/detailRecord\.value \? filePresent\(detailRecord\.value\.file\)/)
  })

  it('抽屉改完附件（替换）之后要重读一次清单（不然"文件在不在"是旧答案）', () => {
    expect(src).toMatch(/@replaced="refreshFiles"/)
  })

  it('抽屉拿到的是库里那条记录本身，不是副本（抽屉是就地改 + markDirty）', () => {
    const at = src.indexOf('function openDetail')
    const fn = src.slice(at, src.indexOf('\n}', at))
    expect(fn).toMatch(/detailRecord\.value = record/)
    expect(fn).not.toMatch(/\.\.\.record/)
  })
})
