/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 从文件里提正文（批次七 · 7A）。
 *
 * 放在渲染层，不是主进程 —— 证据不是"渲染层更方便"，是量出来的：
 *   · pdfjs-dist / mammoth 现在是 devDependencies，而 electron-builder 的
 *     files 匹配器（fileMatcher.js）**只认 `!` 开头的负模式**，devDependencies
 *     永不进包。主进程 require 它们，开发时能跑、打包后必然 "Cannot find module"。
 *   · pdfjs v6 的标准版要用 `Uint8Array.prototype.toHex`；本机 Node 24 里没有
 *     （实测 `hashOriginal.toHex is not a function`），而 Electron 44 的
 *     Chromium 里有（探针实测 `typeof === 'function'`）。
 *   · pdfjs 必须有 worker，而生产环境是 loadFile 的 file:// 页面。探针实测
 *     `new Worker(new URL('./echo.mjs', import.meta.url), {type:'module'})`
 *     在 file:// 下能建起来、能收发消息；CSP 里本来就有 `worker-src 'self'`。
 *
 * 三件事都在本机验过才这么定的。到这里是「能不能」，不是「猜大概可以」。
 *
 * 解析能力与附件能力是两件事：**任何白名单内的文件都能附到政策记录上**，
 * 但只有 pdf / docx / txt / md 提得出正文。提不出就如实说提不出 ——
 * 尤其是扫描件 PDF：解析"成功"了、字数 0，那必须能和"没解析过"分开，
 * 所以调用方拿到的是 ok:true + chars:0，而不是一个失败。
 */

/** 单份文件入库正文的上限。localStorage 总量就几 MB，一份 300 页的红头文件能把库撑爆。 */
export const MAX_TEXT_CHARS = 120000
/** 最多读多少页。护栏，不是能力上限 —— 撞上它会明说被截断。 */
export const MAX_PAGES = 300

const KIND_BY_EXT = {
  pdf: 'pdf', docx: 'docx', txt: 'text', md: 'text',
  // 2.3 OCR：图片直接走图片文字识别（jpg/png/webp/bmp）
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', bmp: 'image'
}

/** @param {any} name */
export function extOf(name) {
  const m = String(name || '').match(/\.([A-Za-z0-9]+)$/)
  return m ? m[1].toLowerCase() : ''
}

/** 这份文件能不能提正文：'pdf' | 'docx' | 'text' | 'unsupported'
 * @param {any} name
 */
export function detectDocKind(name) {
  return (/** @type {Record<string, string>} */ (KIND_BY_EXT))[extOf(name)] || 'unsupported'
}

/** 提不出正文的类型的说明文案（弹窗直接用，别在组件里再写一遍）
 * @param {any} name
 */
export function unsupportedNote(name) {
  const ext = extOf(name)
  return `${ext ? '.' + ext : '这个类型'} 的文件可以附在政策记录上，但这一版提不出正文` +
    `（能提的是 PDF / Word(.docx) / 纯文本 / 图片(jpg,png,webp)）`
}

/**
 * 正文截断。返回截断后的文本与是否截断过 —— 两个值一起给，
 * 因为调用方要能把"截断了"这件事说给用户听，而不是悄悄只存一半。
 */
/** @param {any} text */
export function truncateText(text, max = MAX_TEXT_CHARS) {
  const s = String(text == null ? '' : text)
  if (s.length <= max) return { text: s, truncated: false }
  return { text: s.slice(0, max), truncated: true }
}

/**
 * pdfjs 的一页 → 一行行文本。
 *
 * 不能简单 `items.map(i => i.str).join('')`：一行结束的标志在 item.hasEOL 上，
 * 全拼起来会让行尾和下一行行首黏成一个词，检索时就再也搜不到了。
 */
/** @param {any} items */
export function pageTextFromItems(items) {
  let out = ''
  for (const it of items || []) {
    if (!it) continue
    if (typeof it.str === 'string') out += it.str
    if (it.hasEOL) out += '\n'
  }
  return out
}

