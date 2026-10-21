/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * AI 回答长度偏好（v2.7.3）。
 *
 * 只影响“说多少”，不影响事实、数字和口径。默认“标准”：
 * 简单问题可以一两句说清，复杂问题再按需要展开。
 */

export const ANSWER_LENGTH_KEY = 'edu-workbench:ai-answer-length'
export const ANSWER_LENGTH_LEVELS = Object.freeze(['short', 'standard', 'detailed'])
export const DEFAULT_ANSWER_LENGTH = 'standard'

/** @param {any} value */
export function normalizeAnswerLength(value) {
  const v = String(value || '')
  return ANSWER_LENGTH_LEVELS.includes(v) ? v : DEFAULT_ANSWER_LENGTH
}

export function getAnswerLength() {
  if (typeof localStorage === 'undefined') return DEFAULT_ANSWER_LENGTH
  return normalizeAnswerLength(localStorage.getItem(ANSWER_LENGTH_KEY))
}

/** @param {any} value */
export function setAnswerLength(value) {
  const v = normalizeAnswerLength(value)
  if (typeof localStorage !== 'undefined') localStorage.setItem(ANSWER_LENGTH_KEY, v)
  return v
}

/**
 * 给模型的长度提示。它只描述“回答多长”，不规定段落结构。
 *
 * @param {string} [value]
 */
export function answerLengthInstruction(value) {
  switch (normalizeAnswerLength(value)) {
    case 'short':
      return '除非用户要求展开，回答尽量简短：能一两句说清就一两句，不要为了完整而补背景。'
    case 'detailed':
      return '可以多给一点依据、口径和下一步，但不要重复同一件事，也不要把回答写成说明书。'
    default:
      return '按问题需要决定长度：简单问题可以一两句说清，复杂问题再补依据、口径或下一步。'
  }
}
