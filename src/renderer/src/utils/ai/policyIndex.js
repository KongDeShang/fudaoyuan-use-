/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 政策 / 帮助语料索引（P3-2-1）：把非敏感文本（政策、使用指南）建成可检索的
 * 词元倒排索引。这是混合检索里「BM25/精确词」那一侧；embedding 那一侧见后续
 * semanticRetriever。纯函数、零依赖、离线。
 */

import { HELP_SCENARIOS } from '../../content/help/scenarios'

/**
 * 中文词元化：ASCII 词整体保留，中文按相邻二元组切（无外部分词器的稳妥做法），
 * 短中文再补单字兜底。
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  const s = String(text || '').toLowerCase()
  const tokens = new Set()
  for (const m of s.matchAll(/[a-z0-9]+/g)) tokens.add(m[0])
  const cjk = s.replace(/[^\u4e00-\u9fff]/g, '')
  for (let i = 0; i < cjk.length - 1; i += 1) tokens.add(cjk.slice(i, i + 2))
  if (cjk.length <= 2) for (const ch of cjk) tokens.add(ch)
  return [...tokens]
}

/** @param {any} store */
export function buildPolicyCorpus(store) {
  const chunks = []
  const policy = Array.isArray(store?.policy) ? store.policy : []
  for (const p of policy) {
    if (!p || p.deletedAt) continue
    const text = [p.title, p.category, p.summary, p.content].filter(Boolean).join('\n')
    if (!text.trim()) continue
    chunks.push({ id: `policy:${p.id}`, source: 'policy', title: String(p.title || ''), text })
  }
  for (const h of HELP_SCENARIOS) {
    const text = [
      h.title, h.category, h.when, h.intro, h.result,
      ...(h.steps || []).map((/** @type {any} */ s) => s.text),
      ...(h.troubleshooting || []).flatMap((/** @type {any} */ t) => [t.symptom, t.action])
    ].filter(Boolean).join('\n')
    chunks.push({ id: `help:${h.id}`, source: 'help', title: String(h.title || ''), text })
  }
  return chunks
}

/** @param {Array<any>} corpus */
export function buildTokenIndex(corpus) {
  const index = new Map()
  for (const c of corpus) {
    for (const token of tokenize(c.text)) {
      if (!index.has(token)) index.set(token, new Set())
      index.get(token).add(c.id)
    }
  }
  return index
}

/**
 * 按词元重叠检索（BM25 的轻量近似，无 IDF）。返回带 score 的 chunk。
 * @param {Array<any>} corpus
 * @param {Map<string, Set<string>>} index
 * @param {string} query
 * @param {number} [limit]
 */
export function searchPolicy(corpus, index, query, limit = 8) {
  const qTokens = tokenize(query)
  if (!qTokens.length) return []
  const scores = new Map()
  for (const token of qTokens) {
    const docs = index.get(token)
    if (!docs) continue
    for (const id of docs) scores.set(id, (scores.get(id) || 0) + 1)
  }
  const byId = new Map(corpus.map((/** @type {any} */ c) => [c.id, c]))
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id, score]) => ({ ...byId.get(id), score }))
}