/**
 * 康熙部首 / CJK 兼容汉字：**屏幕上一样，码位不一样**。
 *
 * 由 Word、Chrome 导出的 PDF 很常见地这样存字：「生」写成 U+2F63（康熙部首 生）、
 * 「一」写成 U+2F00。看着与「生」「一」完全相同，但不做归一的话，用户搜
 * 「第一条」永远搜不到「第⼀条」，而且看不出哪里不对。
 *
 * 这不是推测：探针拿 Chrome 印出来的真 PDF 量到，一份《关于做好学生资助工作的通知》
 * 提出来是《关于做好学⽣资助⼯作的通知》，六个字全是部首码位。
 *
 * **只对这些码位做 NFKC，不整段 normalize**：全量 NFKC 会把「①」变成「1」、
 * 「㈠」变成「(一)」、「㎡」变成「m2」—— 那些在公文里是内容，不是噪音。
 */
const COMPAT_IDEOGRAPH = /[\u2E80-\u2FDF\uF900-\uFAFF]/
const COMPAT_IDEOGRAPH_ALL = /[\u2E80-\u2FDF\uF900-\uFAFF]/g

/** @param {any} text */
export function unifyCompatIdeographs(text) {
  const s = String(text == null ? '' : text)
  if (!COMPAT_IDEOGRAPH.test(s)) return s
  return s.replace(COMPAT_IDEOGRAPH_ALL, ch => ch.normalize('NFKC'))
}

/**
 * 页正文清洗：行首行尾空白收掉，三个以上连续换行压成两个（保留分段）。
 *
 * 顺便把三种「看着像空格」的字符收成普通空格：不换行空格（U+00A0）、
 * 全角空格（U+3000）、制表符。中文公文里这三种都常见，留着它们以后，
 * 用户搜「第一条」会搜不到「第一条」，而且看不出差别 —— 断行是从 PDF 里
 * 抄来的，抄进来的空白就该按普通空白处理。
 *
 * 再顺手把康熙部首那类「同形不同码」的字归一（见上）—— 同一类坑，收在一处。
 */
