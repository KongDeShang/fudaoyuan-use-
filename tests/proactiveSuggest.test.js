import { describe, it, expect } from 'vitest'
import { buildProactiveSuggestions, dismissSuggestion } from '../src/renderer/src/utils/ai/proactiveSuggest.js'
import { makeStore, emptyStore } from './fixtures/aiStore.js'
import { buildScope, scopedStoreForAi } from '../src/renderer/src/ai-core/classScope.js'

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

/**
 * 缺陷批 2 补漏（2026-11-18）：AI 面板「今天值得关注」建议卡必须读单班作用域。
 *
 * 面板以前直接 `buildProactiveSuggestions(store)`，班委端库里存在跨班数据时，
 * 外班学生会出现在建议卡里（点进去就是外班档案）。这里钉的是：同一个函数
 * 换成作用域 store 后，建议只来自绑定班 —— 函数本身不感知产品，过滤发生在读侧代理。
 */
describe('主动建议：读侧单班作用域', () => {
  it('作用域 store → 建议卡只来自绑定班，外班学生不进卡', () => {
    const store = makeStore({ settings: { cadreWorkspace: { name: '计算机1班' } } })
    const scoped = scopedStoreForAi(store, buildScope('计算机1班', store.students))
    const items = buildProactiveSuggestions(scoped)
    expect(items.length).toBeGreaterThan(0)
    const names = items.map(x => x.studentName).filter(Boolean)
    // 计算机1班只有张伟、丁一；李四、王芳是计算机2班
    for (const n of names) expect(['张伟', '丁一']).toContain(n)
    expect(names).not.toContain('李四')
    expect(names).not.toContain('王芳')
  })

  it('作用域为 null（辅导员端）→ 与改造前一致，两个班的数据都还在', () => {
    const store = makeStore()
    const scoped = scopedStoreForAi(store, null)
    expect(scoped).toBe(store)
    const names = buildProactiveSuggestions(scoped).map(x => x.studentName)
    expect(names.length).toBeGreaterThan(0)
  })
})
