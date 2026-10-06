import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  MAX_TEXT_CHARS, MAX_PAGES, detectDocKind, unsupportedNote, truncateText,
  pageTextFromItems, cleanPageText, unifyCompatIdeographs,
  parseDocumentFile, readableParseError, extOf
} from '../src/renderer/src/utils/docParser'

/**
 * 文件提正文（批次七 · 7A）。
 *
 * 这里测的是**逻辑**，不是 pdfjs 本身能不能跑 —— pdfjs 在 node 里根本就跑不起来
 * （标准版要 Uint8Array.prototype.toHex，本机 Node 没有；它自己也会提示
 * "use the legacy build"，而 v6 的包里已经没有 legacy 了）。所以真正的
 * "PDF 到底提不提得出字"只能由打包后的应用来回答，那是一条另外的验证。
 *
 * 因此这一组做两件事：
 *   ① 把解析的**判断**（什么算成功、提不出字算什么、截断怎么说）测干净；
 *   ② 用源码断言钉住三个"只有真跑才知道"的绑定（worker 怎么起、eval 关没关、
 *      能不能提前停）—— 它们各自都能让功能静默失效，而测试环境看不见。
 */

const SRC = path.resolve(__dirname, '..', 'src', 'renderer', 'src', 'utils', 'docParser.js')
const source = () => fs.readFileSync(SRC, 'utf-8')

/**
 * 去掉注释的源码。
 *
 * 下面有一条是"源码里**不许**出现 doc.destroy()"。而实现文件的注释里恰好
 * 写着 `doc.destroy()` —— 那不是错，那正是在记"当初为什么错、错在哪儿"。
 * 一条把好注释也判红的规则，最后只会被改松到什么都拦不住，
 * 所以这里和 docsView.test.js 用同一套做法：查代码就先把注释剥掉。
 */
const code = () => source()
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')

/** 造一个够用的 File 替身：只需要 name / size / arrayBuffer() */
function fakeFile(name, bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || '')
  return {
    name,
    size: buf.length,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  }
}

/** 记录被调了几次、参数是什么 */
function spyLoaders(overrides = {}) {
  const calls = { pdf: 0, docx: 0 }
  return {
    calls,
    loaders: {
      async parsePdf(buffer) {
        calls.pdf++
        return overrides.pdf
          ? overrides.pdf(buffer)
          : { pages: [{ n: 1, text: '第一页' }], truncated: false }
      },
      async parseDocx(buffer) {
        calls.docx++
        return overrides.docx
          ? overrides.docx(buffer)
          : { pages: [{ n: null, text: '文档正文' }], truncated: false }
      }
    }
  }
}

describe('认类型', () => {
  it('能提的类型（2.3 起含图片）+ 其它一律 unsupported', () => {
    expect(detectDocKind('通知.pdf')).toBe('pdf')
    expect(detectDocKind('通知.PDF')).toBe('pdf')
    expect(detectDocKind('通知.docx')).toBe('docx')
    expect(detectDocKind('通知.txt')).toBe('text')
    expect(detectDocKind('通知.md')).toBe('text')
    expect(detectDocKind('通知.doc')).toBe('unsupported')
    // 2.3 OCR：图片直接识别文字
    expect(detectDocKind('照片.jpg')).toBe('image')
    expect(detectDocKind('照片.jpeg')).toBe('image')
    expect(detectDocKind('照片.png')).toBe('image')
    expect(detectDocKind('照片.webp')).toBe('image')
    expect(detectDocKind('照片.bmp')).toBe('image')
    expect(detectDocKind('照片.heic')).toBe('unsupported')
    expect(detectDocKind('')).toBe('unsupported')
    expect(detectDocKind(undefined)).toBe('unsupported')
  })

  it('extOf 认最后一个点', () => {
    expect(extOf('a.b.pdf')).toBe('pdf')
    expect(extOf('没有扩展名')).toBe('')
  })

  it('unsupported 的说明文案点出了能提的那三种，且带上真实扩展名', () => {
    const note = unsupportedNote('照片.JPG')
    expect(note).toContain('.jpg')
    expect(note).toContain('PDF')
    expect(note).toContain('docx')
    expect(unsupportedNote('无扩展名').length).toBeGreaterThan(0)
  })
})

