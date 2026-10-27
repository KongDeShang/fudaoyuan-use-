/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 从原文页里认出**正文**和**附件**（批次八 · 10d）。
 *
 * 归档时把详情页抓回来，就为了这两样东西：正文进 `content`（于是能被检索、
 * 能被 AI 引用），附件（通知文件的 PDF/docx）下载下来解析，正文进 `parsed`。
 *
 * ── 为什么"认正文"这件事要单写一个文件 ────────────────────────────────
 * 这不是从页面里抠一个字符串，是在**猜哪一块是这份文件本身**。猜错了的代价
 * 不是显示难看，是：一段导航菜单混进正文，从此它可被检索、可被 AI 当条文引用，
 * 而用户完全不知道那句话是网页上的按钮。所以这里的三条判据 —— 正文块要够长、
 * 里面链接占比要低、要能在候选里挑出**最紧的那一块** —— 都要说得出理由，
 * 也都要能被单测钉住。
 *
 * 认不出来的**如实说认不出来**（返回 ok:false + reason），绝不把整页文字
 * 塞进正文：一份带导航、页脚、版权声明的"正文"比没有正文更糟 —— 检索会命中它，
 * 引用会引到它，而它里面没有一句是政策。
 */

// 链接归一与标题归一各有**一处**定义（都在采集那一套里），这里不重写：
// 两处各写一份的话，「javascript:void(0) 算不算链接」迟早有两个答案。
import { resolveLink, normalizeTitle } from './extract'
// 文本清洗（康熙部首归一、空白收拢、超长截断）与"哪些类型提得出正文"
// 也一样 —— 附件走的是同一套判定，见 batch 七 的 docParser / policy。
import { extOf, cleanPageText, truncateText, MAX_TEXT_CHARS } from '../docParser'
import { PARSEABLE_EXT } from '../policy'

/** 这些标签里的东西不算正文：不是文字（脚本/样式/画布/内嵌页），
 *  或者按 HTML5 的定义就是"导航性"的（nav / footer / aside）。 */
const SKIP_TAGS = new Set([
  'script', 'style', 'noscript', 'template', 'iframe', 'svg', 'canvas',
  'form', 'button', 'select', 'input', 'textarea', 'nav', 'footer', 'aside'
])

/**
 * 会断行的标签。正文拼成一段不分行的话，`splitParagraphs`（policy.js）就再也
 * 切不出段落，条款切分跟着全糊在一块 —— 断行不是排版，是可检索性的前提。
 *
 * `header` **不在这里的删除表里**（见上）：它既可能是网站的页头，也可能是
 * 文章里的标题区，按 HTML5 它两者都合法。删错的代价是把标题丢掉，
 * 留着最多多一点噪音 —— 两害相权，留着。
 *
 * 注意 `br` 不在这个集合里，它单独处理（它只断行，不换段）。
 */
const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'main', 'blockquote', 'pre',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'li', 'ul', 'ol', 'dl', 'dt', 'dd',
  'tr', 'td', 'th', 'table', 'thead', 'tbody', 'figure', 'figcaption', 'hr'
])

/**
 * 正文最短多少字才算"认出来了"。
 *
 * 80 是个很低的门槛（一份通知的正文通常几百到上万字），它拦的是那些
 * "只有一行标题"的容器 —— 那种页面多半内容在别处，或者要 JS 才渲染出来。
 */
export const MIN_ARTICLE_CHARS = 80

/**
 * 候选块里链接文字占比的上限。超了就不认它是正文。
 *
 * 这一条专治"整页都是链接"的页面：列表页、导航页、聚合页。它们的**文字确实很多**，
 * 密度算法单看长度会高高兴兴地选中最长的那块，而那块是目录。
 */
export const MAX_LINK_RATIO = 0.6

/**
 * 已知的正文容器（各大 CMS 的通病式类名）。
 *
 * 有它们就先用它们 —— 这是**页面作者自己声明**的"正文在这"，比我们从外面猜准。
 * 但命中不等于照收：太短的还会往下走密度那一路（一个空的 `#content` 壳子
 * 在很多模板里是给 JS 用的占位）。
 *
 * 这一份是**优先队列，不是白名单**：不在表里的页面走密度那一路，一样能认出来。
 * 表越长越容易维护成一份过期清单，所以只留最通用的那几个。
 */
export const ARTICLE_CONTAINERS = [
  '#vsb_content', // 西安博达（很多高校）
  '.v_news_content', // 同上，另一种写法
  '#vsb_content_2',
  '.TRS_Editor', // TRS（常见于院系站点）
  '#zoom', // 政务/高校常见的"正文"id
  '.article-content',
  '.articleContent',
  '.news_content',
  '.news-content',
  '.content_article',
  '#content_body',
  '#js_content', // 微信公众号文章
  'article'
]

