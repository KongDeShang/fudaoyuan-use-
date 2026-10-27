/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 档位对比页（批次六 · 设置页「升级档位」）。
 *
 * 用户点「升级档位」时**不跳应用内的页面**，而是让系统浏览器打开一份 HTML：
 * 打包后的应用里，应用内再开一个窗口这条路是堵死的（生产 CSP 没有 frame-src、
 * `blob:` 被 setWindowOpenHandler 拦，见 main/reportIpc.js 的文件头），而
 * 「报告页落盘 + shell.openPath」这条通道是现成且唯一可用的。
 *
 * ── 这份文档为什么由代码生成，而不是手写一张表 ──────────────────
 * 「哪一档有什么」以前在四处各写了一遍，四处都不一样：
 *   · `features/featureFlags.js`  5 档（含旗舰版）
 *   · `main/license.js`           4 档（没有旗舰版 —— 而它是验签的权威）
 *   · `views/Upgrade.vue`         3 档价格卡（价格是占位）
 *   · `views/Settings.vue`        4 档矩阵
 * 手抄的表迟早会跟代码分家，而"分家"的表现是**用户按对比页买错了档**。
 * 所以这里每一行、每一格都从 FEATURE_FLAGS + tierService 现算，
 * 一行都不写死；tests/tierDoc.test.js 盯着"每格的字 = 定义算出来的字"。
 *
 * 零外部依赖、自包含（不引 CDN、不引图表库），单文件落盘即可离线打开；
 * 带 @media print —— 打出来是一张能贴在办公桌上的表。
 */
import { FEATURE_FLAGS, TIER_IDS, TIER_NAMES } from '../features/featureFlags'
import { levelOf } from '../features/tierService'
import { escHtml } from './ai/htmlReport'
import { APP_VERSION } from './version'
import { openReportNative } from './ebridge'

/**
 * 功能深浅（`levels[档位]` 里那个字符串）怎么念给用户看。
 *
 * `full` 是"有"；其余几个是**逐档深浅**的写法（见 featureFlags 文件头），
 * 它们不是"没有"，只是这一档上给到哪一步 —— 所以不写成叉。
 * 少写一个键，对比页上就会印出空单元格（用户以为"这档没有"），
 * 由 tests/tierDoc.test.js 的「每个 level 都有说法」钉住。
 */
export const LEVEL_LABELS = {
  full: '✓',
  basic: '基础',
  keyword: '关键词',
  manual: '手动',
  unlimited: '不限'
}

/** 一格的字：null（这一档没有）才是「—」 */
export function tierCellText(/** @type {any} */ tier, /** @type {any} */ flagKey) {
  const lv = levelOf(tier, flagKey)
  if (lv == null) return '—'
  return (/** @type {any} */ (LEVEL_LABELS))[lv] || ''
}

/** 这一格是不是"有"（决定加不加高亮）—— 逐档深浅的也算有 */
export function tierCellOn(/** @type {any} */ tier, /** @type {any} */ flagKey) {
  return levelOf(tier, flagKey) != null
}

/** 分组顺序：按开关表里第一次出现的次序，不另写一份分类表 */
function categoriesInOrder() {
  /** @type {any[]} */
  const out = []
  for (const f of FEATURE_FLAGS) if (!out.includes(f.category)) out.push(f.category)
  return out
}

const STYLE = `
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 32px 24px 64px; background: #f7f7f5; color: #1a1b1c;
    font: 14px/1.7 "Microsoft YaHei", "PingFang SC", system-ui, sans-serif;
  }
  .wrap { max-width: 980px; margin: 0 auto; }
  header { border-bottom: 2px solid #1a1b1c; padding-bottom: 14px; margin-bottom: 20px; }
  h1 { margin: 0 0 6px; font-size: 24px; }
  .meta { font-size: 12px; color: #6b7280; }
  .lead {
    background: #fff; border: 1px solid #e4e3dd; border-left: 4px solid #0969da;
    border-radius: 10px; padding: 14px 18px; margin-bottom: 22px; font-size: 13.5px;
  }
  .lead p { margin: 0 0 6px; }
  .lead p:last-child { margin-bottom: 0; }
  h2 { font-size: 15px; margin: 26px 0 10px; }
  table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 10px; overflow: hidden; }
  caption { text-align: left; font-size: 12px; color: #6b7280; padding: 0 0 8px; }
  th, td { border-bottom: 1px solid #eceae4; padding: 9px 10px; text-align: center; vertical-align: top; }
  thead th { background: #1a1b1c; color: #fff; font-size: 13px; position: sticky; top: 0; }
  thead th:first-child { text-align: left; }
  tbody tr:last-child td { border-bottom: none; }
  .cat td { background: #f1f0ec; text-align: left; font-weight: 700; font-size: 12.5px; letter-spacing: .04em; }
  .f-name { text-align: left; font-weight: 600; }
  .f-desc { text-align: left; font-weight: 400; font-size: 12px; color: #6b7280; margin-top: 2px; }
  td.on { color: #047857; font-weight: 700; }
  td.off { color: #b9bcc2; }
  td.partial { color: #b45309; font-weight: 600; }
  footer { margin-top: 22px; font-size: 12px; color: #6b7280; line-height: 1.9; }
  code { background: #f1f0ec; padding: 1px 5px; border-radius: 4px; }
  @media print {
    body { background: #fff; padding: 0; }
    thead th { position: static; background: #fff; color: #1a1b1c; border-bottom: 2px solid #1a1b1c; }
    table { border: 1px solid #ccc; }
  }
  @media (prefers-color-scheme: dark) {
    body { background: #16181c; color: #e8e8e6; }
    .lead, table { background: #1e2126; border-color: #33373d; }
    th, td { border-color: #2b2f35; }
    thead th { background: #2b2f35; color: #e8e8e6; }
    .cat td { background: #24272d; }
    .meta, .f-desc, footer, caption { color: #9aa0a6; }
    code { background: #24272d; }
  }
`