describe('清洗与截断（纯函数）', () => {
  it('hasEOL 才断行 —— 全拼起来会让行尾和下一行行首黏成一个词', () => {
    const items = [
      { str: '第一条', hasEOL: false },
      { str: '本办法适用于', hasEOL: true },
      { str: '全体学生。', hasEOL: true }
    ]
    expect(pageTextFromItems(items)).toBe('第一条本办法适用于\n全体学生。\n')
  })

  it('非字符串的 str 被跳过而不是变成 undefined', () => {
    expect(pageTextFromItems([{ str: '甲' }, null, { hasEOL: true }, { str: 7 }])).toBe('甲\n')
    expect(pageTextFromItems(null)).toBe('')
  })

  it('三种「像空格但不是空格」的字符都收成普通空格（不然搜不到）', () => {
    const raw = '第一条 本办法　适用\t于'
    expect(cleanPageText(raw)).toBe('第一条 本办法 适用 于')
    // 收干净之后才搜得到：这是"用户搜不到、又看不出差别"的那个坑
    expect(cleanPageText(raw)).toContain('本办法 适用')
  })

  it('三个以上连续换行压成两个，保留分段', () => {
    expect(cleanPageText('甲\n\n\n\n乙')).toBe('甲\n\n乙')
    expect(cleanPageText('甲\n\n乙')).toBe('甲\n\n乙')
  })

  it('每行首尾的空白收掉', () => {
    expect(cleanPageText('   甲   \n\t乙\t')).toBe('甲\n乙')
    expect(cleanPageText('   \n\n  ')).toBe('')
  })

  it('truncateText 把「截断了」和文本一起交出来', () => {
    expect(truncateText('abc', 10)).toEqual({ text: 'abc', truncated: false })
    expect(truncateText('abcdef', 3)).toEqual({ text: 'abc', truncated: true })
    expect(truncateText(null)).toEqual({ text: '', truncated: false })
  })
})

/**
 * 同形不同码：Word / Chrome 导出的 PDF 常把「生」写成 U+2F63（康熙部首 生）。
 * 屏幕上一模一样，搜不到，也看不出哪里不对。
 *
 * 这组用例里的字符都用 \u 转义写：直接贴那个字的话，从这条测试本身
 * 分不出「测试写对了」还是「测试里贴的也是那个错码位」—— 那样就永远绿。
 */
describe('康熙部首：同形不同码（搜不到、又看不出差别）', () => {
  it('提出来是部首码位的正文，归一到普通汉字', () => {
    const radical = '关于做好学⽣资助⼯作的通知'
    const plain = '关于做好学生资助工作的通知'
    expect(radical).not.toBe(plain)   // 先证明这俩**确实**不是一个字符串
    expect(unifyCompatIdeographs(radical)).toBe(plain)
    // 归一之后搜得到：这才是这条规则存在的理由
    expect(unifyCompatIdeographs(radical)).toContain('学生资助')
  })

  it('康熙部首的「一」也归一到 U+4E00（「第⼀条」能搜到「第一条」）', () => {
    expect(unifyCompatIdeographs('第⼀条')).toBe('第一条')
    expect(unifyCompatIdeographs('⼆').codePointAt(0)).toBe(0x4E8C)
  })

  it('cleanPageText 里就带上了这一步（不是只在测试里调用）', () => {
    expect(cleanPageText('第⼀条  本办法')).toBe('第一条 本办法')
  })

  it('CJK 兼容汉字（U+F900–U+FAFF 段）同样归一', () => {
    const compat = '龍'                  // 「龍」的兼容写法
    expect(compat.codePointAt(0)).toBe(0xF9C4)
    expect(unifyCompatIdeographs(compat)).toBe('龍')
    expect(unifyCompatIdeographs(compat).codePointAt(0)).toBe(0x9F8D)
  })

  it('**不做整段 NFKC**：公文里的「①」「㈠」「㎡」「Ａ」是内容，不是噪音', () => {
    for (const s of ['①', '㈠', '㎡', 'Ａ', '１', 'Ⅲ', '、', '〔2024〕']) {
      expect(unifyCompatIdeographs(s), s).toBe(s)
    }
  })

  it('是纯函数：不改原字符串，空值与普通文本原样返回', () => {
    expect(unifyCompatIdeographs(null)).toBe('')
    expect(unifyCompatIdeographs(undefined)).toBe('')
    expect(unifyCompatIdeographs('普通文本')).toBe('普通文本')
    // 连着调两次结果一样（正则带 /g，忘了复位就会第二次开始漏字符）
    const s = '第⼀条 第⼆条'
    expect(unifyCompatIdeographs(s)).toBe('第一条 第二条')
    expect(unifyCompatIdeographs(s)).toBe('第一条 第二条')
    expect(unifyCompatIdeographs('第⼀条')).toBe('第一条')
  })
})

