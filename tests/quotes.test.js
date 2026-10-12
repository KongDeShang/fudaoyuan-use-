// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { QUOTES, quoteOf } from '../src/renderer/src/utils/quotes.js'

/**
 * 每日一句（2.3.2）：工作台顶部按日期轮换的名人名言。
 * 约束：同一天固定同一句（可复现）、跨天自动换、不联网；
 * 内容贴合育人定位（不出现泛泛的励志鸡汤）。
 */

describe('名言库', () => {
  it('数量足够轮换（≥ 20 条）且每条都有出处', () => {
    expect(QUOTES.length).toBeGreaterThanOrEqual(20)
    for (const q of QUOTES) {
      expect(q.text.length).toBeGreaterThan(4)
      expect(String(q.by).length).toBeGreaterThan(0)
    }
  })

  it('内容贴合育人/辅导员定位（抽检关键主题词）', () => {
    const joined = QUOTES.map(q => q.text + q.by).join('、')
    for (const kw of ['教育', '学生', '爱', '引路', '育人', '师']) {
      expect(joined).toContain(kw)
    }
  })
})

describe('quoteOf（按日期轮换）', () => {
  it('同一天固定同一句（可复现，无随机）', () => {
    const a = quoteOf(new Date(2026, 9, 12))
    const b = quoteOf(new Date(2026, 9, 12))
    expect(a).toEqual(b)
  })

  it('跨天会换句（相邻两天不同）', () => {
    const a = quoteOf(new Date(2026, 9, 12))
    const b = quoteOf(new Date(2026, 9, 13))
    // 库足够长时相邻两天必不同（% 不撞）
    if (QUOTES.length > 2) expect(a.text).not.toBe(b.text)
  })

  it('返回的永远是库里的合法条目', () => {
    const q = quoteOf(new Date(2026, 0, 1))
    expect(QUOTES).toContainEqual(q)
  })

  it('非法日期回退到今天（不抛错）', () => {
    const q = quoteOf(new Date('not-a-date'))
    expect(q).toBeTruthy()
  })
})
