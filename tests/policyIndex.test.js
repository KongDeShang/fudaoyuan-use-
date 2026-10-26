import { describe, expect, it } from 'vitest'
import {
  buildPolicyCorpus, buildTokenIndex, searchPolicy, tokenize
} from '../src/renderer/src/utils/ai/policyIndex.js'

describe('政策/帮助语料索引（P3-2-1）', () => {
  const store = {
    policy: [
      { id: 'p1', title: '家庭经济困难学生认定办法', category: '资助', summary: 'A 等为特别困难', content: '家庭经济困难可申请助学金，按 A/B/C 三等认定。' },
      { id: 'p2', title: '评优评奖实施细则', category: '评优', summary: '综合测评前 30% 可参评', content: '学年综合测评成绩前 30% 的学生可申请评优。' }
    ]
  }

  it('tokenize：ASCII 词整体保留，中文按二元组切', () => {
    const tokens = tokenize('经济困难 A 等')
    expect(tokens).toContain('经济')
    expect(tokens).toContain('济困')
    expect(tokens).toContain('a')
  })

  it('buildPolicyCorpus：政策 + 使用指南都进语料，跳过已删除', () => {
    const corpus = buildPolicyCorpus({ policy: [...store.policy, { id: 'p3', title: '已删', deletedAt: '2026-01-01', content: 'x' }] })
    expect(corpus.some(c => c.source === 'policy')).toBe(true)
    expect(corpus.some(c => c.source === 'help')).toBe(true)
    expect(corpus.some(c => c.id === 'policy:p3')).toBe(false)
  })

  it('searchPolicy：同义近义能命中（经济困难 → 家庭经济困难认定办法）', () => {
    const corpus = buildPolicyCorpus(store)
    const index = buildTokenIndex(corpus)
    const hits = searchPolicy(corpus, index, '家庭经济困难学生怎么申请资助')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].id).toBe('policy:p1')
  })
})
