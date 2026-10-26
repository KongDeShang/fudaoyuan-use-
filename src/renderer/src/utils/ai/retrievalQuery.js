/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 检索查询构造（P3-2-2）：把一次用户问题转成检索器可用的结构化查询。
 * 复用现有的同义展开（expandPolicyQuery）与实体抽取（extractStudentName），
 * 产出「多路查询变体 + 词项 + 实体」，供混合检索的 BM25 与 embedding 两侧共用。
 */

import { expandPolicyQuery } from '../../ai-core/policySynonyms'
import { extractStudentName } from '../../ai-core/studentQuery'

/**
 * @param {string} question
 * @param {any} [store]
 */
export function buildRetrievalQuery(question, store = {}) {
  const q = String(question == null ? '' : question).trim()
  const expanded = expandPolicyQuery(q)
  const variants = [q]
  for (const group of expanded.concepts) {
    variants.push(`${q} ${group.join(' ')}`)
  }
  let student
  try {
    const match = extractStudentName(q, store?.students || [])
    student = typeof match === 'string' ? match : (match && match.fuzzy ? match.fuzzy : '')
  } catch (_) { student = '' }
  return {
    question: q,
    terms: expanded.terms,
    required: expanded.required,
    concepts: expanded.concepts,
    variants: [...new Set(variants.filter(Boolean))],
    entities: { student },
    filters: {}
  }
}
