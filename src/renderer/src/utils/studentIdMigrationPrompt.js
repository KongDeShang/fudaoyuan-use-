// @ts-check

/**
 * 首次升级时的 studentId 迁移预检（O2）。
 *
 * 只做“要不要提醒”和“记住用户选了稍后”，不写任何业务记录；
 * 真正的回填仍在数据体检页由用户确认后执行。
 */

/** @param {any} plan */
export function studentIdPromptSignature(plan) {
  return [plan && plan.fixableTotal, plan && plan.ambiguousTotal, plan && plan.orphanTotal]
    .map(n => Number(n) || 0)
    .join(':')
}

/**
 * @param {any} plan planStudentIdBackfill 的返回值
 * @param {any} settings store.settings
 * @returns {null | {signature:string, fixableTotal:number, ambiguousTotal:number, orphanTotal:number}}
 */
export function studentIdPromptDecision(plan, settings) {
  const fixableTotal = Number(plan && plan.fixableTotal) || 0
  const ambiguousTotal = Number(plan && plan.ambiguousTotal) || 0
  const orphanTotal = Number(plan && plan.orphanTotal) || 0
  if (!fixableTotal && !ambiguousTotal && !orphanTotal) return null
  const signature = studentIdPromptSignature(plan)
  if (settings && settings.studentIdPromptDismissed === signature) return null
  return { signature, fixableTotal, ambiguousTotal, orphanTotal }
}

/**
 * @param {any} store
 * @param {string} signature
 */
export function dismissStudentIdPrompt(store, signature) {
  store.settings = { ...(store.settings || {}), studentIdPromptDismissed: String(signature || '') }
  if (typeof store.markDirty === 'function') store.markDirty('settings')
}
