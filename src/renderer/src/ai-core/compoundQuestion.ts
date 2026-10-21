/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 复合问题拆句。
 *
 * 只服务于一件事：一句话问了好几件事时，**先答能答的，再把没接住的那一小段
 * 如实说出来**。不替代意图表，也不做语义理解 —— 判据是「这一小句有没有命中
 * 任何一个已登记意图」，命中就算答到了。
 */

const FILLER = /^(你好|您好|谢谢|麻烦了|请问|想问|帮我看|帮我查|看看|怎么样|如何|呢|吗|都怎么样|情况如何)$/
const CONJUNCTION = /以及|还有|顺便|另外|同时|接着|然后/

/** @param {string} text */
function clean(text: any) {
  return String(text || '')
    .replace(/^[，,；;。！？!?\s]+|[，,；;。！？!?\s]+$/g, '')
    .trim()
}

/**
 * 把一句话拆成若干小句。先按标点和连接词拆；「和」只在两边都能独立命中时才拆，
 * 免得把「社团和学生工作」这种词拆坏。
 *
 * @param {string} question
 * @param {(clause:string) => boolean} [matches]
 * @returns {string[]}
 */
export function splitQuestionClauses(question: any, matches: any) {
  const text = String(question || '').trim()
  if (!text) return []
  const first = text.split(/[，,；;。！？!?]/).map(clean).filter(Boolean)
  const out = []
  for (const part of first) {
    const pieces = part.split(CONJUNCTION).map(clean).filter(Boolean)
    for (const piece of pieces) {
      if (piece.includes('和') && typeof matches === 'function') {
        const pair = piece.split('和').map(clean).filter(Boolean)
        if (pair.length === 2 && pair.every(matches)) {
          out.push(...pair)
          continue
        }
      }
      out.push(piece)
    }
  }
  const seen = new Set()
  return out.filter(clause => {
    if (clause.length < 2 || FILLER.test(clause) || seen.has(clause)) return false
    seen.add(clause)
    return true
  })
}

/**
 * 返回没有命中任何意图的小句。只有拆出两段以上时才返回 —— 简单问题不触发。
 * @param {string} question
 * @param {(clause:string) => boolean} matches
 * @returns {string[]}
 */
export function findUncoveredClauses(question: any, matches: any) {
  const clauses = splitQuestionClauses(question, matches)
  if (clauses.length < 2) return []
  return clauses.filter(clause => !matches(clause))
}
