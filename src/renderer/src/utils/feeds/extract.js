/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 采集规则引擎：把抓回来的 HTML 变成条目列表（批次八 · 10a）。
 *
 * 这里**不发请求**。请求在主进程（`src/main/feeds/fetcher.js`）—— 那边有一段
 * 说明为什么抓取与解析分在两侧。简单说：跨域只能主进程做，而"要 CSS 选择器
 * 就得有真的 HTML 解析器"，渲染层正好有一个（DOMParser），不用为此引第三方库。
 *
 * ── 四条不许静默的界线 ──────────────────────────────────────────────
 *  ① **"一条都没匹配到"是规则的失败，不是"这页没有条目"。** 两者在界面上都
 *     表现为空列表，但前者要用户去改选择器，后者要用户去换页面。所以匹配 0 行
 *     返回 kind:'empty'，而不是 ok:true + 空数组。
 *  ② **选择器语法错要当场说。** `querySelectorAll('..bad')` 会抛 DOMException；
 *     吞掉它，用户看到的就是"点测试抓取没反应"。
 *  ③ **留空 ≠ 填错。** 某一栏留空是"用默认"（标题取行里第一个 `<a>`），必须照做；
 *     某一栏填了却一行都没匹配到，是"选择器指错地方了"，必须**说出来**（miss 计数），
 *     绝不能悄悄退回默认 —— 那样用户会以为自己配对了。
 *  ④ **匹配上了但被丢掉的条目要如实计数。** `matched: 20, kept: 3` 说明规则有问题，
 *     只说 kept:3 会让人以为页面只有 3 条。
 */

/** 日期写法：给的是**一组可选的形状**，不是一个格式化引擎。
 *  学校公告页实际就那么几种，认不出来的返回空串（并如实显示成"日期未识别"），
 *  绝不猜一个日期出来 —— 猜错了会让"同一篇通知"在上一次和这一次抓取里
 *  算出两个不同的 key，去重就失效了。 */
export const DATE_FORMATS = ['auto', 'iso', 'cn', 'slash']

/** @type {Record<string, RegExp>} */
const DATE_PATTERNS = {
  // 年月日之间允许 - / . 和"年月日"
  auto: /(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/,
  iso: /(\d{4})-(\d{1,2})-(\d{1,2})/,
  cn: /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})/,
  slash: /(\d{4})\/(\d{1,2})\/(\d{1,2})/
}

/**
 * 从一段文字里读出日期，统一成 `YYYY-MM-DD`。读不出来返回空串。
 *
 * 只认"年月日"三件都齐的写法：只写「10-04」的（很多列表页省略年份）需要从
 * 页面上下文推年份，而这个函数拿不到那个上下文 —— 与其推一个可能错的年份，
 * 不如交回空串让界面如实说"日期没识别出来"。
 * @param {any} text
 */
