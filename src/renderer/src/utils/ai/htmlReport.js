/**
 * HTML 报告页（模块 2）
 *
 * 用途：AI 回答内容多（正文长、或带着条形/趋势卡片）时，在聊天框里继续铺开
 * 既占地方又看不全 —— 用户提出"输出内容过多时用 HTML 报告页，点击跳转浏览器
 * 渲染显示，不占聊天框、形式也更好看"。
 *
 * 这里把一条回答（正文 + 卡片 + 页面入口）渲染成一个**完整的、零外部依赖**的
 * HTML 文档：
 *   · 离线可用 —— 不引 CDN、不依赖 ECharts，图表用纯 CSS 条/柱画；
 *   · 自包含 —— 单个字符串，前端 window.open 一个 Blob URL 即渲染；
 *   · 与聊天框同一批数字 —— 卡片的值直接复制 answerShape 算好的 text，
 *     这里只摆不重算（与 AiChatPanel 的约定同源）。
 *
 * 数据安全：正文里的学生姓名、班级名一律 HTML 转义后输出（本地数据也要转义，
 * 万一某条记录里出现 "<img onerror=…>" 这种内容，报告页不能被它变成注入点）。
 */

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function escHtml (s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ESC_MAP[c])
}

/** 一条回答值不值得开报告页：正文够长（≥6 行）或带了结构化卡片 */
export function wantsReport (msg) {
  if (!msg || !msg.authority) return false
  const lines = String(msg.authority).split('\n').filter(l => l.trim())
  return lines.length >= 6 || (Array.isArray(msg.cards) && msg.cards.length > 0)
}