/** 出现在链接文字里、暗示"这是一个附件"的词 */
const ATTACH_HINT = /附件|下载|通知文件|点击下载|全文|文件/

/**
 * "页面壳子"的扩展名。附件常挂在 `/system/_content/download.jsp?id=12345`
 * 这类地址上 —— 路径看着像一个网页，**真名只在响应头里**。没有这一条，
 * ATTACH_HINT 那一类最典型的例子反而会被 `!ext` 挡在外面。
 *
 * 只放页面壳子，不放图片/音视频：一张配图不该因为链接文字里有个"下载"字
 * 就被当成通知文件（见 ATTACHMENT_EXT 那条注释）。收错了的代价是把它下载、存进
 * 政策库、再去解析一遍 —— 而记录上只有一个附件位。
 */
const PAGE_EXT = ['htm', 'html', 'shtml', 'asp', 'aspx', 'jsp', 'php', 'do', 'action']

/**
 * 附件链接可能带的扩展名。**只认这些**：一张页面配图不是"通知文件"，
 * 把它算成附件会让"原文页还有 N 个附件"这句话变成一句废话。
 */
export const ATTACHMENT_EXT = [
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'rtf',
  'wps', 'et', 'dps', 'csv', 'zip', 'rar', '7z'
]

/** @param {any} node */
function tagOf(node) {
  return node && node.nodeType === 1 ? String(node.tagName || '').toLowerCase() : ''
}

/** @param {any} node */
function isSkipped(node) {
  return SKIP_TAGS.has(tagOf(node))
}

/**
 * 一个元素的文字，**块级标签之间断段**、`<br>` 断行。
 *
 * 不能直接 `el.textContent`：那样整篇正文会挤成一行，段落没了，检索里的
 * 「学生 资助」（多词取交集）之类的用法还勉强能过，但条款切分（policy.js 的
 * splitClauses/splitParagraphs 按行分段）会彻底失效 —— 一份通知会变成"一段"。
 * @param {any} el
 */
export function elementText(el) {
  if (!el) return ''
  if (el.nodeType === 3) return String(el.nodeValue || '')
  let out = ''
  for (const node of el.childNodes) {
    if (node.nodeType === 3) {
      out += String(node.nodeValue || '')
      continue
    }
    if (node.nodeType !== 1) continue
    if (isSkipped(node)) continue
    const tag = tagOf(node)
    if (tag === 'br') {
      out += '\n'
      continue
    }
    const inner = elementText(node)
    out += BLOCK_TAGS.has(tag) ? `\n\n${inner}\n\n` : inner
  }
  return out
}

/** 这份 HTML 解出来的文档；解不开返回 null（调用方据此说"页面解不开"）
 * @param {any} html
 */
function parseHtml(html) {
  try {
    const doc = new DOMParser().parseFromString(String(html), 'text/html')
    return doc && doc.body ? doc : null
  } catch (_) {
    return null
  }
}

/** 把角落里的节点真的从树里摘掉：算分时它们已经不参与，但**读正文时也不该读到**
 * @param {any} doc
 */
function stripNoise(doc) {
  for (const tag of SKIP_TAGS) {
    for (const el of doc.querySelectorAll(tag)) el.remove()
  }
}

/**
 * 一棵子树里的文字长度（含块级断行带来的换行符）。
 *
 * 记忆化：候选有几百上千个，每个都走一遍子树是 O(n·深度)；一次自底向上的
 * 遍历把每个元素的结果存下来，整体就是 O(n)。差异在一个大页面上是几十毫秒，
 * 而它发生在用户点「归档」之后 —— 那一下本来就在等网络。
 */
function makeLengths() {
  const textCache = new Map()
  const linkCache = new Map()

  /** @param {any} el */
  function textLen(el) {
    if (textCache.has(el)) return textCache.get(el)
    let n = 0
    for (const node of el.childNodes || []) {
      if (node.nodeType === 3) n += String(node.nodeValue || '').length
      else if (node.nodeType === 1 && !isSkipped(node)) n += textLen(node)
    }
    textCache.set(el, n)
    return n
  }

  /** 这棵子树里"在那个 `<a>` 里面"的字数 —— 用来算链接占比 */
  /** @param {any} el */
  function linkLen(el) {
    if (linkCache.has(el)) return linkCache.get(el)
    const tag = tagOf(el)
    let n = 0
    if (tag === 'a') {
      n = textLen(el)
    } else {
      for (const child of el.children || []) n += linkLen(child)
    }
    linkCache.set(el, n)
    return n
  }

  /** 元素在树里的深度，用来在长度并列时选更"贴"的那一块 */
  /** @param {any} el */
  function depth(el) {
    let d = 0
    let p = el.parentElement
    while (p) {
      d++
      p = p.parentElement
    }
    return d
  }

  return { textLen, linkLen, depth }
}

