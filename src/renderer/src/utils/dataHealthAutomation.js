// @ts-check

import { analyzeDataQuality } from './dataQuality'

/**
 * 数据健康自动体检（B1-1）。
 *
 * 首版只做两件事：启动后自动跑一次体检，并把「高优先级问题数」的变化做成
 * 可感知的提示 —— 不自动改数据，也不弹大窗。签名与提示阈值都是纯函数，
 * 便于单测；持久化只用一个 localStorage 键（UI 状态，不进用户数据）。
 */

const KEY = 'edu-workbench.data-health.last-signature'

/**
 * 健康摘要 → 紧凑签名（高/中/低/总），用于跨会话比较「问题是否变多」。
 * @param {{high?:number, medium?:number, low?:number, total?:number}|null|undefined} summary
 * @returns {string}
 */
export function healthSignature(summary) {
  const s = summary || {}
  return [
    Number(s.high) || 0,
    Number(s.medium) || 0,
    Number(s.low) || 0,
    Number(s.total) || 0
  ].join('/')
}

/**
 * 是否需要提示：高优先级问题数比上次**更多**才提示；首次（无上次签名）只记录基线。
 * @param {string|null|undefined} prevSignature
 * @param {{high?:number, medium?:number, low?:number, total?:number}|null|undefined} nextSummary
 * @returns {boolean}
 */
export function detectNewHighIssues(prevSignature, nextSummary) {
  if (!prevSignature) return false
  const prevHigh = Number(String(prevSignature).split('/')[0] || 0)
  const nextHigh = Number((nextSummary && nextSummary.high) || 0)
  return nextHigh > prevHigh
}

/** @param {Storage|null} storage */
export function readLastSignature(storage) {
  try {
    return storage ? storage.getItem(KEY) || '' : ''
  } catch (_) {
    return ''
  }
}

/** @param {Storage|null} storage @param {string} signature */
export function writeLastSignature(storage, signature) {
  try {
    if (storage) storage.setItem(KEY, signature)
  } catch (_) { /* 隐私模式等场景写不进去不阻塞 */ }
}

/**
 * 跑一次自动体检：返回摘要、签名与「是否提示」。
 * @param {any} store
 * @param {Storage|null} storage
 * @returns {{summary:any, signature:string, notify:boolean}}
 */
export function runAutomatedHealth(store, storage) {
  const { summary } = analyzeDataQuality(store)
  const signature = healthSignature(summary)
  const notify = detectNewHighIssues(readLastSignature(storage), summary)
  writeLastSignature(storage, signature)
  return { summary, signature, notify }
}
