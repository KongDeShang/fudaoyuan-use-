/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * AI 操作日志页（模块 5）
 *
 * 回答「最近的日志」「今天都做了哪些操作」：把 store.logs 摊成可读的时间线。
 * 日志由系统各入口（AI 写入、示例数据、模型管理等）经 store.addLog 统一写入，
 * 本模块只做**查询视图**，不改写。
 *
 * 设计约束：
 *   · 时间过滤走 opts.filters.range（'今天/本周/本月' 已由 extractQueryFilters
 *     抽好）；没抽到范围时给最近 10 条并注明。
 *   · timestamp 是 ISO（UTC），展示前按本地时区换算成日期与 HH:MM。
 *   · 只列关键信息（时间、类型、标题、概要），不留整段细节 —— 日志页有详情。
 */

/** ISO 时间戳 → 本地日期 YYYY-MM-DD */
/** @param {any} ts */
function toLocalDate (ts) {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return String(ts).slice(0, 10)
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** ISO 时间戳 → 本地 HH:MM */
/** @param {any} ts */
function toLocalTime (ts) {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}`
}

/**
 * 组装操作日志草稿。
 * @param {any} store
 * @param {any} opts 可选；opts.filters.range 由 answer.js 抽取
 */
export function buildLogs (store, opts) {
  const logs = Array.isArray(store.logs) ? store.logs : []
  const refs = [{ label: '操作日志', route: '/logs' }]
  if (!logs.length) {
    return { lines: ['还没有操作日志 —— 执行过写入、导入或示例数据生成后会有记录'], refs, isEmpty: true, narratable: false }
  }
  const range = (opts && opts.filters && opts.filters.range) || null
  const rangeLabel = (range && range.label) || '最近 10 条'
  const filtered = range
    ? logs.filter((/** @type {any} */ l) => toLocalDate(l.timestamp) >= range.start && toLocalDate(l.timestamp) <= range.end)
    : logs.slice(0, 10)

  if (!filtered.length) {
    return { lines: [`${rangeLabel}没有任何操作日志`], refs, narratable: true }
  }

  const lines = ['操作日志 · 本机数据算出']
  lines.push(`${rangeLabel}共 ${filtered.length} 条：`)
  filtered.forEach((/** @type {any} */ l, /** @type {any} */ i) => {
    const time = l.timestamp ? `${toLocalDate(l.timestamp)} ${toLocalTime(l.timestamp)}` : ''
    const act = l.action || '操作'
    const title = l.title || ''
    const detail = l.detail ? `（${l.detail}）` : ''
    lines.push(`${i + 1}. ${time} ${act}${title ? ` ${title}` : ''}${detail}`)
  })
  if (!range) lines.push('（日志按保留天数自动清理，可按「今天/本周/本月」筛）')
  return { lines, refs, narratable: true }
}
