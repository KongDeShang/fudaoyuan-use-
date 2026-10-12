// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { QUOTES, quoteOf } from '../src/renderer/src/utils/quotes.js'

/**
 * 每日一句（2.3.4 清洗版）：工作台顶部按日期轮换的名人名言。
 * 约束：同一天固定同一句（可复现）、跨天自动换、不联网；
 * 内容贴合育人定位；不收佚名、无重复条目、条数 ≥ 300（一年基本不重复）。
 */

describe('名言库', () => {
  it('数量足够全年轮换（≥ 300 条）', () => {
    expect(QUOTES.length).toBeGreaterThanOrEqual(300)
  })

  it('每条都有出处，不收佚名', () => {
    for (const q of QUOTES) {
      expect(q.text.length).toBeGreaterThan(3)
      expect(String(q.by).length).toBeGreaterThan(0)
      expect(String(q.by)).not.toContain('佚名')
    }
  })

  it('无重复条目（同一句只出现一次）', () => {
    const texts = QUOTES.map(q => q.text)
    const seen = new Set()
    const dups = texts.filter(t => seen.has(t) ? true : (seen.add(t), false))
    expect(dups).toEqual([])
  })

  it('内容贴合育人/辅导员定位（抽检关键主题词）', () => {
    const joined = QUOTES.map(q => q.text + q.by).join('、')
    for (const kw of ['教育', '学生', '爱', '育人', '师']) {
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
    if (QUOTES.length > 2) expect(a.text).not.toBe(b.text)
  })

  it('一年内基本不重复（抽查 60 个连续日期的句子去重率）', () => {
    const texts = []
    for (let i = 0; i < 60; i++) {
      texts.push(quoteOf(new Date(2026, 0, 1 + i)).text)
    }
    expect(new Set(texts).size).toBe(texts.length)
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
