/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

// 演示模式脱敏（第 6 期）：报告页是**要打印、要发出去**的东西，
// 演示模式下必须和导出的档案走同一份打码（见 utils/demoMask.js）。
import { maskTextForDemo, maskStringsForDemo, DEMO_NOTE } from './demoMask'
import { applyExpressionPolicy } from '../utils/ai/expressionDensity'

/**
 * HTML 报告页（模块 2）—— P4 视觉升级
 *
 * 用途：AI 回答内容多（正文长、或带着条形/趋势卡片）时，在聊天框里继续铺开
 * 既占地方又看不全 —— 用户提出"输出内容过多时用 HTML 报告页，点击跳转浏览器
 * 渲染显示，不占聊天框、形式也更好看"。
 *
 * 这里把一条回答（正文 + 卡片 + 页面入口）渲染成一个**完整的、零外部依赖**的
 * HTML 文档：
 *   · 离线可用 —— 不引 CDN、不依赖 ECharts，图表用纯 CSS/SVG 画；
 *   · 自包含 —— 单个字符串，前端 window.open 一个 Blob URL 即渲染；
 *   · 与聊天框同一批数字 —— 卡片的值直接复制 answerShape 算好的 text，
 *     这里只摆不重算（与 AiChatPanel 的约定同源）。
 *
 * P4 视觉升级（对标 AI 产品级报告页，仍零依赖）：
 *   · 品牌化页头：权威结论徽标 + 标题 + 时间 + 离线计算角标
 *   · KPI 概览：每张卡片顶部自动汇总 合计 / 最高 / 项数（真实数据现算，不编造）
 *   · 横向条：双色线性渐变 + 圆角轨道 + 最高项徽标
 *   · 趋势：SVG 折线 + 渐变面积填充 + 数值圆点 + 底部刻度（同一批 points 数据）
 *   · 多卡片：≥2 张自动两列网格（窄屏回单列），卡片微阴影、语义色板
 *   · 整段文本卡片（模块导出的完整 CSV）：等宽 `<pre>` 原样全画，一个字不截 ——
 *     气泡里只能给 6 行预览，剩下的行数是**这一页**在承诺
 *   · 正文段落、参考入口按钮化、打印样式
 *
 * 批次三 · 3A（形态化）：同一个数字，摆法不同，看到的东西就不一样 ——
 * 排名要奖牌和榜单、对比要并排和差值、时间序列要折线加节点。所以上面这些零件
 * 现在按 `answer.shapeMode` 组四种版式（`matchShape`）。**数字一个都不新算**：
 * 摆法变了，每个数还是逐字来自卡片行里现成的 `text`（见 answerShape.js §卡片 约定 ①）。
 * 没有 shapeMode 的老报告走原来的逐卡渲染，逐字不变。
 *
 * 数据安全：正文里的学生姓名、班级名一律 HTML 转义后输出（本地数据也要转义，
 * 万一某条记录里出现 "<img onerror=…>" 这种内容，报告页不能被它变成注入点）。
 */

/** @type {Record<string, string>} */
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** @param {any} s */
export function escHtml (s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ESC_MAP[c])
}

/**
 * 一条回答值不值得开报告页：正文够长（≥6 行）或带了结构化卡片
 * @param {any} msg
 */
export function wantsReport (msg) {
  if (!msg || !msg.authority) return false
  const lines = String(msg.authority).split('\n').filter(l => l.trim())
  return lines.length >= 6 || (Array.isArray(msg.cards) && msg.cards.length > 0)
}

/**
 * 与 AiChatPanel 相同的柱子规则：从 0 起算、最小 3%、0 不给柱
 * @param {any[]} list
 */
function maxValue (list) {
  const nums = (list || []).map(x => x.value).filter(v => typeof v === 'number' && Number.isFinite(v) && v > 0)
  return nums.length ? Math.max(...nums) : 0
}
/**
 * @param {any[]} rows
 * @param {any} value
 */
