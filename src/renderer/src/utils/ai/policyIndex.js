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

import MiniSearch from 'minisearch'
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

/**
 * 建索引（OS-1）：MiniSearch 提供真正的 TF-IDF 排序、标题加权、前缀与轻微容错。
 * 分词仍用本文件的中文二元组规则（MiniSearch 不负责中文切词）。
 * @param {Array<any>} corpus
 */
export function buildTokenIndex(corpus) {
  const index = new MiniSearch({
    fields: ['title', 'text'],
    storeFields: ['id', 'source', 'title', 'text'],
    tokenize: (/** @type {string} */ text) => tokenize(text),
    processTerm: (/** @type {string} */ term) => term,
    searchOptions: {
      boost: { title: 3 },
      // 中文不靠前缀/编辑距离做宽容：短查询会补单字兜底，开 prefix 时
      // 单字 '资' 会命中 '资料'、'助' 会命中 '助手' —— 噪音远大于收益。
      prefix: false,
      fuzzy: false,
      combineWith: 'OR'
    }
  })
  index.addAll((Array.isArray(corpus) ? corpus : []).map((c) => ({
    id: String(c.id),
    source: c.source || '',
    title: String(c.title || ''),
    text: String(c.text || '')
  })))
  return index
}

/**
 * 检索政策/帮助语料。返回带 score 的 chunk（按相关度降序）。
 * 旧签名保留 corpus 参数，避免调用方全改。
 * @param {Array<any>} _corpus
 * @param {any} index buildTokenIndex 的返回值
 * @param {string} query
 * @param {number} [limit]
 */
export function searchPolicy(_corpus, index, query, limit = 8) {
  const q = String(query || '').trim()
  if (!q || !index || typeof index.search !== 'function') return []
  return index.search(q).slice(0, limit).map((/** @type {any} */ hit) => ({
    id: hit.id,
    source: hit.source,
    title: hit.title,
    text: hit.text,
    score: hit.score
  }))
}