export function parseDateText(text, format = 'auto') {
  const s = String(text == null ? '' : text)
  const re = DATE_PATTERNS[format] || DATE_PATTERNS.auto
  const m = re.exec(s)
  if (!m) return ''
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  // 13 月 40 日这种也要挡住：正则只保证是数字，不保证是日期
  if (y < 1900 || y > 2999 || mo < 1 || mo > 12 || d < 1 || d > 31) return ''
  return `${m[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** 标题里的换行、连续空格、全角空格都压成单个空格；首尾去掉。
 *  JS 的 `\s` 本来就含全角空格 U+3000（以及不换行空格 U+00A0），不需要在
 *  字符类里再写一个字面量的全角空格 —— 那个字面量在源码里也看不出来。 */
/** @param {any} text */
export function normalizeTitle(text) {
  return String(text == null ? '' : text)
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 去重用的键（10b 拿它比对历史条目）。
 *
 * **不含链接**：同一篇通知在不同列表页上的链接可能带不同的跟踪参数，
 * 甚至换过一次域名；标题+日期才是"是不是同一件事"的判据。
 * 标题也做一次归一（去掉空白、统一大小写），否则「关于…的通知」与
 * 「关于…的通知 」会被当成两条。
 * @param {any} item
 */
export function itemKey(item) {
  const t = normalizeTitle(item && item.title).replace(/\s/g, '').toLowerCase()
  return `${t}||${(item && item.date) || ''}`
}

/**
 * 把 href 解析成绝对地址，并且**只留 http/https**。
 *
 * 列表页里混着 `javascript:void(0)`、`#`、`mailto:` 是常事。这些要变成"没有链接"
 * 的条目（保留标题，链接空着），而不是原样塞进 `href` —— 塞进去点一下什么都不
 * 会发生，而"点了没反应"和"这条本来就没有链接"在用户那边长得一样。
 * @param {any} href
 * @param {any} baseUrl
 */
export function resolveLink(href, baseUrl) {
  const h = String(href == null ? '' : href).trim()
  if (!h) return ''
  // 只锚点的 `href="#"` / `href="#top"` 不是"另一篇通知"，是"这一页自己"。
  // 放它过去的话，列表里每一行都会得到**列表页自己的地址**（因为相对基准就是它），
  // 于是整页条目的链接全指向同一个地方 —— 而且它是个合法 http 地址，
  // 后面所有"这是不是网页地址"的检查都会放行，没有一处能发现这件事。
  if (h.startsWith('#')) return ''
  let abs
  try {
    abs = baseUrl ? new URL(h, baseUrl).href : new URL(h).href
  } catch (_) {
    return ''
  }
  return /^https?:/i.test(abs) ? abs : ''
}

/**
 * 规则能不能用。返回 `{ ok, error }` —— 界面与引擎用**同一份**判定，
 * 不各写一套（两套迟早对不上，而"界面放行、引擎不收"是最难查的一种）。
 * @param {any} rule
 */
export function validateRule(rule) {
  const r = rule || {}
  const raw = String(r.listUrl || '').trim()
  if (!raw) return { ok: false, error: '还没填列表页地址' }
  let u
  try {
    u = new URL(raw)
  } catch (_) {
    return { ok: false, error: '列表页地址不是一个完整的网址（要以 http:// 或 https:// 开头）' }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ok: false, error: '只支持 http/https 的地址' }
  }
  const sel = r.selectors || {}
  if (!String(sel.row || '').trim()) {
    return { ok: false, error: '还没填「条目行」选择器 —— 没有它就无从知道一条条目是页面上哪一块' }
  }
  return { ok: true, error: '' }
}

/**
 * @returns {{matched: number, kept: number, overflow: number, noTitle: number, noLink: number, noDate: number, miss: {title: number, link: number, date: number}, badSelectors: string[]}}
 */
function emptyStats() {
  return { matched: 0, kept: 0, overflow: 0, noTitle: 0, noLink: 0, noDate: 0, miss: { title: 0, link: 0, date: 0 }, badSelectors: [] }
}

/**
 * 在 row 里按选择器找一个元素。三种结果分得开：
 *   · 留空        → { el: null, specified: false } —— 调用方走默认，这是正常的
 *   · 填了没匹配到 → { el: null, specified: true, missed: true } —— 要计数并上报
 *   · 语法错      → 同上，另外把那个选择器记进 badSelectors
 * @param {any} row
 * @param {any} selector
 */
function pick(row, selector) {
  const s = String(selector == null ? '' : selector).trim()
  if (!s) return { el: null, specified: false, missed: false, bad: false }
  try {
    const el = row.querySelector(s)
    return { el, specified: true, missed: !el, bad: false }
  } catch (_) {
    return { el: null, specified: true, missed: true, bad: true }
  }
}

/** @param {any} el */
function isAnchor(el) {
  return !!el && String(el.tagName || '').toLowerCase() === 'a'
}

/**
 * 拿这条规则去解析这份 HTML。**只对已经抓回来的文本做事**。
 *
 * 返回 `{ ok, items, stats, error, kind }`：
 *   kind: 'rule'（规则没填全）/ 'selector'（条目行选择器语法错）/ 'empty'（一行都没匹配到）
 * @param {any} html
 * @param {any} rule
 * @param {any} baseUrl
 */
