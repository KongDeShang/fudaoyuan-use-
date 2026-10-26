import { describe, expect, it } from 'vitest'
import { buildRetrievalQuery } from '../src/renderer/src/utils/ai/retrievalQuery.js'

describe('检索查询构造（P3-2-2）', () => {
  it('同义概念展开成多路查询变体，实体抽取正确', () => {
    const store = { students: [{ id: 's1', name: '张三' }] }
    const q = buildRetrievalQuery('张三 家庭经济困难 怎么申请资助', store)
    expect(q.entities.student).toBe('张三')
    expect(q.concepts.length).toBeGreaterThan(0)
    expect(q.variants.length).toBeGreaterThan(1)
    expect(q.variants[0]).toBe('张三 家庭经济困难 怎么申请资助')
  })

  it('空问题安全返回', () => {
    expect(buildRetrievalQuery('')).toMatchObject({ question: '', variants: [], terms: [], concepts: [] })
  })
})
