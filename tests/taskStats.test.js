import { describe, it, expect } from 'vitest'
import {
  isTaskOverdue,
  taskOverview,
  overdueDays,
  TASK_DONE
} from '../src/renderer/src/utils/taskStats.js'
import { toDateStr } from '../src/renderer/src/utils/dates.js'

/** 相对今天的日期字符串，让用例不随运行日期漂移 */
function day(n) {
  const d = new Date(toDateStr())
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

const task = (o) => ({ title: 't', status: 'todo', priority: 'P2', dueDate: '', ...o })

describe('任务逾期判定', () => {
  it('未完成 + 截止日已过 → 逾期', () => {
    expect(isTaskOverdue(task({ dueDate: day(-1) }))).toBe(true)
    expect(isTaskOverdue(task({ status: 'doing', dueDate: day(-30) }))).toBe(true)
  })

  it('已完成的不算逾期，即使日期早就过了', () => {
    expect(isTaskOverdue(task({ status: TASK_DONE, dueDate: day(-30) }))).toBe(false)
  })

  it('截止日就是今天 → 不算逾期（差一天就是差一天）', () => {
    expect(isTaskOverdue(task({ dueDate: day(0) }))).toBe(false)
  })

  it('没有截止日 / 不是对象 → 不逾期，也不抛', () => {
    expect(isTaskOverdue(task({ dueDate: '' }))).toBe(false)
    expect(isTaskOverdue(null)).toBe(false)
    expect(isTaskOverdue(undefined)).toBe(false)
    expect(isTaskOverdue({})).toBe(false)
  })

  it('逾期天数：截止日在过去时为正值', () => {
    expect(overdueDays(task({ dueDate: day(-3) }))).toBeGreaterThanOrEqual(2)
    expect(overdueDays({})).toBe(0)
  })
})

describe('任务总览', () => {
  const list = [
    task({ status: 'todo', dueDate: day(-1), priority: 'P0' }),
    task({ status: 'todo', dueDate: day(3), priority: 'P1' }),
    task({ status: 'doing', dueDate: day(-5), priority: 'P2' }),
    task({ status: 'done', dueDate: day(-9), priority: 'P0' }),
    task({ status: 'done', dueDate: '', priority: 'P3' })
  ]

  it('按状态计数', () => {
    const o = taskOverview(list)
    expect(o.total).toBe(5)
    expect(o.todo).toBe(2)
    expect(o.doing).toBe(1)
    expect(o.done).toBe(2)
  })

  it('逾期里已完成的那条不算', () => {
    expect(taskOverview(list).overdue).toBe(2) // 第 1 条和第 3 条
  })

  it('「其中高优先级」是逾期的子集，不是全表的高优先级', () => {
    // 全表 P0/P1 有三条（含一条已完成的），但逾期里只有第一条是 P0
    expect(taskOverview(list).overdueHigh).toBe(1)
    expect(taskOverview(list).overdueHigh).toBeLessThanOrEqual(taskOverview(list).overdue)
  })

  it('空表 / 非数组 → 全 0，不 NaN', () => {
    for (const input of [[], null, undefined, 'x']) {
      const o = taskOverview(input)
      expect(o).toEqual({ total: 0, todo: 0, doing: 0, done: 0, overdue: 0, overdueHigh: 0 })
    }
  })
})

describe('逾期用的是字符串比大小，不是 Date 比大小', () => {
  /**
   * 这一组锁的是**结论本身**，不是"哪个函数被调用"。
   *
   * 改成 `new Date(dueDate) < new Date(today())` 会让下面第一条翻过来 ——
   * `new Date('2026-10-02')` 按 **UTC** 解析，在东八区是当天 08:00、在西五区
   * 是**前一天 19:00**，同一个截止日在不同时区判成不同的天。
   * 页面（Tasks.vue / useDashboard.js）一直用的是字符串，AI 曾经用的是 Date，
   * 两边对同一批任务给出过不同的逾期条数。
   */
  it('非零填充的日期串按"不逾期"处理 —— 已知的坏行为，锁住是为了让它显形', () => {
    // ⚠️ 年份必须取**今年**。字符串比较是逐字符的，年份那四位先分胜负 ——
    // 写死 '2020/1/1' 的话比的是 2020 < 2026，跟斜杠没关系，测的就不是这件事了。
    // 双方年份相同，才轮到第 5 个字符：'/' (0x2F) 大于 '-' (0x2D)，
    // 于是任何 `YYYY/M/D` 都排在 `YYYY-MM-DD` 之后 → 永远判成不逾期。
    const y = toDateStr().slice(0, 4)
    expect(isTaskOverdue(task({ dueDate: `${y}/1/1` }))).toBe(false)
    expect(isTaskOverdue(task({ dueDate: `${y}-01-01` }))).toBe(true)
    expect(isTaskOverdue(task({ dueDate: '2999-12-31' }))).toBe(false)
  })
})
