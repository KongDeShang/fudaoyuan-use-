/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 主动建议（v2.7.0 · P8）。
 *
 * 只做一件事：把现有预警规则算出的 top3 变成“今天值得关注”的轻量入口。
 * 不调用模型、不新增统计口径、不制造红点焦虑。
 */
import { rankAlerts } from './alertRules'

const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 }
const MAX_DISMISSED = 100

/**
 * @param {object} store
 * @param {{dismissed?:string[], limit?:number, now?:number}} [opts]
 */
export function buildProactiveSuggestions(store, opts = {}) {
  const dismissed = new Set(Array.isArray(opts.dismissed) ? opts.dismissed.map(String) : [])
  const limit = Math.max(0, Math.min(10, Number(opts.limit) || 3))
  const { alerts, byStudent } = rankAlerts(store || {}, opts.now ? { now: opts.now } : {})
  const scoreOf = (/** @type {any} */ a) =>
    Number(byStudent.get(String(a.studentId || ''))?.score) || 0
  const ordered = [...alerts].sort((a, b) => {
    const ds = scoreOf(b) - scoreOf(a)
    if (ds !== 0) return ds
    return (SEVERITY_ORDER[/** @type {keyof typeof SEVERITY_ORDER} */ (a.severity)] ?? 3) -
      (SEVERITY_ORDER[/** @type {keyof typeof SEVERITY_ORDER} */ (b.severity)] ?? 3)
  })
  const seenStudents = new Set()
  const out = []
  for (const a of ordered) {
    if (!a || dismissed.has(String(a.id))) continue
    const key = String(a.studentId || a.studentName || a.id)
    if (seenStudents.has(key)) continue
    seenStudents.add(key)
    out.push({
      id: String(a.id),
      ruleId: String(a.ruleId || ''),
      ruleName: String(a.ruleName || '需要关注'),
      severity: a.severity || 'info',
      studentId: String(a.studentId || ''),
      studentName: String(a.studentName || ''),
      title: a.studentName ? `${a.studentName}：${a.ruleName || '需要关注'}` : String(a.ruleName || '需要关注'),
      detail: String(a.message || a.suggestion || ''),
      why: Array.isArray(a.why) ? a.why : [],
      ask: a.studentName ? `查看${a.studentName}最近的情况` : '看看当前有哪些需要关注的学生'
    })
    if (out.length >= limit) break
  }
  return out
}

/** @param {string[]} list @param {string} id */
export function dismissSuggestion(list, id) {
  const next = (Array.isArray(list) ? list : []).map(String).filter(x => x !== String(id))
  next.push(String(id))
  return next.slice(-MAX_DISMISSED)
}

export { MAX_DISMISSED }
