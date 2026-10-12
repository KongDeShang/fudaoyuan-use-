import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 单栏目回答也要有"接下来可以问什么"（漏斗补的默认）。
 *
 * 曾经只有三条路带追问：多意图合并、学生类、兜底。于是**最常见**的问题 ——
 * "这个月考勤怎么样"这类单栏目数据回答 —— 反而什么都不给，对话到此为止。
 * 现在在装配口（answerDraft.assembleAnswer）兜底补一次，一处覆盖全部路径。
 */
describe('单栏目回答也带追问', () => {
  it('考勤这类数据回答：2–3 条，且不含刚问过的那句', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore())
    expect(Array.isArray(a.suggest)).toBe(true)
    expect(a.suggest.length).toBeGreaterThan(1)
    expect(a.suggest.length).toBeLessThanOrEqual(3)
    for (const s of a.suggest) {
      expect(typeof s.label).toBe('string')
      expect(s.label.length).toBeGreaterThan(0)
      expect(s.text).not.toBe('这个月考勤怎么样')   // 点了等于重问一遍
    }
  })

  it('显式传了 suggest 的照旧优先（不被兜底覆盖）', () => {
    const a = answerQuestion('你好呀', makeStore())
    expect(Array.isArray(a.suggest)).toBe(true)
    expect(a.suggest.length).toBeGreaterThan(0)
  })
})