function barWidth (rows, value) {
  const max = maxValue(rows)
  if (!max || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '0%'
  return Math.max(3, Math.min(100, Math.round(value / max * 100))) + '%'
}
/** @param {any} label */
function shortLabel (label) {
  const s = String(label || '')
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (m) return `${Number(m[2])}-${m[3]}`
  m = /^(\d{4})-(\d{2})$/.exec(s)
  if (m) return `${Number(m[2])}月`
  return s.length > 6 ? s.slice(-6) : s
}

/**
 * 卡片 KPI 概览：合计 / 最高 / 项数（只对数值型 rows/points 现算，不编造）
 * @param {any} c
 */
function kpiOf (c) {
  /** @type {any[]} */
  const rows = c.kind === 'bars' ? (c.rows || []) : (c.points || [])
  const nums = rows.map(x => x.value).filter(v => typeof v === 'number' && Number.isFinite(v) && v > 0)
  if (!rows.length) return null
  const total = nums.reduce((a, b) => a + b, 0)
  const max = nums.length ? Math.max(...nums) : 0
  return { count: rows.length, total, max }
}

/**
 * bars：横向渐变条 + 最高项徽标
 * @param {any} c
 * @param {any} i
 */
function renderBars (c, i) {
  /** @type {any[]} */
  const rows = c.rows || []
  const maxRow = maxValue(rows)
  const bars = rows.map(r => {
    const isMax = maxRow > 0 && r.value === maxRow
    return `
      <div class="bar-row">
        <span class="bar-name" title="${escHtml(r.label)}">${escHtml(r.label)}${isMax ? '<span class="bar-top">最高</span>' : ''}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${barWidth(rows, r.value)}"></span></span>
        <span class="bar-num">${escHtml(r.text)}</span>
      </div>`
  }).join('')
  return `
  <div class="card" style="--card-accent:var(--m05)">
    <div class="card-head">
      <h3 class="card-title">${escHtml(c.title || '')}</h3>
      ${kpiRow(c, i)}
    </div>
    <div class="bars">${bars}</div>
    ${c.delta ? `<div class="card-delta">${escHtml(c.delta)}</div>` : ''}
    ${c.note ? `<div class="card-note">${escHtml(c.note)}</div>` : ''}
  </div>`
}

/**
 * @param {any} c
 * @param {any} i
 */
function kpiRow (c, i) {
  const k = kpiOf(c)
  if (!k) return ''
  return `
  <div class="kpis">
    <span class="kpi"><b>${k.count}</b><em>项</em></span>
    <span class="kpi"><b>${k.total}</b><em>合计</em></span>
    <span class="kpi"><b>${k.max}</b><em>最高</em></span>
  </div>`
}

/** trend：SVG 折线 + 渐变面积 + 数值圆点 + 底部刻度（同一批 points 数据） */
/**
 * @param {any} c
 * @param {any} i
 * @param {any} [opts]
 */
function renderTrend (c, i, opts = {}) {
  /** @type {any[]} */
  const pts = c.points || []
  if (!pts.length) return ''
  const W = 560
  const H = 170
  const PAD = { t: 18, r: 14, b: 26, l: 14 }
  const nums = pts.map(p => p.value).filter(v => typeof v === 'number' && Number.isFinite(v))
  const max = nums.length ? Math.max(...nums) : 1
  const vMax = max > 0 ? max : 1
  const innerW = W - PAD.l - PAD.r
  const innerH = H - PAD.t - PAD.b
  const stepX = pts.length > 1 ? innerW / (pts.length - 1) : 0
  const yOf = (/** @type {any} */ v) => vMax ? PAD.t + innerH - (Math.max(0, Number(v) || 0) / vMax) * innerH : PAD.t + innerH / 2
  const coords = pts.map((p, j) => [PAD.l + stepX * j, yOf(p.value)])
  const linePts = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const areaPts = `${PAD.l},${PAD.t + innerH} ${linePts} ${(PAD.l + innerW).toFixed(1)},${PAD.t + innerH}`
  const dots = coords.map(([x, y], j) => `
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="#fff" stroke="var(--m05-deep)" stroke-width="1.8">
      <title>${escHtml(pts[j].label)} ${escHtml(pts[j].text)}</title>
    </circle>`).join('')
  const marks = opts.annotate ? peakValleyMarks(pts, coords) : ''
  return `
  <div class="card" style="--card-accent:var(--m05)">
    <div class="card-head">
      <h3 class="card-title">${escHtml(c.title || '')}</h3>
      ${kpiRow(c, i)}
    </div>
    <div class="trend-box">
      <svg class="trend-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escHtml(c.title || '趋势图')}">
        <defs>
          <linearGradient id="tg${i}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="var(--m05)" stop-opacity="0.55"/>
            <stop offset="1" stop-color="var(--m05)" stop-opacity="0.06"/>
          </linearGradient>
        </defs>
        <path d="M${areaPts}" fill="url(#tg${i})"/>
        <path d="M${linePts}" fill="none" stroke="var(--m05-deep)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
        ${marks}
      </svg>
      <div class="trend-labels">${pts.map(p => `<span>${escHtml(shortLabel(p.label))}</span>`).join('')}</div>
    </div>
    ${c.delta ? `<div class="card-delta">${escHtml(c.delta)}</div>` : ''}
    ${c.note ? `<div class="card-note">${escHtml(c.note)}</div>` : ''}
  </div>`
}

/**
 * 峰谷标注：在折线的最高点、最低点各写一个数值。
 *
 * 折线上的圆点只在**鼠标悬停**时吐数值（`<title>`），而报告页是要打印、要存档的
 * 一页纸 —— 纸上没有悬停。所以峰谷这两个位置直接把数字写在图上。
 *
 * 什么时候不写：点少于 3 个（两点之间没有"峰"可言）、或最高最低一样（那不是峰谷，
 * 是一条平线）。写在图上的字符串取 `p.text`，与正文里那一行逐字相同。
 */
/**
 * @param {any[]} pts
 * @param {any[]} coords
 */
function peakValleyMarks (pts, coords) {
  const nums = pts.map(p => (typeof p.value === 'number' && Number.isFinite(p.value) ? p.value : null))
  const valid = nums.filter(v => v !== null)
  if (pts.length < 3 || valid.length < 2) return ''
  const hi = Math.max(...valid)
  const lo = Math.min(...valid)
  if (hi === lo) return ''
  const at = (/** @type {any} */ v) => nums.indexOf(v)
  const mark = (/** @type {any} */ idx, /** @type {any} */ dy) => {
    if (idx < 0) return ''
    const [x, y] = coords[idx]
    // 贴着左右边缘的点，文字往中间收一点，免得被 viewBox 裁掉半截
    const anchor = x < 60 ? 'start' : x > 500 ? 'end' : 'middle'
    const dx = x < 60 ? 4 : x > 500 ? -4 : 0
    return `<text class="peak-valley" x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}">${escHtml(pts[idx].text)}</text>`
  }
  return mark(at(hi), -9) + mark(at(lo), 17)
}

/**
 * text：整段文本（模块导出的 CSV 走这条路）—— 原样放进 `<pre>`，一个字都不截。
 *
 * 报告页要能承载"正文里放不下的那份数据"：模块导出的回答只能在气泡里给
 * 6 行预览，剩下几百行的承诺就是"在报告页里"。这里必须**真的画出来** ——
 * 形状不认的卡片会被静默丢掉（见 renderCard 的兜底），而屏幕上什么都看不出来，
 * 那正是"内容见报告页"这句话变成假话的方式。
 */
/** @param {any} c */
function renderText (c) {
  const text = String(c.text || '')
  if (!text) return ''
  return `
  <div class="card">
    <div class="card-head">
      <h3 class="card-title">${escHtml(c.title || '')}</h3>
    </div>
    <pre class="csv">${escHtml(text)}</pre>
  </div>`
}

/* ═══════════════════════ 形态版式（批次三 · 3A）═══════════════════════
 *
 * 前面那些零件（横条、折线、表格）本身不带"这是什么问题"的信息。排名、对比、
 * 分布、时间序列用的是**同一批零件**，差别只在怎么摆：排名要奖牌和完整榜单，
 * 对比要两边并排加一句差值，趋势要折线加每个阶段的明数。
 *
 * ── 两条规矩 ────────────────────────────────────────────────────
 * ① **不新算任何数字**。版式变了，每个数还是逐字取自行里现成的 `text`；
 *    连表头里的"名次"也是从行的下标来的（序号，不是统计量）。
 * ② **形态由 `answer.shapeMode` 决定，不由卡片的形状猜**。一张 bars 卡片既可能
 *    是排名也可能是分组，按卡片猜就会把榜单画成分布 —— 而两种画法都"看着挺对"，
 *    屏幕上没有任何一处能让人察觉画错了。没带 shapeMode 的报告保持原来的逐卡渲染。
 */

/** 报告认的四种版式 */
export const REPORT_SHAPES = ['ranking', 'timeline', 'compare', 'distribution']

/**
 * 一条回答该按哪种版式出报告。
 *
 * @param {{shapeMode?: string|null}} answer 引擎给的视角（answer.shapeMode）
 * @returns {'ranking'|'timeline'|'compare'|'distribution'|null}
 *   null = 没抽到形态（概览类回答），逐张卡片照原来的样子画
 */
export function matchShape (answer = {}) {
  const mode = answer && answer.shapeMode
  if (mode === 'rank') return 'ranking'
  if (mode === 'trend') return 'timeline'
  if (mode === 'compare') return 'compare'
  if (mode === 'group') return 'distribution'
  // **人均刻意不映射**（返回值是 null，走逐卡渲染）。它的答案是一个标量
  // （"平均每人 0.3 门"），answerShape 明确说过这一形态不给卡片。
  // 把它套进"排名"版式的话，页面上会出现一张"记录里没有算得出这个指标的条目、
  // 所以排不出名次"的空态卡 —— 而数据好得很，是这一形态本来就没有图。
  // 那是在替系统编一个原因，比少画一块坏得多。
  return null
}

/**
 * 版式卡片的外壳：标题 + 右侧 KPI + 内容
 * @param {any} c
 * @param {any} i
 * @param {any} body
 */
function shapeCard (c, i, body) {
  if (!body) return ''
  return `
  <div class="card" style="--card-accent:var(--m05)">
    <div class="card-head">
      <h3 class="card-title">${escHtml((c && c.title) || '')}</h3>
      ${c ? kpiRow(c, i) : ''}
    </div>
    ${body}
  </div>`
}

/**
 * 指标卡：2–4 个大数字。
 *
 * 数字**逐字**取自行内现成的 `text`（"88.5 分""3 条"），这里既不重算也不重新
 * 格式化 —— 报告页上一个和正文对不上的数字，比画得难看坏得多。
 *
 * @param {Array<any>} rows 卡片行 `{label, text, value}`
 * @param {{min?:number, max?:number, medal?:boolean}} [opts]
 *   `medal` 给前三名戴上名次牌（排名版式用）；对比版式不用它
 */
function renderMetricCards (rows, opts = {}) {
  const min = opts.min ?? 2
  const max = opts.max ?? 4
  const list = (Array.isArray(rows) ? rows : [])
    .filter(r => r && typeof r.text === 'string' && r.text !== '')
    .slice(0, max)
  // 一格不成"概览"：只有一行时那是正文该说的话，画成一张大卡片是虚张声势
  if (list.length < min) return ''
  const cells = list.map((r, i) => `
    <div class="metric${opts.medal && i < 3 ? ` metric--m${i + 1}` : ''}">
      ${opts.medal && i < 3 ? `<span class="metric-medal">${i + 1}</span>` : ''}
      <span class="metric-label" title="${escHtml(r.label)}">${escHtml(r.label)}</span>
      <span class="metric-value">${escHtml(r.text)}</span>
    </div>`).join('')
  return `<div class="metrics">${cells}</div>`
}

/**
 * 通用表格。**超过 10 行自动折起来** —— 报告页要"看全"，但一打开就压一屏半的
 * 名单，会让人以为这一页只有名单。折起来的摘要上写明有多少行，点开就是全部。
 *
 * 单元格一律是**已经格式化好的字符串**，这里不做任何数值处理。
 *
 * @param {Array<Array<string>>} rows
 * @param {Array<string>} cols 表头
 * @param {{foldAfter?:number, cls?:string}} [opts]
 */
function renderTable (rows, cols, opts = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter(r => Array.isArray(r) && r.length)
  if (!list.length) return ''
  const foldAfter = opts.foldAfter ?? 10
  const thead = `<tr>${(cols || []).map(c => `<th>${escHtml(c)}</th>`).join('')}</tr>`
  const tbody = list
    .map(r => `<tr>${r.map(c => `<td>${escHtml(c)}</td>`).join('')}</tr>`)
    .join('')
  const table = `<table class="tbl${opts.cls ? ' ' + opts.cls : ''}"><thead>${thead}</thead><tbody>${tbody}</tbody></table>`
  if (list.length <= foldAfter) return table
  return `<details class="fold"><summary>展开其余 ${list.length} 行</summary>${table}</details>`
}

/**
 * 排名版式：前三名戴奖牌 + 其余进表。
 *
 * 「姓名可点」这一条**没有做**，是有意的：报告是落到磁盘、用系统浏览器打开的
 * 静态页面（见 AiChatPanel.openReport），页面里点一个名字回不到工作台的抽屉。
 * 做成 `<a>` 就是一个点了没反应的按钮 —— 那正是这个项目里最不该有的东西
 * （宁可没有这个按钮）。名字做了加粗放大，在同一页里能一眼扫到；要跳转得回工作台。
 */
/** @param {any[]} rows */
function renderRankingBody (rows) {
  if (!rows.length) return ''
  const top = rows.slice(0, 3)
  const rest = rows.slice(3)
  const medals = renderMetricCards(top, { min: 1, max: 3, medal: true })
  const table = renderTable(
    rest.map((r, i) => [String(i + 4), r.label, r.text]),
    ['名次', '对象', '数值'],
    { cls: 'tbl--rank' }
  )
  return medals + table
}

/**
 * 对比版式：两侧并排 + 差值高亮。
 *
 * 箭头由两侧的 `value` 现判方向。**方向不是新数字**（读者扫一眼两个数也知道谁大），
 * 但少了它，"谁高谁低"得把整句话读完才知道。
 *
 * 两侧只有两行时**不再画一遍表格**（`compare+table` 那条）：同一批数字上下摆两遍，
 * 报告页会显得像忘了删草稿。多侧对比（将来的事）才走表格。
 */
/** @param {any} card */
function renderCompareBody (card) {
  /** @type {any[]} */
  const rows = (card && card.rows) || []
  if (rows.length < 2) return renderMetricCards(rows, { min: 1, max: 2 })
  const [a, b] = rows
  const num = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const av = num(a.value)
  const bv = num(b.value)
  const dir = av === null || bv === null ? null : av > bv ? 'up' : av < bv ? 'down' : 'flat'
  const arrow = dir === 'up' ? '↑' : dir === 'down' ? '↓' : dir === 'flat' ? '=' : ''
  const side = (/** @type {any} */ r, /** @type {any} */ best) => `
    <div class="cmp-side${best ? ' is-top' : ''}">
      <span class="cmp-label" title="${escHtml(r.label)}">${escHtml(r.label)}</span>
      <span class="cmp-value">${escHtml(r.text)}</span>
    </div>`
  const sides = dir === 'down'
    ? side(b, true) + `<div class="cmp-mid">${arrow}</div>` + side(a, false)
    : side(a, dir === 'up') + (arrow ? `<div class="cmp-mid">${arrow}</div>` : '') + side(b, false)
  const extra = rows.length > 2
    ? renderTable(rows.map(r => [r.label, r.text]), ['对象', '数值'])
    : ''
  return `
    <div class="cmp">${sides}</div>
    ${card.delta ? `<div class="cmp-delta">${escHtml(card.delta)}</div>` : ''}
    ${extra}`
}

/**
 * 分布版式：比例条（沿用横条，宽度就是占比）+ 分类明细。
 *
 * 分类少时摆成一排大数字（一眼看全），多了就退回表格 —— 十几张大卡片排下来
 * 反而看不出分布，那正是比例条要解决的问题。
 */
/** @param {any[]} rows */
function renderCategoryCards (rows) {
  if (!rows.length) return ''
  if (rows.length <= 6) return renderMetricCards(rows, { min: 1, max: 6 })
  return renderTable(rows.map(r => [r.label, r.text]), ['分类', '数值'])
}

/**
 * 时间线：把趋势卡片里那排点再画成一条阶段轴。
 *
 * 折线看的是**形状**（哪几个月是 0、哪一次冲高），而每个阶段的**具体数值**
 * 在折线上只能靠悬停才看得到 —— 报告是要打印的，纸上没有悬停。所以同一批点
 * 再摆一遍，把 `text` 明明白白写在轴上。两处用的是同一批 points，不会各说各话。
 */
/** @param {any} points */
function renderTimelineBody (points) {
  const list = (Array.isArray(points) ? points : []).filter(p => p && typeof p.text === 'string')
  if (!list.length) return ''
  const nodes = list.map(p => `
    <li class="tl-node">
      <span class="tl-dot"></span>
      <span class="tl-label">${escHtml(p.label)}</span>
      <span class="tl-text">${escHtml(p.text)}</span>
    </li>`).join('')
  return `<ol class="timeline">${nodes}</ol>`
}

/**
 * 空态卡：**只在抽到了形态、那边却什么都没有**时出现。
 *
 * 纯文字的长回答（问制度、问口径）从没承诺过有图，给它扣一张"没有数据"是噪音；
 * 而用户明确问了"谁挂科最多"却排不出榜时，页面上必须说清楚为什么 —— 否则
 * 报告页看起来就是"少了一块"。建议的下一步要具体到"换成哪个问法"，
 * 不写"暂无数据"这种等于没说的话。
 */
const EMPTY_HINT = {
  ranking: '记录里没有算得出这个指标的条目，所以排不出名次。回工作台换成「按班级分组」可以看整体分布；如果本来就该有数据，到对应的栏目页确认一下录没录进去。',
  timeline: '这段时间内没有记录，画不出趋势。如果确实录过数据，检查一下记录里有没有填日期 —— 没有日期的记录切不出时间轴。',
  compare: '两边都没有可用的数据，比不出结果。换两个班、或换一个指标再问一次。',
  distribution: '没有可以分组的记录。回工作台先看看这个栏目页里有没有数据。'
}

/** @param {any} shape */
function renderEmpty (shape) {
  return `
  <div class="card card--empty">
    <div class="card-head">
      <h3 class="card-title">这一页没有可以画出来的数据</h3>
    </div>
    <p class="empty-tip">${escHtml(/** @type {any} */ (EMPTY_HINT)[shape] || '这条问题没有可用的数据。回工作台换一个问法再试一次。')}</p>
  </div>`
}

/**
 * 把一批结构化卡片按版式摆出来。
 *
 * 版式**整份顶掉**同类的卡片（bars/trend），但**文本卡片照旧逐张画** ——
 * 模块导出的完整 CSV 与"这次问题是什么形态"无关，被版式顺手吞掉的话，
 * 正文里那句"完整内容见报告页"就又变成假话了。
 */
/**
 * @param {any} shape
 * @param {any[]} cards
 */
function renderShapeBlock (shape, cards) {
  const out = []
  const used = new Set()
  const take = (/** @type {any} */ kind) => {
    const c = cards.find(x => x.kind === kind && !used.has(x))
    if (c) used.add(c)
    return c
  }
  let i = 0
  if (shape === 'ranking') {
    const c = take('bars')
    if (c) out.push(shapeCard(c, i, renderRankingBody(c.rows || [])))
  } else if (shape === 'compare') {
    const c = take('bars')
    if (c) out.push(shapeCard(c, i, renderCompareBody(c)))
  } else if (shape === 'distribution') {
    const c = take('bars')
    if (c) {
      const rows = c.rows || []
      out.push(renderBars(c, i))
      out.push(shapeCard({ title: '分类明细' }, i, renderCategoryCards(rows)))
    }
  } else if (shape === 'timeline') {
    const c = take('trend')
    if (c) {
      out.push(renderTrend(c, i, { annotate: true }))
      out.push(shapeCard({ title: '各阶段明细' }, i, renderTimelineBody(c.points || [])))
    }
  }
  // 版式没用上的卡片逐张照画，绝不静默丢块
  for (const c of cards) {
    if (used.has(c)) continue
    i += 1
    out.push(renderCard(c, i))
  }
  return out.filter(Boolean).join('\n')
}

/**
 * 一批卡片 → HTML。
 *
 * 有形态时先按形态摆，没形态时逐张画 —— 后者是这一批之前的行为，逐字不变。
 * `shapeMode` 存在但一张结构化卡片都没有时给空态卡（见 renderEmpty 那段说明）。
 */
/**
 * @param {any} cards
 * @param {any} shape
 */
function renderCards (cards, shape) {
  const list = (Array.isArray(cards) ? cards : []).filter(Boolean)
  if (!shape) return list.map((c, i) => renderCard(c, i)).join('\n')
  const shapeable = list.filter(c => c.kind === 'bars' || c.kind === 'trend')
  const others = list.filter(c => !shapeable.includes(c))
  const blocks = []
  if (shapeable.length) {
    const b = renderShapeBlock(shape, shapeable)
    if (b) blocks.push(b)
  }
  for (let i = 0; i < others.length; i++) blocks.push(renderCard(others[i], shapeable.length + i))
  if (!blocks.filter(Boolean).length) blocks.push(renderEmpty(shape))
  return blocks.filter(Boolean).join('\n')
}

/**
 * 一张卡片 → HTML。bars 用横向渐变条，trend 用 SVG 折线面积图，text 用 `<pre>`。
 *
 * **认不出的形状返回空串是有意为之**（不是"尽力画一点"）：卡片形状不对时
 * 硬画会画出柱子高度来自 undefined 的空图，比不画更坏。代价是生成方与这里
 * 一旦对不上，报告页会**悄悄**少一块 —— 所以每加一种卡片，两边都要有测试钉住
 * （见 tests/htmlReport.test.js 与 tests/moduleExport.test.js）。
 *
 * 原来这里末行是 `return renderTrend(...)`：任何认不出的形状都被当成趋势卡片，
 * 量不出 points 就返回空串 —— **静默少一块**。现在改成明说一句，因为
 * "报告页少了一块而页面上看不出来"正是这个文件头一直在防的那件事。
 */
/**
 * @param {any} c
 * @param {any} i
 */
function renderCard (c, i) {
  if (!c) return ''
  if (c.kind === 'bars') return renderBars(c, i)
  if (c.kind === 'text') return renderText(c)
  if (c.kind === 'trend') return renderTrend(c, i)
  return `
  <div class="card card--empty">
    <div class="card-head"><h3 class="card-title">${escHtml(c.title || '有一块内容')}</h3></div>
    <p class="empty-tip">这块内容的形状（${escHtml(c.kind || '未知')}）这一版报告页还不认识，没能画出来。数字仍以正文为准。</p>
  </div>`
}

/**
 * 把一条回答渲染成完整 HTML 文档。
 *
 * @param {Object} o
 * @param {string} [o.title] 页面/浏览器标签标题；缺省取正文第一行
 * @param {string} [o.authority] 权威结论正文（多行，以换行分段）
 * @param {Array<any>}  [o.cards]   answerShape 产出的卡片
 * @param {Array<any>}  [o.refs]   页面入口 [{label, route}]
 * @param {string} [o.time]   消息时间（显示在页头）
 * @param {string} [o.question] 用户原问（显示在页头，便于报告归档）
 * @param {string} [o.shapeMode] 引擎抽到的视角（answer.shapeMode）—— 决定按哪种版式摆
 * @param {string[]} [o.demoNames] 演示模式（第 6 期）：名册里的姓名。给了就把正文、标题、
 *   原问与卡片里所有字符串过一遍打码，并在页尾补一句演示说明（见 utils/demoMask.js）
 * @returns {string} 完整 HTML 文档
 */
export function buildHtmlReport (o = {}) {
  /**
   * 演示模式（第 6 期）：调用方把名册里的姓名传进来，这里把正文、标题、原问、
   * 以及**卡片里所有的字符串**过一遍姓名打码。
   *
   * 为什么报告页要单独收一份名单：按字段名打码解决不了「姓名被拼进一句话里」
   * ——「张伟挂科 2 门」这句话里没有叫 name 的字段。
   */
  const demoNames = Array.isArray(o.demoNames) ? o.demoNames : []
  const maskText = (/** @type {any} */ s) => (demoNames.length ? maskTextForDemo(s, demoNames) : String(s == null ? '' : s))
  const maskedCards = demoNames.length ? maskStringsForDemo(o.cards, demoNames) : o.cards
  const authority = maskText(applyExpressionPolicy(o.authority || '', { density: 'off' }))
  const question = maskText(o.question || '')
  /** 打了码就在页面上说明 —— 报告是要发出去的，收件人得知道这不是原件 */
  const demoNote = demoNames.length ? `<p class="demo-note">${escHtml(DEMO_NOTE)}</p>` : ''
  const title = maskText(String(o.title || authority.split('\n').find(l => l.trim()) || 'AI 查询报告')).slice(0, 60)
  const lines = authority.split('\n')
    .map(l => l.trim())
    .filter(l => l.length)
    .map(l => `<p>${escHtml(l)}</p>`)
    .join('\n')
  const shape = matchShape({ shapeMode: o.shapeMode })
  const cards = renderCards(maskedCards, shape)
  const refs = Array.isArray(o.refs) && o.refs.length
    ? `<div class="refs">${o.refs.map(r => `<a href="${escHtml(r.route)}" class="ref">${escHtml(r.label)}</a>`).join('')}</div>`
    : ''

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<style>
  :root {
    --m05: #9bbbf4;
    --m05-deep: #4f74c8;
    --ink: #1a1b1c;
    --ink-2: #6b7280;
    --ink-3: #8a8f98;
    --paper: #f6f7fb;
    --card: #ffffff;
    --line: #e4e7f0;
    --green: #52c41a;
    --amber: #faad14;
    --red: #ea6668;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--paper); }
  body { font-family: 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', Arial, sans-serif; color: var(--ink); }
  main { max-width: 960px; margin: 0 auto; padding: 32px 22px 56px; }

  /* 页头 */
  header.report-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-bottom: 14px; }
  .report-badge {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 5px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 600; color: #2f54eb;
    background: linear-gradient(135deg, rgba(79,116,200,0.12), rgba(155,187,244,0.22));
    border: 1px solid rgba(79,116,200,0.28);
  }
  .report-badge::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--green); box-shadow: 0 0 0 3px rgba(82,196,26,0.18); }
  .offline-tag { margin-left: auto; font-size: 12px; color: var(--ink-2); background: #fff; border: 1px solid var(--line); padding: 4px 10px; border-radius: 999px; }
  .report-question { font-size: 19px; font-weight: 700; color: var(--ink); margin: 6px 0 4px; line-height: 1.45; }
  .report-time { font-size: 12.5px; color: var(--ink-2); }

  /* 正文 */
  section.body {
    background: var(--card); border: 1px solid var(--line); border-radius: 16px;
    padding: 20px 22px; margin-top: 16px;
    box-shadow: 0 1px 3px rgba(16,24,40,0.05);
  }
  section.body p { margin: 0 0 9px; font-size: 14.5px; line-height: 1.75; white-space: pre-wrap; word-break: break-word; }
  section.body p:last-child { margin-bottom: 0; }

  /* 卡片网格 */
  .cards { margin-top: 16px; display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; }
  .card {
    background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 16px 18px;
    box-shadow: 0 1px 3px rgba(16,24,40,0.05);
    display: flex; flex-direction: column; gap: 10px;
  }
  .card-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 6px 12px; }
  .card-title { margin: 0; font-size: 14.5px; font-weight: 650; color: var(--ink); line-height: 1.5; }
  .kpis { display: flex; gap: 6px; }
  .kpi {
    display: inline-flex; align-items: baseline; gap: 3px;
    background: linear-gradient(135deg, rgba(155,187,244,0.16), rgba(79,116,200,0.10));
    border: 1px solid rgba(79,116,200,0.22); border-radius: 999px;
    padding: 2px 9px; font-size: 11px; color: var(--ink-2);
  }
  .kpi b { font-size: 14px; font-weight: 700; color: #2f54eb; font-variant-numeric: tabular-nums; }
  .kpi em { font-style: normal; }

  /* 横向条 */
  .bars { display: flex; flex-direction: column; gap: 9px; }
  .bar-row { display: flex; align-items: center; gap: 10px; }
  .bar-name { flex: 0 0 150px; font-size: 13px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: flex; align-items: center; gap: 5px; }
  .bar-top {
    flex: none; font-size: 10px; font-weight: 600; color: #fff;
    background: linear-gradient(135deg, var(--m05-deep), #6b8fdd); border-radius: 4px; padding: 1px 5px;
  }
  .bar-track { flex: 1 1 auto; height: 14px; background: rgba(16,24,40,0.06); border-radius: 7px; overflow: hidden; }
  .bar-fill {
    display: block; height: 100%; border-radius: 7px;
    background: linear-gradient(90deg, var(--m05), var(--m05-deep));
  }
  .bar-num { flex: 0 0 auto; font-size: 12.5px; color: var(--ink-2); font-variant-numeric: tabular-nums; white-space: nowrap; }

  /* 趋势折线 */
  .trend-box { width: 100%; }
  .trend-svg { width: 100%; height: auto; display: block; }
  .trend-labels { display: flex; justify-content: space-between; padding: 0 2px; margin-top: 2px; }
  .trend-labels span { font-size: 11px; color: var(--ink-2); white-space: nowrap; }

  .card-delta { margin-top: 2px; padding-top: 9px; border-top: 1px dashed var(--line); font-size: 13px; color: var(--ink); word-break: break-word; }
  .card-note { font-size: 12px; color: var(--ink-3); }

  /* ── 形态版式（批次三 · 3A）────────────────────────────────────
     三块零件：指标大数字、通用表格、对比/时间线。都只用设计令牌里的
     圆角、微阴影与双色渐变，不引外部字体或图标。 */

  /* 指标卡：2–4 个大数字 */
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; }
  .metric {
    position: relative; display: flex; flex-direction: column; gap: 4px;
    padding: 12px 14px; border-radius: 12px;
    background: linear-gradient(135deg, rgba(155,187,244,0.14), rgba(79,116,200,0.07));
    border: 1px solid rgba(79,116,200,0.18);
  }
  .metric-label { font-size: 12px; color: var(--ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .metric-value { font-size: 22px; font-weight: 700; color: #2f54eb; font-variant-numeric: tabular-nums; line-height: 1.2; }
  .metric-medal {
    position: absolute; top: 10px; right: 12px;
    width: 20px; height: 20px; border-radius: 50%;
    display: inline-flex; align-items: center; justify-content: center;
    font-size: 11.5px; font-weight: 700; color: #fff;
    background: #b9c2d4;
  }
  /* 金银铜只用深浅区分，不复用语义色（绿/黄/红在这套配色里另有含义：
     它们表示"好/注意/危险"，拿来当名次会读成"第一名有问题"）。 */
  .metric--m1 .metric-medal { background: linear-gradient(135deg, #d8a838, #b8860b); }
  .metric--m2 .metric-medal { background: linear-gradient(135deg, #a8b0bd, #7f8794); }
  .metric--m3 .metric-medal { background: linear-gradient(135deg, #c68b5e, #96603a); }
  .metric--m1 { border-color: rgba(216,168,56,0.35); }

  /* 通用表格 */
  .tbl { width: 100%; border-collapse: collapse; font-size: 13px; }
  .tbl th, .tbl td { padding: 7px 10px; text-align: left; border-bottom: 1px solid var(--line); }
  .tbl th { font-size: 12px; font-weight: 600; color: var(--ink-2); background: #fafbff; }
  .tbl tbody tr:last-child td { border-bottom: none; }
  /* 最后一列是数值，一律右对齐并等宽 —— 竖着扫一列数字时对齐比什么都重要 */
  .tbl td:last-child, .tbl th:last-child { text-align: right; font-variant-numeric: tabular-nums; }
  /* 名次表的第一列是序号，窄一点、淡一点，别和名字抢注意力 */
  .tbl--rank td:first-child, .tbl--rank th:first-child { width: 56px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
  .fold { border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
  .fold > summary {
    cursor: pointer; padding: 8px 12px; font-size: 12.5px; color: #2f54eb;
    background: #fafbff; list-style: none;
  }
  .fold > summary::-webkit-details-marker { display: none; }
  .fold > summary::before { content: '▸ '; }
  .fold[open] > summary::before { content: '▾ '; }

  /* 对比：两侧并排 + 差值高亮 */
  .cmp { display: flex; align-items: stretch; gap: 10px; }
  .cmp-side {
    flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 4px;
    padding: 12px 14px; border-radius: 12px;
    background: linear-gradient(135deg, rgba(155,187,244,0.14), rgba(79,116,200,0.07));
    border: 1px solid rgba(79,116,200,0.18);
  }
  .cmp-side.is-top { border-color: rgba(79,116,200,0.42); box-shadow: 0 0 0 3px rgba(79,116,200,0.10); }
  .cmp-label { font-size: 12px; color: var(--ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cmp-value { font-size: 22px; font-weight: 700; color: #2f54eb; font-variant-numeric: tabular-nums; line-height: 1.2; }
  .cmp-mid { display: flex; align-items: center; font-size: 20px; color: var(--ink-3); }
  .cmp-delta {
    margin-top: 2px; padding: 9px 12px; border-radius: 10px; font-size: 13.5px; font-weight: 600; color: #2f54eb;
    background: linear-gradient(135deg, rgba(79,116,200,0.12), rgba(155,187,244,0.20));
    border: 1px solid rgba(79,116,200,0.24);
    word-break: break-word;
  }

  /* 时间线：阶段轴 + 节点 */
  .timeline { list-style: none; margin: 0; padding: 0 0 0 4px; }
  .tl-node { position: relative; display: flex; align-items: baseline; gap: 10px; padding: 6px 0 6px 18px; }
  .tl-node::before {
    content: ''; position: absolute; left: 4px; top: 0; bottom: 0; width: 2px;
    background: linear-gradient(180deg, rgba(79,116,200,0.35), rgba(155,187,244,0.16));
  }
  .tl-node:first-child::before { top: 12px; }
  .tl-node:last-child::before { bottom: auto; height: 12px; }
  .tl-dot {
    position: absolute; left: 0; top: 11px; width: 10px; height: 10px; border-radius: 50%;
    background: #fff; border: 2px solid var(--m05-deep);
  }
  .tl-label { flex: 0 0 96px; font-size: 12.5px; color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .tl-text { font-size: 13.5px; color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }

  /* 折线的峰谷标注 */
  .peak-valley { font-size: 11px; font-weight: 600; fill: var(--m05-deep); }

  /* 空态 / 认不出的形状 */
  .card--empty { border-style: dashed; background: #fcfdff; }
  .empty-tip { margin: 0; font-size: 13.5px; line-height: 1.8; color: var(--ink-2); }

  /* 整段文本（模块导出的完整 CSV）。**一个字都不截**：这一块就是"完整内容见
     报告页"那句话的兑现处。等宽 + pre 保住列对齐，横向溢出交给滚动条，
     纵向给一个高度上限免得几十万行把页面撑成一条。打印时放开这两个限制。 */
  .csv {
    margin: 0; max-height: 62vh; overflow: auto;
    background: #fbfcfe; border: 1px solid var(--line); border-radius: 10px;
    padding: 12px 14px; font-size: 12px; line-height: 1.65;
    font-family: ui-monospace, Consolas, 'Courier New', monospace;
    color: var(--ink); white-space: pre; tab-size: 4;
  }

  /* 参考入口 */
  .refs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
  .demo-note { margin-top: 14px; font-size: 13px; color: #b45309; }
  .ref {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 7px 16px; border-radius: 999px; font-size: 13px; font-weight: 550; text-decoration: none;
    background: linear-gradient(135deg, rgba(79,116,200,0.10), rgba(155,187,244,0.16)); color: #2f54eb;
    border: 1px solid rgba(79,116,200,0.25);
    transition: all .15s ease;
  }
  .ref::before { content: '↗'; font-size: 12px; }
  .ref:hover { background: linear-gradient(135deg, rgba(79,116,200,0.18), rgba(155,187,244,0.26)); transform: translateY(-1px); }

  footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 12px; color: var(--ink-3); line-height: 1.7; }

  @media (max-width: 600px) {
    main { padding: 18px 12px 36px; }
    .cards { grid-template-columns: 1fr; }
    .bar-name { flex-basis: 92px; font-size: 12px; }
    section.body { padding: 14px 15px; }
    .offline-tag { margin-left: 0; }
    /* 手机上两个面板并排会各剩 140px，数字开始换行、标签全被截成省略号 ——
       竖排之后每个面板占满宽度，差值那一句仍然紧跟在下边 */
    .cmp { flex-direction: column; }
    .cmp-mid { justify-content: center; }
    .tl-label { flex-basis: 72px; }
  }
  @media print {
    body { background: #fff; }
    .card, section.body { border-color: #d8dbe4; box-shadow: none; }
    .csv { max-height: none; overflow: visible; }
    /* 纸上点不开 <details>：折叠的榜单直接摊开，否则打印出来只剩一句"展开其余 N 行"。
       光藏起 summary 不够 —— 没展开的 <details> 里那张表本来就没被渲染，
       得把 UA 样式那句 display:none 顶掉，并且显式写回 display:table
       （写成 block 会让表格塌成一行行文字，列就散了）。 */
    .fold > summary { display: none; }
    .fold { border: none; }
    details.fold:not([open]) > table { display: table; }
  }
</style>
</head>
<body>
<main>
  <header class="report-head">
    <span class="report-badge">权威结论 · 本机数据算出</span>
    <span class="offline-tag">离线计算 · 不上传</span>
    ${o.time ? `<span class="report-time">${escHtml(o.time)}</span>` : ''}
  </header>
  ${question ? `<h1 class="report-question">${escHtml(question)}</h1>` : ''}
  <section class="body">
    ${lines}
  </section>
  ${cards ? `<div class="cards">${cards}</div>` : ''}
  ${refs}
  ${demoNote}
  <footer>本报告由本机数据实时算出，不联网、不上传。数字与聊天中的结论一致，可在任意浏览器打印或存档。</footer>
</main>
</body>
</html>`
}