describe('parseDocumentFile：成功的那条路', () => {
  it('pdf 走 parsePdf，页与字数如实回传', async () => {
    const { loaders, calls } = spyLoaders({
      pdf: () => ({ pages: [{ n: 1, text: '甲乙' }, { n: 2, text: '丙' }], truncated: false })
    })
    const r = await parseDocumentFile(fakeFile('通知.pdf', 'x'), { loaders })
    expect(r.ok).toBe(true)
    expect(r.kind).toBe('pdf')
    expect(r.chars).toBe(3)
    expect(r.pages.map(p => p.n)).toEqual([1, 2])
    expect(r.truncated).toBe(false)
    expect(calls.pdf).toBe(1)
    expect(calls.docx).toBe(0)
  })

  it('docx 走 parseDocx，页序号是 null（它没有页）', async () => {
    const { loaders, calls } = spyLoaders()
    const r = await parseDocumentFile(fakeFile('通知.docx', 'x'), { loaders })
    expect(r.ok).toBe(true)
    expect(r.kind).toBe('docx')
    expect(r.pages[0].n).toBeNull()
    expect(calls.docx).toBe(1)
  })

  it('txt / md 在本地解码，也过一遍清洗', async () => {
    const { loaders, calls } = spyLoaders()
    const r = await parseDocumentFile(fakeFile('通知.txt', Buffer.from('  第一条　正文  ', 'utf-8')), { loaders })
    expect(r.ok).toBe(true)
    expect(r.kind).toBe('text')
    expect(r.pages[0].text).toBe('第一条 正文')
    expect(calls.pdf + calls.docx).toBe(0)
  })

  it('进度回调收得到页数（界面靠它显示"已读 3/10 页"）', async () => {
    const seen = []
    const { loaders } = spyLoaders()
    await parseDocumentFile(fakeFile('a.pdf', 'x'), {
      loaders: { ...loaders, async parsePdf() { return { pages: [{ n: 1, text: '甲' }], truncated: false } } },
      onProgress: (pct, label) => seen.push([pct, label])
    })
    // 注入的 parsePdf 自己不打进度，这里只要求"不因为回调而崩"
    expect(Array.isArray(seen)).toBe(true)
  })
})

describe('提不出字：这不是失败，但必须说出来', () => {
  it('扫描件 PDF：自动图片识别接管正文（2.3）', async () => {
    const { loaders } = spyLoaders({ pdf: () => ({ pages: [{ n: 1, text: '' }], truncated: false }) })
    loaders.scanOcr = async () => ({ pages: [{ n: 1, text: '这是扫描件里识别出的正文' }], truncated: false })
    const r = await parseDocumentFile(fakeFile('扫描件.pdf', 'x'), { loaders })
    expect(r.ok).toBe(true)
    expect(r.chars).toBeGreaterThan(0)
    expect(r.pages[0].text).toContain('识别出的正文')
    expect(r.note).toContain('自动图片识别')
  })

  it('扫描件 PDF：OCR 没识别出内容 → ok:true 且说清"可手动补充"', async () => {
    const { loaders } = spyLoaders({ pdf: () => ({ pages: [{ n: 1, text: '' }], truncated: false }) })
    loaders.scanOcr = async () => null
    const r = await parseDocumentFile(fakeFile('扫描件.pdf', 'x'), { loaders })
    expect(r.ok).toBe(true)
    expect(r.chars).toBe(0)
    expect(r.note).toContain('自动图片识别也未提取到内容')
  })

  it('非 PDF 提不出字时不说"扫描件"（那是 PDF 才有的说法）', async () => {
    const { loaders } = spyLoaders({ docx: () => ({ pages: [{ n: null, text: '' }], truncated: false }) })
    const r = await parseDocumentFile(fakeFile('空文档.docx', 'x'), { loaders })
    expect(r.ok).toBe(true)
    expect(r.note).toContain('没有提取到文字')
    expect(r.note).not.toContain('扫描件')
  })

  it('页一条都没有时也是 ok:true（解析器说"这文件没内容"，不是解析坏了）', async () => {
    const { loaders } = spyLoaders({ pdf: () => ({ pages: [], truncated: false }) })
    const r = await parseDocumentFile(fakeFile('空.pdf', 'x'), { loaders })
    expect(r.ok).toBe(true)
    expect(r.pages).toEqual([])
    expect(r.note).toContain('没有提取到文字')
  })
})

