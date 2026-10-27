/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * AI 轮次埋点（v2.7.0 · P0）。
 *
 * 目的不是收集用户聊天内容，而是回答三个工程问题：
 *   ① 这次走了哪条路径？
 *   ② 调用了多少次本地模型？
 *   ③ 用户等了多久，最后是答案、追问还是失败？
 *
 * 因此这里**只保留白名单字段**。问题原文、答案正文、学生姓名、电话、谈话内容
 * 一律不进入埋点；调用方就算误传，也会在 sanitize 时被丢掉。
 *
 * 存储放在内存环形缓冲里：定位问题时能看最近若干轮，退出应用即清空，
 * 不新增磁盘上的敏感面，也不依赖 IndexedDB 初始化是否成功。
 */

/** 最近保留多少轮。足够覆盖一次长会话和一次评测，不会无限增长。 */
export const MAX_AI_TELEMETRY = 200

/** @type {any[]} */
const rows = []
/** @type {any} */
let active = null
let seq = 0

/** @param {any} value */
function safeText(value, max = 80) {
  if (value === undefined || value === null) return ''
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max)
}

/** @param {any} value */
function safeNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0
}

/** @param {any} value */
function safeBool(value) {
  return value === true
}

/**
 * @param {any[]} values
 * @param {any} p
 */
function pct(values, p) {
  if (!values.length) return 0
  const sorted = values.slice().sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx]
}

/**
 * 只保留白名单字段。未知字段和潜在敏感原文都会被丢掉。
 * @param {object} raw
 * @param {{id?:number}} [meta]
 */
export function sanitizeAiTelemetry(raw, meta = {}) {
  /** @type {Record<string, any>} */
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, any>} */ (raw) : {}
  const clean = {
    id: safeNumber(meta.id || src.id || 0),
    timestamp: safeNumber(src.timestamp || Date.now()),
    turnId: safeNumber(src.turnId),
    route: safeText(src.route, 80),
    engine: safeText(src.engine, 40),
    intent: safeText(src.intent, 80),
    routeSource: safeText(src.routeSource, 40),
    modelCalls: safeNumber(src.modelCalls),
    firstFeedbackMs: safeNumber(src.firstFeedbackMs),
    totalMs: safeNumber(src.totalMs),
    partial: safeBool(src.partial),
    verified: typeof src.verified === 'boolean' ? src.verified : null,
    failureReason: safeText(src.failureReason, 80),
    cancelled: safeBool(src.cancelled),
    followUp: safeBool(src.followUp),
    outcome: safeText(src.outcome, 40),
    severity: safeText(src.severity, 8)
  }
  return clean
}

/**
 * 开始一轮 AI 埋点。
 *
 * 同一时间只允许一个 active turn；聊天链路是串行的，这比维护一份并发 ID 表更简单。
 * 如果上一轮没有 finish 就又开了一轮，旧轮次会被丢弃 —— 不把半截数据写进报告。
 */
export function beginAiTurn({ turnId = 0, routeSource = 'unknown' } = {}) {
  const startedAt = Date.now()
  const token = /** @type {any} */ ({
    turnId: safeNumber(turnId),
    routeSource: safeText(routeSource, 40),
    startedAt,
    modelCalls: 0,
    firstFeedbackMs: null,
    markFirstFeedback() {
      if (active !== token || token.firstFeedbackMs !== null) return
      token.firstFeedbackMs = Math.max(0, Date.now() - startedAt)
    },
    finish(/** @type {any} */ patch = {}) {
      if (active !== token) return null
      const finishedAt = Date.now()
      const row = sanitizeAiTelemetry({
        ...patch,
        turnId: token.turnId,
        routeSource: token.routeSource,
        modelCalls: token.modelCalls,
        firstFeedbackMs: patch.firstFeedbackMs ?? token.firstFeedbackMs ?? (finishedAt - startedAt),
        totalMs: patch.totalMs ?? (finishedAt - startedAt),
        timestamp: finishedAt
      }, { id: ++seq })
      rows.push(row)
      if (rows.length > MAX_AI_TELEMETRY) rows.splice(0, rows.length - MAX_AI_TELEMETRY)
      active = null
      return row
    }
  })
  active = token
  return token
}

/** 本地模型真实发起一次生成时调用；没有活跃轮次时什么都不做。 */
export function noteAiModelCall() {
  if (!active) return
  active.modelCalls += 1
}

export function getAiTelemetry() {
  return rows.map(r => ({ ...r }))
}

export function resetAiTelemetry() {
  rows.splice(0, rows.length)
  active = null
  seq = 0
}

/**
 * 给脚本/调试用的摘要。只聚合结构化字段，不读取任何正文。
 */
export function summarizeAiTelemetry() {
  const total = rows.length
  /** @type {Record<string, number>} */
  const engineCounts = {}
  /** @type {Record<string, number>} */
  const routeCounts = {}
  /** @type {Record<string, number>} */
  const outcomes = {}
  const totals = []
  const firsts = []
  let modelCalls = 0
  let cancelled = 0
  let failed = 0
  for (const r of rows) {
    if (r.engine) engineCounts[r.engine] = (engineCounts[r.engine] || 0) + 1
    if (r.route) routeCounts[r.route] = (routeCounts[r.route] || 0) + 1
    if (r.outcome) outcomes[r.outcome] = (outcomes[r.outcome] || 0) + 1
    totals.push(r.totalMs)
    if (r.firstFeedbackMs) firsts.push(r.firstFeedbackMs)
    modelCalls += r.modelCalls
    if (r.cancelled) cancelled += 1
    if (r.outcome === 'error' || r.outcome === 'help') failed += 1
  }
  return {
    total,
    engineCounts,
    routeCounts,
    outcomes,
    modelCalls,
    cancelled,
    failed,
    p50TotalMs: pct(totals, 50),
    p95TotalMs: pct(totals, 95),
    p50FirstFeedbackMs: pct(firsts, 50),
    p95FirstFeedbackMs: pct(firsts, 95)
  }
}
