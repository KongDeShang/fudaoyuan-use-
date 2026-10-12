import { describe, it, expect } from 'vitest'
import {
  toDateStr, toMonthStr, addDays, weekOfDate, weekRangeOf, isOverdue
} from '../src/renderer/src/utils/dates.js'
import { toNum, creditOf, isPassing, scoreRatio, isExcellent, aggregateRates, scoreToGpa, examOrder } from '../src/renderer/src/utils/scoreStats.js'

/**
 * 日期与成绩统计的**恶意输入**属性测试（深度测试·第二层）。
 *
 * 这两处是"算错了也没人当场发现"的典型：日期错了表现为筛选少几条、
 * 统计错了表现为"平均分看起来有点怪"。而它们的输入来自**导入的表格**，
 * 什么形状都可能有（2026/10/5、空串、纯空格、负数、字符串数字）。
 *
 * 断言挑的都是各自契约里最硬的一条：
 *   · 日期函数：**不得产出 NaN**（NaN-NaN-NaN 会一路渗进筛选与展示）；
 *   · 统计函数：promise 了数字的地方**不得返回 NaN**。
 */

const NASTY = [null, undefined, '', '   ', 'abc', '2026-13-01', '2026-2-3', '2026/10/05',
  '2026-10-03T12:00:00.000Z', 0, -1, 1e15, NaN, Infinity, {}, [], true]

describe('日期函数：不抛，也不产出 NaN', () => {
  it('toDateStr / toMonthStr 对任何输入都给得出字符串', () => {
    for (const v of NASTY) {
      const d = toDateStr(v)
      const m = toMonthStr(v)
      expect(typeof d, 'toDateStr(' + String(v) + ')').toBe('string')
      expect(d, 'toDateStr(' + String(v) + ') 产出了 NaN').not.toContain('NaN')
      expect(m, 'toMonthStr(' + String(v) + ') 产出了 NaN').not.toContain('NaN')
    }
  })

  it('addDays：跨月 / 跨年 / 负数 / 大数都要算对', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
    expect(addDays('2026-10-03', 0)).toBe('2026-10-03')
    for (const [d, n] of [['2026-10-03', 4000], ['2026-10-03', -400], ['2026-02-28', 1]]) {
      expect(addDays(d, n)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  it('addDays 对畸形输入：给得出字符串、不产出 NaN', () => {
    for (const v of [null, undefined, '', 'abc', '2026/10/05']) {
      const out = addDays(v, 1)
      expect(typeof out, String(v)).toBe('string')
      expect(out, String(v)).not.toContain('NaN')
    }
  })

  it('isOverdue：空值一律不算逾期（"没填截止日"不是"逾期"）', () => {
    for (const v of [null, undefined, '', '   ', 'abc']) {
      expect(isOverdue(v), String(v)).toBe(false)
    }
    expect(isOverdue(addDays(toDateStr(), -1))).toBe(true)
    expect(isOverdue(addDays(toDateStr(), 1))).toBe(false)
  })

  it('weekOfDate / weekRangeOf 对畸形输入不产出 NaN', () => {
    for (const v of [null, '', 'abc', '2026-10-03']) {
      expect(() => weekOfDate(v, '2026-09-01')).not.toThrow()
      expect(JSON.stringify(weekRangeOf(v))).not.toContain('NaN')
    }
  })
})

describe('成绩统计：promise 数字的地方不许是 NaN', () => {
  it('toNum：空 / 非数字一律 NaN（调用方据此判"没填"），字符串数字要认', () => {
    expect(toNum('78.5')).toBe(78.5)
    expect(toNum(' 78.5 ')).toBe(78.5)
    for (const v of [null, undefined, '', '   ', 'abc', {}, []]) {
      expect(Number.isNaN(toNum(v)), String(v)).toBe(true)
    }
  })

  it('creditOf：空的/负的/零/NaN 一律当 1（当 0 会把这条成绩从加权里踢出去）', () => {
    for (const v of [null, undefined, '', 0, -5, NaN, 'abc']) {
      expect(creditOf({ credit: v }), String(v)).toBe(1)
    }
    expect(creditOf({ credit: 3 })).toBe(3)
    expect(creditOf({ credit: '3' })).toBe(3)
  })

  it('scoreRatio：满分是 0 / 负数时不许除出 Infinity 或 NaN', () => {
    expect(scoreRatio({ score: 80 })).toBeCloseTo(0.8)
    for (const full of [0, -100, null, undefined, '', 'abc', NaN]) {
      const r = scoreRatio({ score: 80, fullScore: full })
      expect(Number.isFinite(r), 'fullScore=' + String(full) + ' → ' + r).toBe(true)
    }
  })

  it('isPassing / isExcellent：缺分数时是 null（三态），不是 false', () => {
    // "没填分数"与"不及格"必须分得开：前者不能算进不及格名单。
    // 契约就是 **null**（见 scoreStats 的注释），调用方一律写 `=== false` 才算不及格。
    expect(isPassing({ score: '' })).toBe(null)
    expect(isPassing({ score: 59 })).toBe(false)
    expect(isPassing({ score: 60 })).toBe(true)
    expect(isExcellent({ score: '' })).toBe(null)
  })

  it('aggregateRates：空数组与全空记录都不产出 NaN 或 Infinity', () => {
    const r = aggregateRates([])
    expect(JSON.stringify(r)).not.toContain('NaN')
    expect(JSON.stringify(r)).not.toContain('Infinity')
    const r2 = aggregateRates([{ score: '' }, { score: null }])
    expect(JSON.stringify(r2)).not.toContain('NaN')
    expect(JSON.stringify(r2)).not.toContain('Infinity')
  })

  it('scoreToGpa / examOrder 对怪输入不炸', () => {
    for (const v of [null, undefined, '', 'abc', -10, 1e6, NaN]) {
      expect(() => scoreToGpa(v)).not.toThrow()
      expect(() => examOrder(v)).not.toThrow()
    }
  })
})
