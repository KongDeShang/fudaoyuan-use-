/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 单轮回答的时间预算（v2.7.0 · P2）。
 *
 * 和 agentRunner.withDeadline 的区别：
 *   · withDeadline 只包一个 Promise，超时/失败都返回 null；
 *   · 这里管的是**一轮对话的总预算**：多步模型调用共享同一份剩余时间，
 *     且能区分“超时”与“模型自己失败”—— 前者要取消在途生成并保留部分结果，
 *     后者只是这一层没拿到答案，可以继续走下一层。
 */

/**
 * @param {string} _route
 * @param {{firstFeedbackMs?:number, totalMs?:number}} [budget]
 */
export function createTurnBudget(_route, budget = {}) {
  const startedAt = Date.now()
  const totalMs = Math.max(1, Number(budget.totalMs) || 1000)
  const firstFeedbackMs = Math.max(0, Number(budget.firstFeedbackMs) || Math.min(300, totalMs))
  let timedOut = false

  const remainingMs = () => Math.max(0, totalMs - (Date.now() - startedAt))

  /**
   * 在剩余预算内等一个异步步骤。
   * 超时：返回 null，标记 timedOut，并调用 onTimeout（通常是 llmCancel）。
   * 失败：返回 null，但不标记超时，调用方还能走下一层。
   * @template T
   * @param {Promise<T>} promise
   * @param {() => void} [onTimeout]
   * @returns {Promise<T|null>}
   */
  async function run(promise, onTimeout) {
    const left = remainingMs()
    if (left <= 0) {
      timedOut = true
      try { onTimeout && onTimeout() } catch (_) { /* 已经来不及停也不影响收口 */ }
      return null
    }
    let timer = null
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => {
        timedOut = true
        try { onTimeout && onTimeout() } catch (_) { /* 同上 */ }
        resolve(null)
      }, left)
    })
    const settled = Promise.resolve(promise).catch(() => null)
    const value = await Promise.race([settled, timeout])
    if (timer) clearTimeout(timer)
    return value
  }

  return {
    startedAt,
    totalMs,
    firstFeedbackMs,
    remainingMs,
    run,
    get timedOut() { return timedOut }
  }
}
