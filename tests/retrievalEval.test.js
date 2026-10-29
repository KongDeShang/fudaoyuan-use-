import { describe, expect, it } from 'vitest'
import { buildPolicyCorpus, buildTokenIndex, searchPolicy } from '../src/renderer/src/utils/ai/policyIndex.js'
import { POLICY_STORE, GOLDEN } from './fixtures/retrievalGolden.mjs'

/**
 * P3-2-6 · 检索评测基线（BM25 侧，黄金集扩充版）。
 *
 * embedding 上不上，看它能否在 recall@3 / MRR 上显著超过 BM25 基线
 * （≥15–20 个百分点才值得那 ~25MB；决策预研见 docs/audits/2026-10-30-embedding-decision-preresearch.md）。
 */

function runEval(corpus, index, k = 3) {
  let hit = 0
  let reciprocalSum = 0
  const misses = []
  for (const g of GOLDEN) {
    const top = searchPolicy(corpus, index, g.query, k).map((c) => c.id)
    const rank = top.indexOf(g.expect)
    if (rank >= 0) {
      hit += 1
      reciprocalSum += 1 / (rank + 1)
    } else {
      misses.push(g.query)
    }
  }
  return {
    recall: hit / GOLDEN.length,
    mrr: reciprocalSum / GOLDEN.length,
    hits: hit,
    total: GOLDEN.length,
    misses
  }
}

describe('检索评测基线（BM25 · 黄金集 200+ 条）', () => {
  it('recall@3 ≥ 0.8 且 MRR ≥ 0.7', () => {
    const corpus = buildPolicyCorpus(POLICY_STORE)
    const index = buildTokenIndex(corpus)
    const r = runEval(corpus, index)
    expect(r.recall, `misses: ${r.misses.join('、')}`).toBeGreaterThanOrEqual(0.8)
    expect(r.mrr, `misses: ${r.misses.join('、')}`).toBeGreaterThanOrEqual(0.7)
  })

  it('真实语料注入后仍与黄金集同源（fixture 可扩展但门禁不变）', () => {
    expect(GOLDEN.length).toBeGreaterThanOrEqual(200)
    expect(new Set(GOLDEN.map(g => g.query)).size).toBe(GOLDEN.length)
    for (const g of GOLDEN) {
      expect(g.query && g.expect, '黄金集条目必须含 query/expect').toBeTruthy()
    }
  })
})
