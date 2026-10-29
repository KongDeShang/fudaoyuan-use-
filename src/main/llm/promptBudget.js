/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 提示词预算（G-4）：按 token 而不是字符裁剪。
 *
 * 旧实现按字符 `slice(0, 4000)` 截断，问题有三：
 *   1. 8B 档 8192 token 的上下文实际用不到一半；
 *   2. 从**尾部**截断，Agent 的「用户问题 + JSON：」恰好就在尾部，被切掉后模型开始瞎答；
 *   3. 字符数与 token 数不是线性关系（中文/英文/代码差异很大），预算不可控。
 *
 * 这里只做纯函数：给 tokenizer/detokenizer 与上下文大小，返回能放进去的提示词。
 * 超长时保留「头部（系统说明）+ 尾部（当前问题与输出格式）」，中间显式标注省略，
 * 而不是静默丢内容。
 */

const MARKER = '\n\n[…中间内容因上下文预算被省略…]\n\n'

/**
 * @param {{
 *   prompt: string,
 *   tokenize?: (text: string) => number[],
 *   detokenize?: (tokens: number[]) => string,
 *   contextSize?: number,
 *   maxOutput?: number,
 *   reserve?: number,
 *   minBudget?: number
 * }} input
 * @returns {{prompt: string, truncated: boolean, tokens: number, budget: number}}
 */
function fitPromptByTokens({
  prompt,
  tokenize,
  detokenize,
  contextSize,
  maxOutput,
  reserve = 64,
  minBudget = 256
}) {
  const text = String(prompt || '')
  const ctx = Number(contextSize) || 0
  const out = Number(maxOutput) || 0
  const budget = Math.max(minBudget, ctx - out - reserve)

  if (typeof tokenize !== 'function' || typeof detokenize !== 'function' || !ctx) {
    return { prompt: text, truncated: false, tokens: 0, budget }
  }

  const tokens = tokenize(text)
  if (!Array.isArray(tokens) || tokens.length <= budget) {
    return { prompt: text, truncated: false, tokens: Array.isArray(tokens) ? tokens.length : 0, budget }
  }

  // 头部多留一点（chat 模板 + 系统说明），尾部保留当前问题与输出格式要求。
  const headCount = Math.max(1, Math.floor(budget * 0.6))
  const tailCount = Math.max(1, budget - headCount)
  const head = detokenize(tokens.slice(0, headCount))
  const tail = detokenize(tokens.slice(tokens.length - tailCount))
  return {
    prompt: head + MARKER + tail,
    truncated: true,
    tokens: tokens.length,
    budget
  }
}

module.exports = { fitPromptByTokens, PROMPT_TRUNCATED_MARKER: MARKER }