export function extractItems(html, rule, baseUrl) {
  const r = rule || {}
  const sel = r.selectors || {}
  const format = DATE_FORMATS.includes(r.dateFormat) ? r.dateFormat : 'auto'

  const v = validateRule(r)
  if (!v.ok) return { ok: false, kind: 'rule', error: v.error, items: [], stats: emptyStats() }
  if (!html || !String(html).trim()) {
    return { ok: false, kind: 'empty-page', error: '抓回来的是一张空页面', items: [], stats: emptyStats() }
  }

  let doc
  try {
    doc = new DOMParser().parseFromString(String(html), 'text/html')
  } catch (err) {
    return { ok: false, kind: 'parse', error: '页面解不开：' + (err && err.message), items: [], stats: emptyStats() }
  }

  let rows
  try {
    rows = Array.from(doc.querySelectorAll(String(sel.row)))
  } catch (err) {
    // ② 语法错当场说：吞掉它，用户只会看到"点测试抓取没反应"
    return {
      ok: false, kind: 'selector',
      error: `「条目行」选择器写错了：${(err && err.message) || '语法不对'}`,
      items: [], stats: emptyStats()
    }
  }
  if (!rows.length) {
    // ① 这是规则的失败，不是"这页没有条目"
    return {
      ok: false, kind: 'empty',
      error: '这个「条目行」选择器在这页上一条都没匹配到（多半是类名跟页面上对不上）',
      items: [], stats: emptyStats()
    }
  }

  const stats = emptyStats()
  stats.matched = rows.length
  const items = []
  const seen = new Set()

  for (const row of rows) {
    const t = pick(row, sel.title)
    const l = pick(row, sel.link)
    const d = pick(row, sel.date)

    if (t.missed) { stats.miss.title++; if (t.bad) stats.badSelectors.push(String(sel.title)) }
    if (l.missed) { stats.miss.link++; if (l.bad) stats.badSelectors.push(String(sel.link)) }
    if (d.missed) { stats.miss.date++; if (d.bad) stats.badSelectors.push(String(sel.date)) }

    // 每一栏留空时有一套说得出理由的默认值：
    //   标题 → 行里第一个 <a>（列表页一行就是一条，标题通常就是那个链接）
    //   链接 → 同上
    //   日期 → 整行的文字里找（多数页面日期和标题就在同一行）
    const anchor = pick(row, 'a[href]').el || (isAnchor(row) ? row : null)
    const titleEl = t.el || anchor || row
    const linkEl = l.el || anchor
    const dateEl = d.el || row

    const title = normalizeTitle(titleEl ? titleEl.textContent : '')
    const href = linkEl ? (linkEl.getAttribute('href') || '') : ''
    const url = resolveLink(href, baseUrl || r.listUrl)
    const date = parseDateText(dateEl ? dateEl.textContent : '', format)

    if (!title) stats.noTitle++
    if (!url) stats.noLink++
    if (!date) stats.noDate++

    // 标题和链接**都**没有的行不是一条条目（多半是列表的表头或空白分隔行）
    if (!title && !url) continue

    const item = { title: title || url, url, date, raw: normalizeTitle(row.textContent).slice(0, 200) }
    const key = itemKey(item)
    if (seen.has(key)) continue // 同一页里的重复行只留第一条
    seen.add(key)
    items.push(item)
  }

  // 「每页条数」：0 / 空 / 非数字 = 不限制。这里**不是**分页，是"这个列表页的
  // 前 N 行才算一次采集"（学校很多列表页前面挂着几条置顶/导航行）。裁掉多少要
  // 计入 overflow 并显示出来 —— 悄悄裁掉的话，用户会以为页面只有这几条。
  const pageSize = Number(sel.pageSize)
  let finalItems = items
  if (Number.isFinite(pageSize) && pageSize > 0 && items.length > pageSize) {
    stats.overflow = items.length - pageSize
    finalItems = items.slice(0, pageSize)
  }

  stats.kept = finalItems.length
  stats.badSelectors = [...new Set(stats.badSelectors)]
  return { ok: true, items: finalItems, stats, error: '', kind: '' }
}