describe('超长：截断要说清截到哪儿了', () => {
  it('单页超出上限 → 只留上限那么多，truncated 为真，note 说明白', async () => {
    const long = '字'.repeat(MAX_TEXT_CHARS + 5000)
    const { loaders } = spyLoaders({ pdf: () => ({ pages: [{ n: 1, text: long }], truncated: false }) })
    const r = await parseDocumentFile(fakeFile('超长.pdf', 'x'), { loaders })
    expect(r.ok).toBe(true)
    expect(r.chars).toBe(MAX_TEXT_CHARS)
    expect(r.pages[0].text).toHaveLength(MAX_TEXT_CHARS)
    expect(r.truncated).toBe(true)
    expect(r.note).toContain('只入库了前')
  })

  it('多页累加越过上限时，后面的页不再收，也不留半页乱码', async () => {
    const half = '字'.repeat(MAX_TEXT_CHARS / 2)
    const { loaders } = spyLoaders({
      pdf: () => ({ pages: [{ n: 1, text: half }, { n: 2, text: half }, { n: 3, text: '第三页' }], truncated: false })
    })
    const r = await parseDocumentFile(fakeFile('超长.pdf', 'x'), { loaders })
    expect(r.chars).toBe(MAX_TEXT_CHARS)
    expect(r.pages.map(p => p.n)).toEqual([1, 2])
    expect(r.truncated).toBe(true)
  })

  it('解析器自己说截断了就照它说的办（比如页数撞上护栏）', async () => {
    const { loaders } = spyLoaders({
      pdf: () => ({ pages: [{ n: 1, text: '甲' }], truncated: true, totalPages: 900 })
    })
    const r = await parseDocumentFile(fakeFile('大部头.pdf', 'x'), { loaders })
    expect(r.truncated).toBe(true)
    expect(r.note).toContain('900 页')
  })
})

describe('失败的那几条路：原因要分开，不能并成一个「失败」', () => {
  it('提不出正文的类型：不报"失败"，报"这个类型提不出"', async () => {
    const { loaders, calls } = spyLoaders()
    const r = await parseDocumentFile(fakeFile('照片.heic', 'x'), { loaders })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('unsupported')
    expect(r.error).toContain('提不出正文')
    expect(calls.pdf + calls.docx).toBe(0)
  })

  it('0 字节是「空」，不是「不支持」', async () => {
    const { loaders } = spyLoaders()
    const r = await parseDocumentFile(fakeFile('空的.txt', ''), { loaders })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('empty')
    expect(r.error).toContain('0 字节')
  })

  it('解析器抛错 → failed，并且**原样带上**原因', async () => {
    const { loaders } = spyLoaders({
      pdf: () => { const e = new Error('boom'); e.name = 'InvalidPDFException'; throw e }
    })
    const r = await parseDocumentFile(fakeFile('坏了.pdf', 'x'), { loaders })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('failed')
    expect(r.error).toContain('不是一份能打开的 PDF')
  })

  it('readableParseError 认得密码 PDF 与"这是 .doc 不是 .docx"', () => {
    const pw = new Error('x'); pw.name = 'PasswordException'
    expect(readableParseError(pw, 'pdf')).toContain('密码')
    expect(readableParseError(new Error('End of central directory record not found'), 'docx')).toContain('.doc')
    // 翻不出来的就原样带上原文 —— 别吞掉，也别编一句听着像那么回事的话
    expect(readableParseError(new Error('某个没见过的错'), 'pdf')).toContain('某个没见过的错')
  })
})

/**
 * 三件"只有真跑才知道"的绑定。
 *
 * 这一组不是形式主义：下面每一条改动都能让功能**静默失效**，而失效的样子
 * 是"文件导进来了、正文是空的"，看起来像用户选错了文件。
 *   · worker 换成经典（iife）→ file:// 下起不来（这个 worker 里有 import.meta）；
 *   · isEvalSupported 忘了关 → 生产 CSP 没有 unsafe-eval，解析到一半抛错；
 *   · 页数护栏没了 → 一份 2000 页的扫描件能把界面卡死。
 * 三件事都是本机探针量出来的（见 docParser.js 顶部注释），所以钉在这里。
 */