/** 与 AiChatPanel 相同的柱子规则：从 0 起算、最小 3%、0 不给柱 */
function maxValue (list) {
  const nums = (list || []).map(x => x.value).filter(v => typeof v === 'number' && Number.isFinite(v) && v > 0)
  return nums.length ? Math.max(...nums) : 0
}
function barWidth (rows, value) {
  const max = maxValue(rows)
  if (!max || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '0%'
  return Math.max(3, Math.min(100, Math.round(value / max * 100))) + '%'
}
function colHeight (points, value) {
  const max = maxValue(points)
  if (!max || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '0%'
  return Math.max(4, Math.min(100, Math.round(value / max * 100))) + '%'
}
function shortLabel (label) {
  const s = String(label || '')
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (m) return `${Number(m[2])}-${m[3]}`
  m = /^(\d{4})-(\d{2})$/.exec(s)
  if (m) return `${Number(m[2])}月`
  return s.length > 6 ? s.slice(-6) : s
}

/** 一张卡片 → HTML。bars 用横向条，其余（trend 等）用竖向柱 */
function renderCard (c, i) {
  const rows = c.kind === 'bars' ? (c.rows || []) : (c.points || [])
  const body = c.kind === 'bars'
    ? rows.map(r => `
      <div class="bar-row">
        <span class="bar-name" title="${escHtml(r.label)}">${escHtml(r.label)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${barWidth(rows, r.value)}"></span></span>
        <span class="bar-num">${escHtml(r.text)}</span>
      </div>`).join('')
    : `<div class="col-row">${rows.map(p => `
      <div class="col-cell">
        <span class="col-bar" style="height:${colHeight(rows, p.value)}" title="${escHtml(p.label)} ${escHtml(p.text)}"></span>
        <span class="col-label">${escHtml(shortLabel(p.label))}</span>
      </div>`).join('')}</div>`
  return `
  <section class="card">
    <h3 class="card-title">${escHtml(c.title || '')}</h3>
    ${body}
    ${c.delta ? `<div class="card-delta">${escHtml(c.delta)}</div>` : ''}
    ${c.note ? `<div class="card-note">${escHtml(c.note)}</div>` : ''}
  </section>`
}

/**
 * 把一条回答渲染成完整 HTML 文档。
 *
 * @param {Object} o
 * @param {string} [o.title] 页面/浏览器标签标题；缺省取正文第一行
 * @param {string} [o.authority] 权威结论正文（多行，以换行分段）
 * @param {Array}  [o.cards]   answerShape 产出的卡片
 * @param {Array}  [o.refs]   页面入口 [{label, route}]
 * @param {string} [o.time]   消息时间（显示在页头）
 * @param {string} [o.question] 用户原问（显示在页头，便于报告归档）
 * @returns {string} 完整 HTML 文档
 */
export function buildHtmlReport (o = {}) {
  const authority = String(o.authority || '')
  const title = String(o.title || authority.split('\n').find(l => l.trim()) || 'AI 查询报告').slice(0, 60)
  const lines = authority.split('\n')
    .map(l => l.trim())
    .filter(l => l.length)
    .map(l => `<p>${escHtml(l)}</p>`)
    .join('\n')
  const cards = Array.isArray(o.cards)
    ? o.cards.map((c, i) => renderCard(c, i)).join('\n')
    : ''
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
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #f4f3ee; }
  body { font-family: 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', Arial, sans-serif; color: #1a1b1c; }
  main { max-width: 880px; margin: 0 auto; padding: 28px 20px 48px; }
  header.report-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 16px; margin-bottom: 8px; }
  .report-badge {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 3px 10px; border-radius: 999px; font-size: 12px; color: #2f54eb;
    background: rgba(47, 84, 235, 0.10); border: 1px solid rgba(47, 84, 235, 0.25);
  }
  .report-question { width: 100%; font-size: 15px; font-weight: 600; color: #1a1b1c; margin: 8px 0 2px; }
  .report-time { font-size: 12px; color: #6b7280; }
  section.body { background: #fff; border: 1px solid #e4e3dd; border-radius: 14px; padding: 18px 20px; margin-top: 16px; }
  section.body p { margin: 0 0 8px; font-size: 14px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; }
  section.body p:last-child { margin-bottom: 0; }
  .cards { margin-top: 16px; }
  .card { background: #fff; border: 1px solid #e4e3dd; border-radius: 14px; padding: 16px 20px; margin-bottom: 14px; }
  .card-title { margin: 0 0 12px; font-size: 14px; font-weight: 600; color: #1a1b1c; }
  .bar-row { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
  .bar-name { flex: 0 0 180px; font-size: 13px; color: #1a1b1c; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar-track { flex: 1 1 auto; height: 14px; background: rgba(0, 0, 0, 0.05); border-radius: 7px; overflow: hidden; }
  .bar-fill { display: block; height: 100%; border-radius: 7px; background: #9bbbf4; }
  .bar-num { flex: 0 0 auto; font-size: 12px; color: #6b7280; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .col-row { display: flex; align-items: flex-end; gap: 6px; height: 130px; padding-bottom: 26px; border-bottom: 1px solid #e4e3dd; }
  .col-cell { flex: 1 1 0; min-width: 0; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 3px; position: relative; }
  .col-bar { width: 100%; max-width: 30px; border-radius: 4px 4px 0 0; background: #9bbbf4; }
  .col-label { position: absolute; bottom: -24px; font-size: 11px; color: #6b7280; white-space: nowrap; }
  .card-delta { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #e4e3dd; font-size: 13px; color: #1a1b1c; word-break: break-word; }
  .card-note { margin-top: 6px; font-size: 12px; color: #8a8f98; }
  .refs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
  .ref {
    display: inline-block; padding: 6px 14px; border-radius: 999px; font-size: 13px; text-decoration: none;
    background: rgba(47, 84, 235, 0.08); color: #2f54eb; border: 1px solid rgba(47, 84, 235, 0.22);
  }
  .ref:hover { background: rgba(47, 84, 235, 0.16); }
  footer { margin-top: 24px; font-size: 12px; color: #8a8f98; }
  @media (max-width: 600px) {
    main { padding: 16px 12px 32px; }
    .bar-name { flex-basis: 96px; font-size: 12px; }
    section.body { padding: 14px 14px; }
  }
  @media print { body { background: #fff; } .card, section.body { border-color: #ddd; } }
</style>
</head>
<body>
<main>
  <header class="report-head">
    <span class="report-badge">权威结论 · 本机数据算出</span>
    ${o.question ? `<span class="report-time">问：${escHtml(o.question)}</span>` : ''}
    ${o.time ? `<span class="report-time">${escHtml(o.time)}</span>` : ''}
  </header>
  ${o.question ? `<h1 class="report-question">${escHtml(o.question)}</h1>` : ''}
  <section class="body">
    ${lines}
  </section>
  ${cards ? `<div class="cards">${cards}</div>` : ''}
  ${refs}
  <footer>本报告由本机数据实时算出，不联网、不上传。数字与聊天中的结论一致。</footer>
</main>
</body>
</html>`
}
