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
function shortLabel (label) {
  const s = String(label || '')
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (m) return `${Number(m[2])}-${m[3]}`
  m = /^(\d{4})-(\d{2})$/.exec(s)
  if (m) return `${Number(m[2])}月`
  return s.length > 6 ? s.slice(-6) : s
}

/** 卡片 KPI 概览：合计 / 最高 / 项数（只对数值型 rows/points 现算，不编造） */
function kpiOf (c) {
  const rows = c.kind === 'bars' ? (c.rows || []) : (c.points || [])
  const nums = rows.map(x => x.value).filter(v => typeof v === 'number' && Number.isFinite(v) && v > 0)
  if (!rows.length) return null
  const total = nums.reduce((a, b) => a + b, 0)
  const max = nums.length ? Math.max(...nums) : 0
  return { count: rows.length, total, max }
}

/** bars：横向渐变条 + 最高项徽标 */
function renderBars (c, i) {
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
function renderTrend (c, i) {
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
  const yOf = v => vMax ? PAD.t + innerH - (Math.max(0, Number(v) || 0) / vMax) * innerH : PAD.t + innerH / 2
  const coords = pts.map((p, j) => [PAD.l + stepX * j, yOf(p.value)])
  const linePts = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const areaPts = `${PAD.l},${PAD.t + innerH} ${linePts} ${(PAD.l + innerW).toFixed(1)},${PAD.t + innerH}`
  const dots = coords.map(([x, y], j) => `
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="#fff" stroke="var(--m05-deep)" stroke-width="1.8">
      <title>${escHtml(pts[j].label)} ${escHtml(pts[j].text)}</title>
    </circle>`).join('')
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
      </svg>
      <div class="trend-labels">${pts.map(p => `<span>${escHtml(shortLabel(p.label))}</span>`).join('')}</div>
    </div>
    ${c.delta ? `<div class="card-delta">${escHtml(c.delta)}</div>` : ''}
    ${c.note ? `<div class="card-note">${escHtml(c.note)}</div>` : ''}
  </div>`
}

/**
 * text：整段文本（模块导出的 CSV 走这条路）—— 原样放进 `<pre>`，一个字都不截。
 *
 * 报告页要能承载"正文里放不下的那份数据"：模块导出的回答只能在气泡里给
 * 6 行预览，剩下几百行的承诺就是"在报告页里"。这里必须**真的画出来** ——
 * 形状不认的卡片会被静默丢掉（见 renderCard 的兜底），而屏幕上什么都看不出来，
 * 那正是"内容见报告页"这句话变成假话的方式。
 */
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

/**
 * 一张卡片 → HTML。bars 用横向渐变条，trend 用 SVG 折线面积图，text 用 `<pre>`。
 *
 * **认不出的形状返回空串是有意为之**（不是"尽力画一点"）：卡片形状不对时
 * 硬画会画出柱子高度来自 undefined 的空图，比不画更坏。代价是生成方与这里
 * 一旦对不上，报告页会**悄悄**少一块 —— 所以每加一种卡片，两边都要有测试钉住
 * （见 tests/htmlReport.test.js 与 tests/moduleExport.test.js）。
 */
function renderCard (c, i) {
  if (c.kind === 'bars') return renderBars(c, i)
  if (c.kind === 'text') return renderText(c, i)
  return renderTrend(c, i)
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
  }
  @media print {
    body { background: #fff; }
    .card, section.body { border-color: #d8dbe4; box-shadow: none; }
    .csv { max-height: none; overflow: visible; }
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
  ${o.question ? `<h1 class="report-question">${escHtml(o.question)}</h1>` : ''}
  <section class="body">
    ${lines}
  </section>
  ${cards ? `<div class="cards">${cards}</div>` : ''}
  ${refs}
  <footer>本报告由本机数据实时算出，不联网、不上传。数字与聊天中的结论一致，可在任意浏览器打印或存档。</footer>
</main>
</body>
</html>`
}