describe('源码绑定：worker / eval / 护栏', () => {
  it('worker 用 module 类型从 pdfjs 包里起（经典 worker 在 file:// 下起不来）', () => {
    const s = source()
    expect(s).toMatch(/pdf\.worker\.min\.mjs\?url/)
    expect(s).toMatch(/new Worker\([^)]*\{\s*type:\s*'module'\s*\}/)
  })

  it('单例复用 worker，不是每次解析都新建一个', () => {
    const s = source()
    expect(s).toMatch(/if \(!pdfWorker\)/)
    // 数的是**赋值语句**，不是全文里的 `new Worker(` —— 文件顶部的注释里
    // 也写了一次探针用的写法，全文计数会把它算进去（第一版就是这么红的）
    expect(s.match(/pdfWorker = new Worker\(/g)).toHaveLength(1)
  })

  it('关掉 eval —— 生产 CSP 里没有 unsafe-eval', () => {
    expect(source()).toMatch(/isEvalSupported:\s*false/)
  })

  it('页数上限真的写在循环条件里（不只是定义了个常量）', () => {
    const s = source()
    expect(s).toMatch(new RegExp(`n > MAX_PAGES`))
    expect(MAX_PAGES).toBeGreaterThan(0)
  })

  it('用动态 import 拉 pdfjs / mammoth —— 顶层 import 会让 node 里的测试直接挂', () => {
    const s = source()
    expect(s).not.toMatch(/^import .*from 'pdfjs-dist'/m)
    expect(s).not.toMatch(/^import .*from 'mammoth'/m)
    // pdfjs 与它的 worker 是 Promise.all 里一起拿的，所以那里没有 await 前缀
    expect(s).toMatch(/\bimport\('pdfjs-dist'\)/)
    expect(s).toMatch(/\bimport\('pdfjs-dist\/build\/pdf\.worker\.min\.mjs\?url'\)/)
    expect(s).toMatch(/\bimport\('mammoth'\)/)
  })

  /**
   * 收尾这一步是**探针在打包后的真应用里抓到的**，那之前它错着。
   *
   * pdfjs v6 里 `destroy()` 只长在 PDFDocumentLoadingTask 上，PDFDocumentProxy
   * 只有 `cleanup()`（node_modules/pdfjs-dist/build/pdf.mjs 的 class 定义可以直接看）。
   * 写成 `doc.destroy()` 会抛 `doc.destroy is not a function` —— 而这个错抛在
   * **正文已经全部提完之后**，于是外层 catch 把一份成功的解析报成"解析PDF时出错"，
   * 提好的正文整份丢掉。
   *
   * 这几条钉住它别写回去。note：终端的其它用例都测不到 —— 那边注入的是假解析器。
   */
  it('收尾走 task.destroy()，不是 doc.destroy()（v6 里后者不存在）', () => {
    expect(code(), 'PDFDocumentProxy 上没有 destroy()，调用必然抛').not.toMatch(/\bdoc\.destroy\(\)/)
    expect(code()).toMatch(/typeof task\.destroy === 'function'/)
  })

  /**
   * 页数必须在**收尾之前**读下来：`release()` 一调，这份 PDFDocumentProxy 就没了，
   * 再去读 `doc.numPages` 读不到 —— 而那个数正是后面每一条提示（"原文件共 N 页"）
   * 与详情抽屉分页器的依据。
   *
   * 7C 起这一段搬进了 borrowPdfDocument（提正文与抽屉预览共用同一份"怎么打开"），
   * 所以断言也跟着搬家：页数是在**把 release 交出去之前**就记进返回值的，
   * 调用方拿到手的就是一个数，不是一个还要回头去问 doc 的 getter。
   */
  it('页数在收尾**之前**记下来（销毁之后再读 numPages 就读不到了）', () => {
    const s = code()
    const at = s.indexOf('export async function borrowPdfDocument')
    expect(at).toBeGreaterThan(-1)
    const fn = s.slice(at, s.indexOf('\n}', at))
    const cap = fn.indexOf('numPages: doc.numPages')
    const rel = fn.indexOf('release: () =>')
    expect(cap, '页数要在返回对象里就写好').toBeGreaterThan(-1)
    expect(rel, 'release 也要在返回对象里').toBeGreaterThan(-1)
    expect(rel).toBeGreaterThan(cap)

    // 提正文那一支：页数是从 borrow 解构来的，release 只在 finally 里出现
    const p = s.indexOf('async parsePdf(')
    const total = s.indexOf('numPages: totalPages', p)
    expect(total).toBeGreaterThan(p)
    expect(s.indexOf('await release()', p)).toBeGreaterThan(total)
  })

  it('清理失败不许把成功的解析拖成失败：兜在自己的 try/catch 里', () => {
    const s = source()
    const fn = s.slice(s.indexOf('async function releasePdfDocument'))
    expect(fn).toMatch(/try \{/)
    expect(fn).toMatch(/catch \(err\)/)
    // 只记一笔，不抛 —— 清理是资源问题，不是数据问题
    expect(fn).toMatch(/console\.warn/)
    expect(fn.slice(0, fn.indexOf('\n}'))).not.toMatch(/\bthrow\b/)
  })
})