const DENSITY_TAGS = ['div', 'section', 'article', 'td', 'main', 'body']

/**
 * 按"文字最多、链接最少、块最紧"挑正文块。
 *
 * 三步，顺序不能换：
 *   ① 候选 = 够长的块（短于 MIN_ARTICLE_CHARS 的连参选资格都没有）；
 *   ② 分值 = 正文字数 − 链接里的字数。**减掉链接**是关键：导航栏的字全是链接，
 *      一份通知的正文几乎没有链接，"字数多"和"链接少"这两件事合起来才指得准；
 *   ③ 在分值接近的候选里挑**最短**的那一块。这一条专治套娃：`<body>`、
 *      一个外层 div、内层 div 的文字几乎一样多，谁的分都高 —— 选最长的那个
 *      等于把导航和页脚一起收进来；选最短的那个才是"刚好装下正文"的那个盒子。
 *      所以阈值是 0.85 倍而不是"最高的那个"：差一点点分、但明显更紧的块要赢。
 * @param {any} doc
 * @param {{textLen: Function, linkLen: Function, depth: Function}} tools
 */
function denseCandidate(doc, { textLen, linkLen, depth }) {
  const body = doc.body
  const total = textLen(body)
  if (total < MIN_ARTICLE_CHARS) return null

  const cands = []
  for (const el of doc.querySelectorAll(DENSITY_TAGS.join(','))) {
    const len = textLen(el)
    if (len < MIN_ARTICLE_CHARS) continue
    const links = linkLen(el)
    if (links / len > MAX_LINK_RATIO) continue
    cands.push({ el, len, score: len - links })
  }
  if (!cands.length) return null

  const max = Math.max(...cands.map((c) => c.score))
  const finalists = cands.filter((c) => c.score >= max * 0.85)
  finalists.sort((a, b) => a.len - b.len || depth(b.el) - depth(a.el))
  return finalists[0].el
}

/** 一份 URL 里的路径与扩展名（查询串里的 `.pdf` 不算扩展名）
 * @param {any} url
 */
function pathOf(url) {
  try {
    return new URL(url).pathname
  } catch (_) {
    return String(url || '')
  }
}

/**
 * 页面里像附件的链接。
 *
 * 两种都收：
 *   · 扩展名在 ATTACHMENT_EXT 里的 —— 最可靠的一类；
 *   · **地址是页面壳子（或没有扩展名）、而链接文字里有「附件 / 下载 / 通知文件」的**
 *     —— 学校网站的附件常常挂在 `/system/_content/download.jsp?id=12345` 这种
 *     地址上，文件名只在响应头里。不收这一类，最常见的那些附件反而一个都下不到。
 *     真名由主进程从 Content-Disposition 里取（见 main/feeds/fetcher.js）。
 *
 * 判据里带 PAGE_EXT 而不是"没有扩展名"是有代价的：一个通向**详情页**的链接，
 * 只要文字写着「附件」，也会被收进来。但那是可以兜住的 —— 主进程的白名单
 * （main/docsIpc.js 的 ALLOWED_EXT）不收 .htm/.jsp 这类，下载完存不进库时
 * 会写一句「附件没能存进政策库（不支持的文件类型：.htm）」，用户看得见。
 * 反过来漏掉 download.jsp 那一类，是"最常见的附件一个都下不到"，而且**没有声音**。
 * @param {any} doc
 * @param {any} baseUrl
 */
export function findAttachments(doc, baseUrl) {
  if (!doc || !doc.querySelectorAll) return []
  const out = []
  const seen = new Set()
  for (const a of doc.querySelectorAll('a[href]')) {
    const url = resolveLink(a.getAttribute('href'), baseUrl)
    if (!url) continue
    const name = normalizeTitle(elementText(a))
    const ext = extOf(pathOf(url))
    const byExt = ATTACHMENT_EXT.includes(ext)
    const byHint = !byExt && (ext === '' || PAGE_EXT.includes(ext)) && !!name && ATTACH_HINT.test(name)
    if (!byExt && !byHint) continue
    if (seen.has(url)) continue
    seen.add(url)
    out.push({ url, name: name || pathOf(url), ext, byHint: byHint && !byExt })
  }
  return out
}

