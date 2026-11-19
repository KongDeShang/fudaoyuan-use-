import { describe, it, expect } from 'vitest'
import {
  absentDaysInMonth, attCovers, attRecordsOf, attStartDate, attEndDate, bulkTypeSummary
} from '../src/renderer/src/utils/attendanceFields.js'

/**
 * 考勤区间判定（评审 2.3）。
 *
 * 这两条谓词原先长在 Attendance.vue 的模板调用里 —— 每一格跑一次，每次 find 全表。
 * 抽出来之后边界（单日、跨天、节次缺省）终于能单测：那几处最容易写错，
 * 而写错的后果是"格子上显示成别的天的记录"，肉眼很难发现。
 */

const rec = (over = {}) => ({ id: 'a1', studentId: 's1', type: '缺勤', startDate: '2026-03-02', ...over })

describe('attCovers：区间闭合', () => {
  it('单日记录只覆盖自己那天', () => {
    const r = rec()
    expect(attCovers(r, '2026-03-02', 1)).toBe(true)
    expect(attCovers(r, '2026-03-03', 1)).toBe(false)
    expect(attCovers(r, '2026-03-01', 1)).toBe(false)
  })

  it('跨天请假覆盖中间每一天（含两端）', () => {
    const r = rec({ startDate: '2026-03-02', endDate: '2026-03-04' })
    for (const d of ['2026-03-02', '2026-03-03', '2026-03-04']) {
      expect(attCovers(r, d, 1), d).toBe(true)
    }
    expect(attCovers(r, '2026-03-05', 1)).toBe(false)
  })

  it('节次区间：跨节覆盖中间节次，缺省节次覆盖全部节次', () => {
    const span = rec({ startPeriod: 2, endPeriod: 4 })
    expect(attCovers(span, '2026-03-02', 1)).toBe(false)
    expect(attCovers(span, '2026-03-02', 2)).toBe(true)
    expect(attCovers(span, '2026-03-02', 3)).toBe(true)
    expect(attCovers(span, '2026-03-02', 4)).toBe(true)
    expect(attCovers(span, '2026-03-02', 5)).toBe(false)
    // 没写节次 = 整天（-1 ~ 999），开头到结尾每一节都算
    const wholeDay = rec()
    expect(attCovers(wholeDay, '2026-03-02', 1)).toBe(true)
    expect(attCovers(wholeDay, '2026-03-02', 8)).toBe(true)
  })

  it('旧 schema（date / period）照样认', () => {
    const old = { studentId: 's1', status: '请假', date: '2026-03-02', period: 3 }
    expect(attStartDate(old)).toBe('2026-03-02')
    expect(attEndDate(old)).toBe('2026-03-02')
    expect(attCovers(old, '2026-03-02', 3)).toBe(true)
    expect(attCovers(old, '2026-03-02', 2)).toBe(false)
  })

  it('空记录一律 false（不抛）', () => {
    expect(attCovers(null, '2026-03-02', 1)).toBe(false)
    expect(attCovers(undefined, '2026-03-02', 1)).toBe(false)
  })
})

describe('attRecordsOf：渲染路径上的预筛', () => {
  const all = [
    rec({ id: 'a1', studentId: 's1' }),
    rec({ id: 'a2', studentId: 's2' }),
    rec({ id: 'a3', studentId: 's1', startDate: '2026-03-09' })
  ]

  it('只留这个学生的记录', () => {
    expect(attRecordsOf(all, 's1').map(a => a.id)).toEqual(['a1', 'a3'])
    expect(attRecordsOf(all, 's2').map(a => a.id)).toEqual(['a2'])
  })

  it('没选学生 → 空数组（页面还没选人时不该显示任何格子记录）', () => {
    expect(attRecordsOf(all, '')).toEqual([])
    expect(attRecordsOf(all, null)).toEqual([])
  })

  it('非数组输入不抛', () => {
    expect(attRecordsOf(null, 's1')).toEqual([])
    expect(attRecordsOf(undefined, 's1')).toEqual([])
  })

  it('预筛 + attCovers 与"原谓词"结果一致（抽出来不许换口径）', () => {
    // 原谓词：a.studentId === id && 区间包含。预筛把前半句提到前面，后半句不变。
    const byHand = all.filter(a => a.studentId === 's1' && attCovers(a, '2026-03-02', 1))
    const viaHelpers = attRecordsOf(all, 's1').filter(a => attCovers(a, '2026-03-02', 1))
    expect(viaHelpers.map(a => a.id)).toEqual(byHand.map(a => a.id))
  })
})

describe('absentDaysInMonth：按天不按条', () => {
  it('跨天缺勤按天数去重，只数当月日期', () => {
    const records = [
      { id: 'a1', type: '缺勤', startDate: '2026-03-02', endDate: '2026-03-05' },
      { id: 'a2', type: '缺勤', startDate: '2026-03-04', endDate: '2026-03-04' }, // 与 a1 重叠
      { id: 'a3', type: '缺勤', startDate: '2026-02-28', endDate: '2026-03-01' }, // 跨月，只算 3 月 1 日
      { id: 'a4', type: '请假', startDate: '2026-03-06', endDate: '2026-03-10' }  // 请假不算缺勤
    ]
    // 3/1、3/2、3/3、3/4、3/5 = 5 天
    expect(absentDaysInMonth(records, '2026-03')).toBe(5)
    expect(absentDaysInMonth(records, '2026-02')).toBe(1)
  })

  it('旧 schema（status/date）与脏数据都不抛', () => {
    expect(absentDaysInMonth([
      { id: 'x', status: '缺勤', date: '2026-03-01' }
    ], '2026-03')).toBe(1)
    expect(absentDaysInMonth([{ id: 'y', type: '缺勤', startDate: 'not-a-date' }], '2026-03')).toBe(0)
    expect(absentDaysInMonth(null, '2026-03')).toBe(0)
  })
})

/** 「最后一厘米」批次 4.2：批量登记完成回显按类型分桶。 */
describe('bulkTypeSummary：批量登记回显', () => {
  it('按类型分桶计数，顺序即出现顺序', () => {
    expect(bulkTypeSummary([
      { type: '请假' }, { type: '请假' }, { type: '缺勤' }
    ])).toBe('请假 2、缺勤 1')
  })

  it('单一类型只报一条', () => {
    expect(bulkTypeSummary([{ type: '请假' }, { type: '请假' }])).toBe('请假 2')
  })

  it('旧 schema 回退 status；空/脏输入不抛', () => {
    expect(bulkTypeSummary([{ status: '缺勤' }, { type: '迟到' }])).toBe('缺勤 1、迟到 1')
    expect(bulkTypeSummary([])).toBe('')
    expect(bulkTypeSummary(null)).toBe('')
  })
})
