import { describe, it, expect } from 'vitest'
import { talkStats, isFollowUpOverdue, followUpOverdueDays } from '../src/renderer/src/utils/talksStats.js'

/**
 * 谈心谈话顶部那五个数（审查 C6）。
 *
 * 毛病出在**范围**上：这五个数原先各自读未经筛选的 store.talks，页面上的
 * 班级 / 方式 / 关键词 / 日期区间只作用在下面的卡片上。筛到一个班之后，
 * 卡片只剩一个班，顶上还写着全年级的总数 —— 同一屏两个口径。
 *
 * 所以这里钉两件事：
 *   ① 五个数只认"你传进来的那份记录"（换一份子集，数字就跟着换）；
 *   ② 逾期判定按日期算，不看"现在几点"（同一个日期永远只可能差整数天）。
 *
 * 时间一律由调用方注入（todayStr），否则"本月""逾期几天"这种断言会随
 * 跑测试的那一天飘。
 */

/** 够用的谈话记录 */
function talk(over = {}) {
  return { id: 't', date: '2026-10-05', studentName: '张伟', followUp: false, ...over }
}

const TODAY = '2026-10-06'

describe('C6 talkStats —— 传哪份就数哪份', () => {
  it('五个数与传入的数组一一对应', () => {
    const list = [
      talk({ id: 'a', studentName: '张伟' }),
      talk({ id: 'b', studentName: '李娜', date: '2026-09-30' }),
      talk({ id: 'c', studentName: '张伟', followUp: true, followUpDate: '2026-10-01' }),
      talk({ id: 'd', studentName: '王强', followUp: true, followUpDate: '2026-09-01' })
    ]
    expect(talkStats(list, TODAY)).toEqual({
      total: 4,
      month: 3,          // 三条 date 都是 10-05（b 是 9-30，不在本月）
      followUp: 2,       // c、d 需回访未完成
      overdue: 2,        // c 回访日 10-01、d 是 09-01，都早于今天 10-06
      students: 3        // 张伟两条算一人
    })
  })

  it('同一份数据的子集算出来的数一定更小或相等（这就是"跟着筛选走"）', () => {
    const all = [
      talk({ id: 'a', studentName: '张伟' }),
      talk({ id: 'b', studentName: '李娜' }),
      talk({ id: 'c', studentName: '王强' })
    ]
    const oneClass = all.filter(t => t.studentName !== '王强')   // 模拟"筛到某个班"
    const full = talkStats(all, TODAY)
    const scoped = talkStats(oneClass, TODAY)
    expect(full.total).toBe(3)
    expect(scoped.total).toBe(2)
    expect(scoped.students).toBe(2)
    // 关键：函数不认识 store，谁传进来就数谁 —— 不会偷偷去读全量
    expect(scoped.total).not.toBe(full.total)
  })

  it('列表为空 / 传了非数组 → 五个 0（不是 NaN，也不是报错）', () => {
    for (const list of [[], null, undefined, {}, 'talks']) {
      expect(talkStats(list, TODAY)).toEqual({ total: 0, month: 0, followUp: 0, overdue: 0, students: 0 })
    }
  })

  it('「本月」按自然月前缀比，跨年也认得出', () => {
    const list = [
      talk({ id: 'a', date: '2026-10-01' }),
      talk({ id: 'b', date: '2026-10-31' }),
      talk({ id: 'c', date: '2026-11-01' }),
      talk({ id: 'd', date: '2025-10-15' }),
      talk({ id: 'e', date: '' }),
      talk({ id: 'f', date: undefined })   // 根本没有 date 字段
    ]
    expect(talkStats(list, '2026-10-06').month).toBe(2)
    // 跨到 11 月：'2026-11-01' 那条进来，10 月的两条出去 —— 年份没被吞掉
    expect(talkStats(list, '2026-11-02').month).toBe(1)
  })

  it('「待回访」= 需回访且未完成；已完成的不算、没标记需回访的也不算', () => {
    const list = [
      talk({ id: 'a', followUp: true, followUpDone: false }),
      talk({ id: 'b', followUp: true, followUpDone: true }),
      talk({ id: 'c', followUp: false, followUpDone: false }),
      talk({ id: 'd' })
    ]
    expect(talkStats(list, TODAY).followUp).toBe(1)
  })

  it('「覆盖学生」按姓名去重，没有姓名的记录不算一个学生', () => {
    const list = [
      talk({ id: 'a', studentName: '张伟' }),
      talk({ id: 'b', studentName: '张伟' }),
      talk({ id: 'c', studentName: '' }),
      talk({ id: 'd' }),
      talk({ id: 'e', studentName: '李娜' })
    ]
    expect(talkStats(list, TODAY).students).toBe(2)
  })

  it('不修改传进来的数组（页面上那份还是要用的）', () => {
    const list = [talk({ id: 'a' }), talk({ id: 'b' })]
    const before = list.map(t => t.id)
    talkStats(list, TODAY)
    expect(list.map(t => t.id)).toEqual(before)
  })
})

describe('C6 逾期判定 —— 按日期，不按"现在几点"', () => {
  it('到期当天不算逾期（当天还要回访，别一早就变红）', () => {
    const t = talk({ followUp: true, followUpDate: '2026-10-06' })
    expect(isFollowUpOverdue(t, TODAY)).toBe(false)
    expect(followUpOverdueDays(t, TODAY)).toBe(0)
  })

  it('过了一天就是逾期 1 天，跨月跨年都按真实天数', () => {
    expect(followUpOverdueDays(talk({ followUpDate: '2026-10-05' }), TODAY)).toBe(1)
    expect(followUpOverdueDays(talk({ followUpDate: '2026-09-30' }), TODAY)).toBe(6)
    expect(followUpOverdueDays(talk({ followUpDate: '2025-10-06' }), TODAY)).toBe(365)
  })

  it('回访日期在未来 / 没填日期 / 记录为空 → 都不算逾期、都返回 0 天', () => {
    expect(isFollowUpOverdue(talk({ followUp: true, followUpDate: '2026-10-20' }), TODAY)).toBe(false)
    expect(isFollowUpOverdue(talk({ followUp: true }), TODAY)).toBe(false)
    expect(isFollowUpOverdue(null, TODAY)).toBe(false)
    expect(followUpOverdueDays(talk({ followUpDate: '2026-10-20' }), TODAY)).toBe(0)
    expect(followUpOverdueDays(talk({}), TODAY)).toBe(0)
    expect(followUpOverdueDays(null, TODAY)).toBe(0)
  })

  it('没标「需回访」的、以及已回访完的，日期过了也不算逾期', () => {
    expect(isFollowUpOverdue(talk({ followUp: false, followUpDate: '2026-09-01' }), TODAY)).toBe(false)
    expect(isFollowUpOverdue(talk({ followUp: true, followUpDone: true, followUpDate: '2026-09-01' }), TODAY)).toBe(false)
    // 已完成但日期已过 —— 逾期天数仍算得出来，只是没人会这么显示
    expect(followUpOverdueDays(talk({ followUpDate: '2026-09-01' }), TODAY)).toBe(35)
  })

  it('默认今天 = 系统当天（不传第二个参数时不会抛）', () => {
    expect(isFollowUpOverdue(talk({ followUp: true, followUpDate: '2000-01-01' }))).toBe(true)
    expect(followUpOverdueDays(talk({ followUpDate: '2000-01-01' }))).toBeGreaterThan(9000)
  })
})
