/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 慢保存诊断。
 *
 * 为什么值得单独做：本地优先的应用里，"卡住"最常见的形态是**保存没返回**，
 * 而它既不抛异常、也不报错 —— 用户看到的是"点了没反应"，事后什么都没有。
 * 这里给每次保存掐表：超过阈值就记一条 warn 事件（带 part 与耗时），
 * 并允许调用方顺手提示一句"仍在保存，请勿重复操作"。
 *
 * 注意：这不是**超时**。保存再慢也不能被中断 —— 中断一次就可能丢掉用户
 * 刚录的一条记录。这里只观察、只记账，不改写保存行为。
 */

import { recordDiagnosticEvent } from './client'

export const DEFAULT_SLOW_SAVE_MS = 10 * 1000

/**
 * 观察一个保存 Promise。
 *
 * @template T
 * @param {Promise<T>} promise 保存动作
 * @param {{part?: string, thresholdMs?: number, onSlow?: (info: {part: string, elapsed_ms: number}) => void}} [options]
 * @returns {Promise<T>} 原样透传结果/异常（**不吞错**，调用方仍需自己处理失败）
 */
export function observeSave(promise, options) {
  const opts = options || {}
  const part = String(opts.part || 'workspace')
  const thresholdMs = Math.max(1000, Number(opts.thresholdMs) || DEFAULT_SLOW_SAVE_MS)
  const started = Date.now()
  let settled = false

  const timer = setTimeout(() => {
    if (settled) return
    const elapsed = Date.now() - started
    recordDiagnosticEvent({
      level: 'warn',
      feature: 'storage',
      operation: `save.${part}`,
      code: 'WORKSPACE_SAVE_SLOW',
      message: `保存 ${part} 超过 ${Math.round(thresholdMs / 1000)} 秒仍未返回`,
      duration_ms: elapsed
    }).catch(() => {})
    if (typeof opts.onSlow === 'function') {
      try {
        opts.onSlow({ part, elapsed_ms: elapsed })
      } catch (_) {
        // 提示失败不影响保存本身
      }
    }
  }, thresholdMs)

  return Promise.resolve(promise).finally(() => {
    settled = true
    clearTimeout(timer)
  })
}

/**
 * 创建带默认配置的观察器（一个模块内复用同一套阈值）。
 *
 * @param {{thresholdMs?: number, onSlow?: Function}} [defaults]
 */
export function createSaveObserver(defaults) {
  const base = defaults || {}
  return {
    observe: (/** @type {any} */ promise, /** @type {any} */ options) => observeSave(promise, { ...base, ...(options || {}) })
  }
}
