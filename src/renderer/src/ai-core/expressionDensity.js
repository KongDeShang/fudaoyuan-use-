/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * AI 表情表达密度（v2.7.1 · B6）。
 *
 * 只控制氛围型 emoji，不影响任何功能图标。默认“轻量”：
 * 每条回答最多一个，数据/安全/失败/写操作中一律为零。
 */

export const EXPRESSION_KEY = 'edu-workbench:ai-expression-density'
export const EXPRESSION_LEVELS = Object.freeze(['off', 'light', 'medium'])
export const DEFAULT_EXPRESSION_DENSITY = 'light'

/** 固定白名单。新增表情必须先想清楚它只承担气氛，不承担信息。 */
export const EXPRESSION_WHITELIST = Object.freeze([
  '👀', '✅', '⚠️', '📌', '🗓️', '💬', '📊', '🎯', '🌙'
])

const SERIOUS_ACTS = new Set(['data', 'repair', 'action', 'boundary', 'fallback'])

/** @param {any} value */
export function normalizeExpressionDensity(value) {
  const v = String(value || '')
  return EXPRESSION_LEVELS.includes(v) ? v : DEFAULT_EXPRESSION_DENSITY
}

export function getExpressionDensity() {
  if (typeof localStorage === 'undefined') return DEFAULT_EXPRESSION_DENSITY
  return normalizeExpressionDensity(localStorage.getItem(EXPRESSION_KEY))
}

/** @param {any} value */
export function setExpressionDensity(value) {
  const v = normalizeExpressionDensity(value)
  if (typeof localStorage !== 'undefined') localStorage.setItem(EXPRESSION_KEY, v)
  return v
}

export function maxEmojiFor({ density = getExpressionDensity(), speechAct = 'data' } = {}) {
  const d = normalizeExpressionDensity(density)
  if (d === 'off' || SERIOUS_ACTS.has(String(speechAct))) return 0
  return 1
}

/** @param {any} text */
export function countWhitelistedEmoji(text) {
  const s = String(text || '')
  return EXPRESSION_WHITELIST.reduce((n, e) => n + (s.split(e).length - 1), 0)
}

/** 是不是允许出现在 AI 回答里的氛围表情。 */
/** @param {any} emoji */
export function isWhitelistedEmoji(emoji) {
  return EXPRESSION_WHITELIST.includes(String(emoji || ''))
}

/**
 * 把超出的白名单表情删掉。非白名单 emoji 也视为氛围字符，按同一密度处理。
 * @param {string} text
 * @param {{density?:string, speechAct?:string}} [opts]
 */
export function applyExpressionPolicy(text, opts = {}) {
  const max = maxEmojiFor(opts)
  const s = String(text || '')
  if (max === 0) return s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s{2,}/g, ' ').trim()
  let kept = 0
  return s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, (e) => {
    if (!isWhitelistedEmoji(e)) return ''
    kept += 1
    return kept <= max ? e : ''
  }).replace(/\s{2,}/g, ' ').trim()
}
