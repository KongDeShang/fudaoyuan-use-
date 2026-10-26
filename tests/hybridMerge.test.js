import { describe, expect, it } from 'vitest'
import { cosineSimilarity, retrieveByVectors } from '../src/renderer/src/utils/ai/semanticRetriever.js'
import { reciprocalRankFusion, hybridSearch } from '../src/renderer/src/utils/ai/hybridMerge.js'
import { buildPolicyCorpus, buildTokenIndex } from '../src/renderer/src/utils/ai/policyIndex.js'

describe('语义检索 + 混合融合（P3-2-3）', () => {
  it('cosineSimilarity：同向为 1，正交为 0，负向为负', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1)
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0)
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1)
  })

  it('retrieveByVectors：按相似度 top-k', () => {
    const vectors = new Map([
      ['a', [1, 0, 0]],
      ['b', [0, 1, 0]],
      ['c', [1, 0, 0]]
    ])
    const hits = retrieveByVectors(vectors, [1, 0, 0], 2)
    expect(hits.map(h => h.id)).toEqual(['a', 'c'])
  })

  it('reciprocalRankFusion：两路并集，名次靠前的靠前', () => {
    const fused = reciprocalRankFusion([['a', 'b'], ['b', 'c']])
    expect(fused[0].id).toBe('b')
    expect(fused.map(f => f.id).sort()).toEqual(['a', 'b', 'c'])
  })

  it('hybridSearch：BM25 与向量都空时安全返回空', () => {
    const corpus = buildPolicyCorpus({ policy: [] })
    const index = buildTokenIndex(corpus)
    const result = hybridSearch({ corpus, index, vectors: new Map(), queryVector: [1], query: '资助' })
    expect(result).toEqual([])
  })
})
