import { describe, it, expect } from 'vitest'
import { buildProactiveSuggestions, dismissSuggestion } from '../src/renderer/src/utils/ai/proactiveSuggest.js'
import { makeStore, emptyStore } from './fixtures/aiStore.js'

describe('主动建议（0 模型）', () => {
  it('空库不产生建议', () => {
    expect(buildProactiveSuggestions(emptyStore())).toEqual([])
  })

  it('有预警时最多取 3 条，按严重度排序', () => {
    const items = buildProactiveSuggestions(makeStore())
    expect(items.length).toBeGreaterThan(0)
    expect(items.length).toBeLessThanOrEqual(3)
    const rank = { critical: 0, warning: 1, info: 2 }
    for (let i = 1; i < items.length; i += 1) {
      expect(rank[items[i - 1].severity]).toBeLessThanOrEqual(rank[items[i].severity])
    }
    for (const it of items) {
      expect(it.id).toBeTruthy()
      expect(it.title).toContain(it.studentName)
      expect(it.detail).toBeTruthy()
      expect(it.ask).toContain(it.studentName)
    }
  })

  it('同一学生只占一条，避免三张卡都在说同一个人', () => {
    const items = buildProactiveSuggestions(makeStore())
    const names = items.map(x => x.studentName)
    expect(new Set(names).size).toBe(names.length)
  })

  it('已关闭的建议不再出现', () => {
    const first = buildProactiveSuggestions(makeStore())[0]
    const items = buildProactiveSuggestions(makeStore(), { dismissed: [first.id] })
    expect(items.some(x => x.id === first.id)).toBe(false)
  })

  it('关闭入口只追加 id 并保留上限', () => {
    const list = dismissSuggestion(Array.from({ length: 120 }, (_, i) => `id-${i}`), 'new-id')
    expect(list).toContain('new-id')
    expect(list.length).toBe(100)
    expect(list).not.toContain('id-0')
  })
})