/**
 * 从抓回来的 HTML 里认正文、找附件。
 *
 * `kind` 写成 `string` 而不是三个字面量的联合：它是**算出来的**（识别函数给），
 * 写联合只会让函数体里每条 return 都对不上（TS 把 `'none'` 拓宽成 string）。
 * 取值就是那三个：container（页面自己声明）/ density（密度算法认出来）/ none（没认出来）。
 *
 * @returns {{ok:boolean, kind:string, text:string, chars:number,
 *            truncated:boolean, attachments:any[], reason:string, container:string}}
 *   `kind` 是**怎么认出来的**（已知容器 / 密度算法 / 没认出来），它会写进记录的
 *   备注 —— 用户有权知道这段正文是页面自己声明的，还是我们猜的。
 *   `ok:false` 时 `attachments` 一般也是空的（那两条路连文档都没解出来，没找过附件），
 *   **只有"解出来了、但正文认不出来"那一条例外**：附件照旧带出去，见下面 ③。
 * @param {any} html
 * @param {any} baseUrl
 */
export function extractArticle(html, baseUrl) {
  const nothing = (/** @type {any} */ reason) =>
    ({ ok: false, kind: 'none', text: '', chars: 0, truncated: false, attachments: [], reason, container: '' })

  if (!html || !String(html).trim()) return nothing('抓回来的是一张空页面')
  const doc = parseHtml(html)
  if (!doc) return nothing('这张页面解不开（可能不是 HTML）')

  stripNoise(doc)
  const attachments = findAttachments(doc, baseUrl)

  // ① 页面自己声明的正文区
  for (const sel of ARTICLE_CONTAINERS) {
    let el
    try {
      el = doc.querySelector(sel)
    } catch (_) {
      continue // 选择器表是我们自己写的，写错了不该让整件事崩在这里
    }
    if (!el) continue
    const text = cleanPageText(elementText(el))
    if (text.length >= MIN_ARTICLE_CHARS) {
      const { text: kept, truncated } = truncateText(text, MAX_TEXT_CHARS)
      return { ok: true, kind: 'container', text: kept, chars: kept.length, truncated, attachments, reason: '', container: sel }
    }
  }

  // ② 密度
  const best = denseCandidate(doc, makeLengths())
  if (best) {
    const text = cleanPageText(elementText(best))
    if (text.length >= MIN_ARTICLE_CHARS) {
      const { text: kept, truncated } = truncateText(text, MAX_TEXT_CHARS)
      return { ok: true, kind: 'density', text: kept, chars: kept.length, truncated, attachments, reason: '', container: '' }
    }
  }

  // ③ 认不出来就如实说。**绝不把整页文字当正文** —— 见文件头。
  //
  // 但找到的附件**照旧带出去**：正文认不出来，和"这份文件没有附件"是两件事。
  // 一份改版过的通知页很常见 —— 正文块换了类名，我们认不出，而通知文件的 PDF
  // 就挂在页面里。丢掉它，用户拿到的是一条既没有正文、也没有附件的记录，
  // 备注里只写着"认不出来"；那个文件明明已经被我们找到了。找到的东西不许
  // 悄悄不见（这条改动是拿真页面跑探针量出来的：probe-8d 的 1002）。
  const total = cleanPageText(elementText(doc.body)).length
  const reason = total < MIN_ARTICLE_CHARS
    ? '原文页上没几句文字（内容可能是脚本加载出来的）'
    : '原文页的文字几乎全是链接（看着像列表或导航页），认不出哪一块是正文'
  return { ...nothing(reason), attachments }
}

/**
 * 从找到的附件里挑一个下载。
 *
 * 只挑**一个**，因为政策记录上只有一个 `file` 位（policy.js 的 normalizeAttachedFile）。
 * 挑哪个：
 *   ① 优先扩展名可解析的那一类（pdf/docx/txt/md）—— 下载它的目的是拿到正文，
 *      一个 .zip 下下来既存不进检索，又白占一次下载；
 *   ② 没有可解析扩展名的，挑第一个**靠链接文字认出来的**（地址是 download.jsp
 *      这类页面壳子，或者干脆没有扩展名），把判断交给主进程给的
 *      Content-Disposition（那才是真名）。
 *
 * 一个都不合适时**返回空 pick 和一句理由**，由调用方写进记录备注 ——
 * 用户看到的是"原文页有 2 个附件，都不是能提取正文的类型"，
 * 而不是"归档完了、正文是空的"（后者等于什么都没说）。
 * @param {any} attachments
 */
export function planAttachment(attachments) {
  const list = Array.isArray(attachments) ? attachments : []
  const parseable = list.find((a) => a && PARSEABLE_EXT.includes(a.ext))
  if (parseable) return { pick: parseable, reason: '' }
  const hinted = list.find((a) => a && a.byHint)
  if (hinted) return { pick: hinted, reason: '' }
  if (!list.length) return { pick: null, reason: '', others: 0 }
  const exts = [...new Set(list.map((a) => (a.ext ? `.${a.ext}` : '无扩展名')))]
  return {
    pick: null,
    others: list.length,
    reason: `原文页另外挂了 ${list.length} 个附件（${exts.join('、')}），都不是能提取正文的类型`
  }
}