/** @param {any} text */
export function cleanPageText(text) {
  return unifyCompatIdeographs(String(text || ''))
    .split('\n')
    .map(line => line.replace(/[ \t\u00a0\u3000]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * 默认的两种解析器。**用动态 import**，不是为了懒加载好看 ——
 * vitest 跑在 node 环境里，一旦这里写成顶层 import，测试文件 import 本模块
 * 就会把 pdfjs 与它的 worker 一起拉进来，测试直接挂。
 * 动态 import 也让这条路径可以被替换（见 loaders 参数）。
 */
const defaultLoaders = {
  /** @param {any} buffer @param {{onProgress?:Function}} [opts] */
  async parsePdf(buffer, { onProgress } = {}) {
    // 拿文档这一段（worker、isEvalSupported、销毁方式）与详情抽屉里的预览
    // 是**同一份实现** —— 见下面的 borrowPdfDocument。
    const { doc, numPages: totalPages, release } = await borrowPdfDocument(buffer)
    const pages = []
    let chars = 0
    let truncated = false
    try {
      for (let n = 1; n <= totalPages; n++) {
        if (n > MAX_PAGES || chars >= MAX_TEXT_CHARS) { truncated = true; break }
        const page = await doc.getPage(n)
        const content = await page.getTextContent()
        const text = cleanPageText(pageTextFromItems(content.items))
        pages.push({ n, text })
        chars += text.length
        // 放掉这一页的算符表：300 页的文件不至于把 worker 的内存撑大
        page.cleanup()
        if (typeof onProgress === 'function') {
          onProgress(Math.round((n / Math.min(totalPages, MAX_PAGES)) * 100), `已读 ${n}/${totalPages} 页`)
        }
        // 单页也要能提前停：一页 20 万字的情况不是没有
        if (chars >= MAX_TEXT_CHARS) { truncated = true; break }
      }
    } finally {
      await release()
    }
    return { pages, truncated, totalPages }
  },

  /** @param {any} buffer */
  async parseDocx(buffer) {
    const mammoth = await import('mammoth')
    // 浏览器构建（package.json 的 browser 字段）认 arrayBuffer，不认 Node 的 path
    const result = await mammoth.extractRawText({ arrayBuffer: buffer })
    const text = String(result.value || '')
    // docx 没有页的概念，所以 n 为 null —— 出处里据此不写"第几页"
    return { pages: [{ n: null, text }], truncated: false, messages: result.messages || [] }
  },

  // 2.3 OCR：图片直接识别文字
  /** @param {any} file @param {{onProgress?:Function}} [opts] */
  async parseImage(file, { onProgress } = {}) {
    const { text } = await extractFromImage(file, { onProgress })
    return { pages: [{ n: null, text }], truncated: false }
  }
}

/** 复用同一个 worker（模块级单例）。浏览器关掉进程就没了，不需要清理。 */
/** @type {any} */
let pdfWorker = null

/**
 * 收尾：把这一份文档从 worker 里放掉。
 *
 * **pdfjs v6 里只有 PDFDocumentLoadingTask 有 destroy()，PDFDocumentProxy 没有**
 * —— 上一版这里写的是 `doc.destroy()`，在 v6 里必然抛
 * `doc.destroy is not a function`。阴险的不是这个错，是它抛的位置：
 * 走到这一行时正文**已经全部提完了**，于是异常被外层 catch 接住，
 * 一份成功的解析被报成「解析PDF时出错」，提好的正文整份丢掉，
 * 用户看到的是"文件导进来了、一个字都没有"。
 *
 * 终端的单测看不见它 —— 那边注入的是假解析器，根本没有 destroy 这回事；
 * 是打包后的真应用探针跑出来的（见 tests/docParser.test.js 的说明）。
 *
 * 清理失败**不许**影响已经取到的正文：那是资源问题，不是数据问题。
 */
/**
 * @param {any} task
 * @param {any} doc
 */
async function releasePdfDocument(task, doc) {
  try {
    if (task && typeof task.destroy === 'function') await task.destroy()
    else if (doc && typeof doc.cleanup === 'function') await doc.cleanup()
  } catch (err) {
    console.warn('[政策] PDF 资源清理失败（正文不受影响）', err)
  }
}

/**
 * 借一份 PDF 文档（7C：详情抽屉的预览要用同一套）。
 *
 * worker 的起法、`isEvalSupported`、以及"怎么收尾"只有这一份实现 ——
 * 提正文和画页面是两条路，但"怎么把这个 PDF 打开"必须只有一种答案，
 * 否则迟早有一处忘了 release，或者有一处用了在打包后会被 CSP 拦掉的起 worker 方式。
 *
 * 这里**刻意不走 GlobalWorkerOptions.workerSrc**：pdfjs 会先做一次同源判断，
 * 而 file:// 页面的源是 "null"，判断必然失败，于是它把 worker 包成一个 blob
 * 再起 —— 那一手会被生产 CSP 的 `worker-src 'self'` 拦掉（blob: 不是 'self'）。
 * 直接把起好的 worker 交给 workerPort，这段弯路就不存在了。
 * 一个 worker 反复用：worker 起来要几十毫秒，每份文件都新建纯属浪费。
 *
 * **调用方必须在 finally 里调 release()** —— 不释放的话，这份文档会一直留在
 * worker 里（PDFDocumentProxy.cleanup() 并不把文档从 worker 里放掉）。
 */
/** @param {any} buffer */
export async function borrowPdfDocument(buffer) {
  const [lib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  ])
  if (!pdfWorker) {
    pdfWorker = new Worker(workerMod.default, { type: 'module' })
  }
  lib.GlobalWorkerOptions.workerPort = pdfWorker
  const task = lib.getDocument(/** @type {any} */ ({
    data: new Uint8Array(buffer),
    // 生产 CSP 是 `script-src 'self' 'wasm-unsafe-eval'`，没有 unsafe-eval，
    // 让 pdfjs 走非 eval 路径，免得解析到一半抛 CSP 错。
    isEvalSupported: false,
    useWorkerFetch: false
    // pdfjs 的 DocumentInitParameters 类型里没有 isEvalSupported（实现里有）；
    // 这一项是**刻意**传的（生产 CSP 没有 unsafe-eval），所以标注而不是删掉。
  }))
  const doc = await task.promise
  return {
    doc,
    // 先记下页数：release 之后就不该再读 doc 了
    numPages: doc.numPages,
    release: () => releasePdfDocument(task, doc)
  }
}

// ===== 2.3 OCR 图片文字识别 =====

/**
 * OCR 资源路径（2.3）。
 *
 * 打包时 extraResources 把 resources/ocr/（语言包 + worker + core）放进
 * <resourcesPath>/ocr。生产模式（window.electronAPI.resourcesPath 存在）指向本地，
 * 保证断网也能识别；开发模式（vite dev，无该通道）返回 null，tesseract.js 走默认 CDN。
 *
 * 返回 null 或 { langPath, workerPath, corePath }。
 */
export function ocrLocalPaths() {
  const rp =
    typeof window !== 'undefined' &&
    window.electronAPI &&
    window.electronAPI.resourcesPath
  if (!rp) return null
  const base = rp + '/ocr'
  return { langPath: base, workerPath: base + '/worker.min.js', corePath: base + '/core' }
}

/** @type {any} */
let ocrWorker = null

/** 借/建一个 tesseract worker（模块级单例，中文+英文）。 */
/** @param {{onProgress?:Function}} [opts] */
async function borrowOcrWorker({ onProgress } = {}) {
  if (ocrWorker) return ocrWorker
  const localOcr = ocrLocalPaths()
  const Tesseract = (await import('tesseract.js')).default
  ocrWorker = await Tesseract.createWorker('chi_sim+eng', 1, {
    // tesseract.js 默认会把 worker 脚本包一层 blob: 再启动；生产 CSP 只有
    // `worker-src 'self'`，file:// 页面里会被直接拦掉（Electron 探针实测）。
    // 使用安装包内置 worker 时必须直连本地文件；开发模式无 resourcesPath，
    // 仍保留默认 CDN + blob 路径。
    workerBlobURL: !localOcr,
    ...(localOcr || {}),
    logger: (m) => {
      if (m && m.status === 'recognizing text' && typeof onProgress === 'function') {
        onProgress(Math.round((m.progress || 0) * 100), '识别文字…')
      }
    }
  })
  return ocrWorker
}

/**
 * 图片 → 文字（2.3）。返回 { text, confidence }；失败抛 readable 错误。
 * @param {File|Blob} file 图片文件
 * @param {object} [opts]
 * @param {(percent:number,label:string)=>void} [opts.onProgress]
 */
/**
 * @param {any} file
 * @param {{onProgress?:Function}} [opts]
 * 返回的是**识别出来的那一段文本**（不是解析结果对象）：
 * OCR 这一层只负责"图 → 字"，入不入库、怎么截断由 parseDocumentFile 管。
 * （我第一版按其它解析器那样猜成 `{ok, pages…}`，类型检查当场说明它其实是 `{text, confidence}`。）
 * @returns {Promise<{text:string, confidence?:number}>}
 */
export async function extractFromImage(file, { onProgress } = {}) {
  const worker = await borrowOcrWorker({ onProgress })
  const { data } = await worker.recognize(file)
  return { text: cleanPageText(data.text), confidence: data.confidence }
}

/** 释放 OCR worker（测试收尾用；运行期复用到进程结束即可） */
export async function __resetOcrWorker() {
  if (ocrWorker) {
    try { await ocrWorker.terminate() } catch (_) { /* 忽略 */ }
    ocrWorker = null
  }
}

/**
 * 扫描件 PDF 逐页图片识别（2.3）：pdfjs 渲染每页到 canvas，再交给 tesseract。
 * 返回 { pages: [{n, text}], truncated: false }；OCR 不可用或全失败时返回 null。
 */
/**
 * @param {any} buffer
 * @param {{onProgress?:Function}} [opts]
 * @returns {Promise<{pages:any[], truncated:boolean}|null>}
 */
export async function ocrPdfScan(buffer, { onProgress } = {}) {
  const { doc, numPages, release } = await borrowPdfDocument(buffer)
  try {
    const worker = await borrowOcrWorker({ onProgress })
    const pages = []
    for (let n = 1; n <= numPages; n++) {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.min(viewport.width, 4096)
      canvas.height = Math.min(viewport.height, 4096)
      const ctx = canvas.getContext('2d')
      // 这一版 pdfjs 的类型要求 RenderParameters 带 canvas（v5 起 canvas 变必填），
      // 而运行时只给 canvasContext 照旧可用 —— 标注，不改调用方式。
      await page.render(/** @type {any} */ ({ canvasContext: ctx, viewport })).promise
      const { data } = await worker.recognize(canvas)
      pages.push({ n, text: cleanPageText(data.text) })
      if (typeof onProgress === 'function') {
        onProgress(Math.round((n / numPages) * 100), `扫描件识别 ${n}/${numPages} 页`)
      }
    }
    return { pages, truncated: false }
  } catch (err) {
    console.warn('[政策] 扫描件 OCR 失败（可手动补文字）', err)
    return null
  } finally {
    release()
  }
}

const KIND_LABEL = { pdf: 'PDF', docx: 'Word 文档', text: '文本', image: '图片' }


/**
 * 解析一个文件。
 *
 * @param {File|Blob} file          带 name 的 File（或至少带 name）
 * @param {object}   [opts]
 * @param {Function} [opts.onProgress]  (percent, label) => void
 * @param {{parsePdf?:Function, parseDocx?:Function, parseImage?:Function,
 *   scanOcr?:Function}} [opts.loaders] 测试注入用，默认走 defaultLoaders。
 *   写成 Function 而不是逐个签名：这一层只负责**调**它们，形状由各解析器自己定
 * @returns {Promise<{ok:true, kind:any, pages:any[], chars:number, truncated:boolean, note:string, at:string} |
 *                   {ok:false, reason:string, error:string}>}
 *          reason: 'unsupported' 提不出正文的类型
 *                  'empty'       文件是空的
 *                  'failed'      解析器抛了（带 error 原文）
 */
export async function parseDocumentFile(file, { onProgress, loaders = defaultLoaders } = {}) {
  // File 有 name、Blob 没有（类型是 Blob|File 联合），取的时候按可选处理
  const name = String((file && /** @type {any} */ (file).name) || '')
  const kind = detectDocKind(name)
  if (kind === 'unsupported') {
    return { ok: false, reason: 'unsupported', error: unsupportedNote(name) }
  }
  if (!file || file.size === 0) {
    return { ok: false, reason: 'empty', error: '这个文件是空的（0 字节）' }
  }

  try {
    const buffer = await file.arrayBuffer()
    let raw
    if (kind === 'pdf') raw = await (/** @type {any} */ (loaders)).parsePdf(buffer, { onProgress })
    else if (kind === 'docx') raw = await (/** @type {any} */ (loaders)).parseDocx(buffer)
    else if (kind === 'image') raw = await (/** @type {any} */ (loaders)).parseImage(file, { onProgress })
    else {
      const text = cleanPageText(new TextDecoder('utf-8').decode(buffer))
      raw = { pages: [{ n: null, text }], truncated: false }
    }

    // 逐页收进上限，然后把"总共多少、入了多少"一并说清
    const pages = []
    let chars = 0
    for (const p of raw.pages || []) {
      const text = p && typeof p.text === 'string' ? p.text : ''
      if (chars >= MAX_TEXT_CHARS) { raw.truncated = true; break }
      const room = MAX_TEXT_CHARS - chars
      if (text.length > room) { raw.truncated = true }
      pages.push({ n: p.n == null ? null : Number(p.n), text: text.slice(0, room) })
      chars += Math.min(text.length, room)
    }

    const warnings = []
    if (raw.truncated) {
      warnings.push(`正文较长，只入库了前 ${MAX_TEXT_CHARS / 10000} 万字` +
        (raw.totalPages ? `（原文件共 ${raw.totalPages} 页）` : ''))
    }
    if (!chars) {
      // 解析成功、一个字都没提出来：扫描件 PDF / 空白图片就是这样。**这不是失败**，
      // 但必须说出来 —— 不说的话，用户在检索里找不到这份文件，只能猜到"软件坏了"。
      //
      // 2.3：PDF 有页但没文字 → 自动走逐页图片识别（OCR）。OCR 成功则接管正文，
      // 失败/没字则明确告知"可手动补充"，不再说"这一版还没接图片识别"。
      if (kind === 'pdf' && pages.length) {
        const ocr = await (loaders.scanOcr
          ? loaders.scanOcr(buffer, { onProgress })
          : ocrPdfScan(buffer, { onProgress })).catch(() => null)
        if (ocr && ocr.pages.some((/** @type {any} */ p) => (p.text || '').trim())) {
          pages.splice(0, pages.length, ...ocr.pages.map((/** @type {any} */ p) => ({
            n: p.n == null ? null : Number(p.n),
            text: p.text.slice(0, MAX_TEXT_CHARS)
          })))
          chars = pages.reduce((/** @type {any} */ a, /** @type {any} */ p) => a + p.text.length, 0)
          if (chars > MAX_TEXT_CHARS) { raw.truncated = true; chars = MAX_TEXT_CHARS }
          warnings.push('扫描件已自动图片识别（识别文字可能有误，可在详情页手动核对补充）')
        } else {
          warnings.push('这份 PDF 里没有可复制的文字，自动图片识别也未提取到内容，可在详情页手动补充')
        }
      } else if (kind === 'image') {
        warnings.push('图片识别未提取到文字（可手动补充正文）')
      } else {
        warnings.push('没有提取到文字')
      }
    }
    const msgCount = (raw.messages || []).length
    if (msgCount) warnings.push(`解析器报了 ${msgCount} 条提醒（不影响正文）`)

    return {
      ok: true,
      kind,
      pages,
      chars,
      truncated: !!raw.truncated,
      note: warnings.join('；'),
      at: new Date().toISOString()
    }
  } catch (error) {
    return { ok: false, reason: 'failed', error: readableParseError(error, kind) }
  }
}

/** 把解析器的异常翻成用户能懂的话；翻不出来就原样带上原文，别吞 */
/**
 * @param {any} error
 * @param {any} kind
 */
export function readableParseError(error, kind) {
  const name = (error && error.name) || ''
  const msg = (error && error.message) || String(error || '')
  if (name === 'PasswordException') return '这份 PDF 有密码，需要先解密才能入库'
  if (name === 'InvalidPDFException') return '这不是一份能打开的 PDF（文件可能已损坏）'
  if (kind === 'docx' && /zip|end of central directory/i.test(msg)) {
    return '这不是一份 .docx（老式 .doc 存不了文字，请另存为 .docx 或 PDF）'
  }
  const label = (/** @type {Record<string, string>} */ (KIND_LABEL))[kind] || '文件'
  return `解析${label}时出错：${msg || '未知原因'}`
}

/** 只在测试里用来把单例 worker 复位 */
export function __resetPdfWorker() {
  pdfWorker = null
}
