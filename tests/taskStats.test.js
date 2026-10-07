import { describe, it, expect } from 'vitest'
import {
  TASK_OVERDUE,
  isTaskOverdue,
  matchesTaskFilter,
  memoOnDay,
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

/**
 * 「这条备忘录上不上这一天」。
 *
 * 原先日历上写的是 `t.dueDate === dateStr`：一条备忘录**只在截止日那天**
 * 露一次面，那天没翻开日历就再也见不到它 —— 逾期之后反而不出现，
 * 而那正是最该被看见的时候。
 *
 * 这里用**固定日期**（不跟今天走）而不是上面的 day(n)：口径是
 * "截止日 → 今天"这一段，跟"今天是几号"要能分开测。
 */
describe('备忘录在日历上的那一天（memoOnDay）', () => {
  const TODAY = '2026-10-08'
  const memo = (o) => task({ dueDate: '2026-10-05', ...o })

  it('截止日当天：出现', () => {
    expect(memoOnDay(memo(), '2026-10-05', TODAY)).toBe(true)
  })

  it('逾期未完成：从截止日一直挂到今天', () => {
    for (const d of ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08']) {
      expect(memoOnDay(memo(), d, TODAY), d).toBe(true)
    }
  })

  it('不往将来铺：明天及以后不再挂着它', () => {
    // 字面上 `dueDate <= 当天` 也包含将来的每一天，那样月底每格里都堆着月初这几条
    expect(memoOnDay(memo(), '2026-10-09', TODAY)).toBe(false)
    expect(memoOnDay(memo(), '2026-10-31', TODAY)).toBe(false)
  })

  it('还没到截止日：不出现', () => {
    expect(memoOnDay(memo(), '2026-10-04', TODAY)).toBe(false)
  })

  it('将来的截止日只在自己那一天出现', () => {
    const later = memo({ dueDate: '2026-10-20' })
    expect(memoOnDay(later, '2026-10-08', TODAY)).toBe(false)
    expect(memoOnDay(later, '2026-10-20', TODAY)).toBe(true)
  })

  it('做完的就不再挂了，哪怕截止日早过了', () => {
    expect(memoOnDay(memo({ status: TASK_DONE }), '2026-10-05', TODAY)).toBe(false)
    expect(memoOnDay(memo({ status: TASK_DONE }), '2026-10-08', TODAY)).toBe(false)
  })

  it('没有截止日 / 空日期 / 非对象 → 不上日历，也不抛', () => {
    expect(memoOnDay(memo({ dueDate: '' }), '2026-10-08', TODAY)).toBe(false)
    expect(memoOnDay(memo(), '', TODAY)).toBe(false)
    expect(memoOnDay(null, '2026-10-08', TODAY)).toBe(false)
    expect(memoOnDay(undefined, '2026-10-08', TODAY)).toBe(false)
  })

  it('今天就是截止日：只有这一天（不再是"往后每天都出现"）', () => {
    const due = memo({ dueDate: TODAY })
    expect(memoOnDay(due, TODAY, TODAY)).toBe(true)
    expect(memoOnDay(due, '2026-10-09', TODAY)).toBe(false)
  })
})

/**
 * 四张统计卡（待办 / 进行中 / 已完成 / 逾期）点下去筛出来的那一条。
 *
 * 逾期**不是第四个状态**：它是"未完成 + 过了日子"，与 status 是两个维度。
 * 所以 `overdue` 不是 `status === 'overdue'` 能筛出来的。
 */
describe('统计卡筛选（matchesTaskFilter）', () => {
  it('空 key = 不筛，全部通过', () => {
    expect(matchesTaskFilter(task(), '')).toBe(true)
    expect(matchesTaskFilter(task(), null)).toBe(true)
    expect(matchesTaskFilter(task(), undefined)).toBe(true)
  })

  it('状态键直接比字段值', () => {
    expect(matchesTaskFilter(task({ status: 'todo' }), 'todo')).toBe(true)
    expect(matchesTaskFilter(task({ status: 'done' }), 'todo')).toBe(false)
  })

  it('逾期键走 isTaskOverdue —— 与卡片上的数字同源', () => {
    // 卡上写「逾期 3」、点进去只筛出 2 条，用户会先怀疑数据坏了
    const overdue = task({ status: 'todo', dueDate: '2020-01-01' })
    expect(matchesTaskFilter(overdue, TASK_OVERDUE)).toBe(true)
    expect(matchesTaskFilter(task({ status: 'done', dueDate: '2020-01-01' }), TASK_OVERDUE)).toBe(false)
    expect(matchesTaskFilter(task({ dueDate: '2999-01-01' }), TASK_OVERDUE)).toBe(false)
  })

  it('「逾期」与「待办」可以同时命中一条（两个维度的筛，不是互斥的四个状态）', () => {
    const t = task({ status: 'todo', dueDate: '2020-01-01' })
    expect(matchesTaskFilter(t, 'todo')).toBe(true)
    expect(matchesTaskFilter(t, TASK_OVERDUE)).toBe(true)
  })

  it('不是对象 → 不通过（除空 key 外）', () => {
    expect(matchesTaskFilter(null, 'todo')).toBe(false)
    expect(matchesTaskFilter(undefined, TASK_OVERDUE)).toBe(false)
  })

  it('筛出来的条数与卡片上的数字对得上（同一批数据）', () => {
    const list = [
      task({ status: 'todo', dueDate: day(-1) }),
      task({ status: 'todo', dueDate: day(3) }),
      task({ status: 'doing', dueDate: day(-5) }),
      task({ status: 'done', dueDate: day(-9) })
    ]
    const o = taskOverview(list)
    expect(list.filter(t => matchesTaskFilter(t, TASK_OVERDUE))).toHaveLength(o.overdue)
    expect(list.filter(t => matchesTaskFilter(t, 'todo'))).toHaveLength(o.todo)
    expect(list.filter(t => matchesTaskFilter(t, 'doing'))).toHaveLength(o.doing)
    expect(list.filter(t => matchesTaskFilter(t, 'done'))).toHaveLength(o.done)
  })
})