function renderHead() {
  const tiers = TIER_IDS.map(t => `<th data-tier="${escHtml(t)}">${escHtml((/** @type {any} */ (TIER_NAMES))[t] || t)}</th>`).join('')
  return `<thead><tr><th>能力</th>${tiers}</tr></thead>`
}

function renderRow(/** @type {any} */ flag) {
  const cells = TIER_IDS.map((t) => {
    const on = tierCellOn(t, flag.key)
    const lv = levelOf(t, flag.key)
    const cls = !on ? 'off' : (lv === 'full' ? 'on' : 'partial')
    return `<td class="${cls}" data-cell="${escHtml(flag.key)}|${escHtml(t)}">${escHtml(tierCellText(t, flag.key))}</td>`
  }).join('')
  return `<tr data-flag="${escHtml(flag.key)}">`
    + `<td class="f-name">${escHtml(flag.name)}`
    + `<div class="f-desc">${escHtml(flag.desc)}</div></td>`
    + cells
    + '</tr>'
}

function renderTable() {
  const rows = []
  for (const cat of categoriesInOrder()) {
    rows.push(`<tr class="cat"><td colspan="${TIER_IDS.length + 1}">${escHtml(cat)}</td></tr>`)
    for (const f of FEATURE_FLAGS) if (f.category === cat) rows.push(renderRow(f))
  }
  return `<table>`
    + `<caption>共 ${FEATURE_FLAGS.length} 项能力、${TIER_IDS.length} 个档位。表格由程序里的档位定义直接生成。</caption>`
    + renderHead()
    + `<tbody>${rows.join('')}</tbody>`
    + '</table>'
}

/** 完整 HTML 文档（零依赖、自包含、可离线打开、可打印） */
export function buildTierDocHtml(now = new Date()) {
  const when = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>辅导员工作平台 · 档位能力对比</title>
<style>${STYLE}</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>辅导员工作平台 · 档位能力对比</h1>
    <div class="meta">v${escHtml(APP_VERSION)} · 生成于 ${escHtml(when)} · 本页由本机生成，不需要联网</div>
  </header>

  <div class="lead">
    <p><b>高版本包含低版本</b>：标准版包含基础版的全部能力，并加 AI、协作、校内模型等满血能力。</p>
    <p><b>数据不分档</b>：任何档位下的数据都是完整的，升级、到期回落都不需要迁移，也不会少一个字段。</p>
    <p><b>激活码离线验签</b>：在设置的「授权与升级」里粘贴激活码即可，不联网、不上传任何数据。</p>
  </div>

  ${renderTable()}

  <footer>
    <div>表格怎么读：<b>✓</b> = 完整提供；<b>—</b> = 该档不含此项；其余字样是这一档给到的深浅（例如<b>${LEVEL_LABELS.unlimited}</b> 表示可运行 4B / 8B 本地模型）。</div>
    <div>价格与购买方式不在本页 —— 本页只说清"每个档位能用什么"，请以发布公告为准。</div>
    <div>关闭本页不会影响应用；本页文件留存在数据目录的 <code>reports</code> 文件夹里，可以随时再打开或打印。</div>
  </footer>
</div>
</body>
</html>`
}

/**
 * 在系统浏览器里打开档位对比页。
 *
 * 打包后的应用只有 `report:open` 这一条通道（落盘到 userData/reports 再
 * shell.openPath）；网页预览版没有它，退回 Blob URL（开发期够用）。
 * 两条都失败时把原因带回去，调用方要如实说出来 —— 点了没反应是最差的结果。
 */
export async function openTierDoc() {
  const html = buildTierDocHtml()
  const name = '辅导员工作平台-档位对比'
  const r = await openReportNative({ html, name })
  if (r && r.ok) return r
  try {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
    const w = window.open(url)
    if (!w) return { ok: false, error: '浏览器拦住了新窗口，请允许弹出窗口后重试' }
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    return { ok: true, via: 'blob' }
  } catch (_) {
    return { ok: false, error: (r && r.error) || '打不开档位对比页' }
  }
}
