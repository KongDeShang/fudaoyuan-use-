import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  relativeTime, toDateStr, toMonthStr, isOverdue, weekOfDate, weekRangeOf,
  semesterWeekInfo, uid, daysUntil
} from '../src/renderer/src/utils/dates.js'

/**
 * 日期工具。
 *
 * 这里的用例都围着两个"只在特定时刻才现形"的坑：
 *   · 本地时区 vs UTC：用过 toISOString().slice(0,10) 的话，东八区 00:00–08:00
 *     会把今天算成昨天（每月 1 号早上还会把本月算成上月），平时测不出来；
 *   · 未来时间与脏日期：相对时间只按"过去"写，未来时间差是负数会落进
 *     第一个分支显示「刚刚」，解析不了的时间会印出 `NaN年前`。
 */

/** 相对当前时间的某个偏移（毫秒） */
const ago = (ms) => new Date(Date.now() - ms)

const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('relativeTime', () => {
  /**
   * 把时钟钉死，别让「正好一天」的用例随机器负载抖。
   *
   * relativeTime 内部自己取 `Date.now()`，而用例里那句
   * `new Date(Date.now() + DAY)` 取的是**更早的那个时刻** —— 两者之间只要
   * 跨过一次毫秒跳动，差值就成了 `DAY - 1ms`，`Math.floor` 之后是 **23** 小时，
   * 用例报「expected '23小时后' to be '1天后'」。单独跑几乎必过（两次取时间
   * 落在同一毫秒里），并发跑整个测试套件时偶尔就红一次 —— 这类"看运气"的
   * 用例最费时间的地方在于：它会让人以为是自己刚改的东西坏了。
   */
  const FROZEN = new Date('2026-10-04T12:00:00').getTime()
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(FROZEN) })
  afterEach(() => { vi.useRealTimers() })

  it('过去的时间按粒度给中文（回归 A14 的方向后缀）', () => {
    expect(relativeTime(ago(5 * MIN))).toBe('5分钟前')
    expect(relativeTime(ago(3 * HOUR))).toBe('3小时前')
    expect(relativeTime(ago(2 * DAY))).toBe('2天前')
    expect(relativeTime(ago(10 * DAY))).toBe('1周前')
    expect(relativeTime(ago(60 * DAY))).toBe('2个月前')
    expect(relativeTime(ago(400 * DAY))).toBe('1年前')
  })

  it('不足一分钟是「刚刚」，两个方向都一样（不带前后缀）', () => {
    expect(relativeTime(ago(3 * 1000))).toBe('刚刚')
    expect(relativeTime(new Date(Date.now() + 3 * 1000))).toBe('刚刚')
  })

  /**
   * A14 · 未来时间。
   *
   * 旧写法 `diff = now - date` 在未来时间是负数，`seconds < 60` 成立，
   * 于是明天到期的任务、下周的班会在界面上都显示「刚刚」—— 一个明确的
   * 将来时刻被读成"刚发生"。
   */
  it('未来的时间说「后」，不再一律显示「刚刚」', () => {
    expect(relativeTime(new Date(Date.now() + 5 * MIN))).toBe('5分钟后')
    expect(relativeTime(new Date(Date.now() + 3 * HOUR))).toBe('3小时后')
    expect(relativeTime(new Date(Date.now() + 2 * DAY))).toBe('2天后')
    expect(relativeTime(new Date(Date.now() + 10 * DAY))).toBe('1周后')
  })

  it('刚好"明天这个时候"是 1天后（任务卡的到期提示）', () => {
    expect(relativeTime(new Date(Date.now() + DAY))).toBe('1天后')
    expect(relativeTime(new Date(Date.now() - DAY))).toBe('1天前')
  })

  it('解析不了的日期返回「—」，不是 NaN年前', () => {
    expect(relativeTime('随便什么')).toBe('—')
    expect(relativeTime('')).toBe('—')
    expect(relativeTime(undefined)).toBe('—')
  })

  it('null 也返回「—」——不能当成 1970 年算出「56年前」', () => {
    // new Date(null).getTime() 是 0（纪元），不是 NaN，
    // 只判 isFinite 会给出一个看着很正经的错答案
    expect(relativeTime(null)).toBe('—')
  })

  it('接受 Date 与 ISO 字符串两种入参', () => {
    expect(relativeTime(new Date(Date.now() - 3 * HOUR))).toBe('3小时前')
    expect(relativeTime(ago(3 * HOUR).toISOString())).toBe('3小时前')
  })
})

describe('本地时区的日期串', () => {
  it('toDateStr 用本地分量拼，不走 UTC', () => {
    // 本地时间 00:30 —— toISOString() 在东八区会算成前一天
    expect(toDateStr(new Date(2026, 9, 3, 0, 30))).toBe('2026-10-03')
    expect(toDateStr(new Date(2026, 9, 3, 23, 59))).toBe('2026-10-03')
  })

  it('toMonthStr 用本地分量拼（每月 1 号早上最容易错）', () => {
    expect(toMonthStr(new Date(2026, 9, 1, 0, 30))).toBe('2026-10')
    expect(toMonthStr(new Date(2026, 9, 31, 23, 59))).toBe('2026-10')
  })
})

describe('daysUntil：自然日剩余天数', () => {
  it('今天到期算 0 天，明天算 1 天，已经过去返回负数', () => {
    const from = new Date(2026, 9, 20, 23, 50)
    expect(daysUntil('2026-10-20', from)).toBe(0)
    expect(daysUntil('2026-10-21', from)).toBe(1)
    expect(daysUntil('2026-10-19', from)).toBe(-1)
    expect(daysUntil('2026-10-18', from)).toBe(-2)
  })

  it('只按本地自然日算，不受当天时刻与夏令时影响', () => {
    expect(daysUntil('2026-11-01', new Date(2026, 9, 20, 0, 1))).toBe(12)
    expect(daysUntil('2026-11-01', new Date(2026, 9, 20, 23, 59))).toBe(12)
  })

  it('非法日期与不存在的日历日返回 null', () => {
    expect(daysUntil('', new Date(2026, 9, 20))).toBe(null)
    expect(daysUntil('随便什么', new Date(2026, 9, 20))).toBe(null)
    expect(daysUntil('2026-02-30', new Date(2026, 9, 20))).toBe(null)
    expect(daysUntil('2026-10-20', new Date('invalid'))).toBe(null)
  })
})

describe('isOverdue / weekOfDate', () => {
  it('isOverdue 只认过去的日期，空值不算逾期', () => {
    expect(isOverdue('2000-01-01')).toBe(true)
    expect(isOverdue('')).toBe(false)
    expect(isOverdue(null)).toBe(false)
  })

  it('weekOfDate 从开学日起算周次，开学前返回 null', () => {
    expect(weekOfDate('2026-03-02', '2026-03-02')).toBe(1)
    expect(weekOfDate('2026-03-08', '2026-03-02')).toBe(1)
    expect(weekOfDate('2026-03-09', '2026-03-02')).toBe(2)
    expect(weekOfDate('2026-02-01', '2026-03-02')).toBe(null)
    expect(weekOfDate('2026-03-02', '')).toBe(null)
  })
})

describe('weekRangeOf / semesterWeekInfo', () => {
  it('weekRangeOf 取周一 ~ 周日（周一为一周开始）', () => {
    // 2026-03-02 是周一
    expect(weekRangeOf('2026-03-02')).toEqual({ start: '2026-03-02', end: '2026-03-08' })
    // 同一周里的周日 → 还是同一段
    expect(weekRangeOf('2026-03-08')).toEqual({ start: '2026-03-02', end: '2026-03-08' })
    // 跨到下一周的周一 → 换一段
    expect(weekRangeOf('2026-03-09')).toEqual({ start: '2026-03-09', end: '2026-03-15' })
    // 周日是一周最后一天：2026-03-08 是周日，2026-03-09 是周一
    expect(weekRangeOf('2026-03-08').start).toBe('2026-03-02')
  })

  it('weekRangeOf 跨月跨年也算得对', () => {
    expect(weekRangeOf('2025-12-31')).toEqual({ start: '2025-12-29', end: '2026-01-04' })
  })

  it('日期读不出来 → null（不是 Invalid Date 拼出来的字符串）', () => {
    expect(weekRangeOf('')).toBe(null)
    expect(weekRangeOf('不是日期')).toBe(null)
  })

  it('semesterWeekInfo 给学期标签 + 周次 + 本周范围', () => {
    const info = semesterWeekInfo({ semesterLabel: '2025-2026学年第二学期', semesterStart: '2026-03-02' }, '2026-03-09')
    expect(info).toEqual({
      label: '2025-2026学年第二学期',
      week: 2,
      range: { start: '2026-03-09', end: '2026-03-15' }
    })
  })

  it('开学前没有周次，也就没有"本周"范围（不伪装成第 1 周）', () => {
    // 档案抽屉里那段老算法用 Math.max(1, …)，把"还没开学"显示成"第 1 周"，
    // 还配上开学前那一周的日期范围 —— 两个数字都对不上。
    expect(semesterWeekInfo({ semesterStart: '2026-03-02' }, '2026-02-25')).toEqual({
      label: '', week: null, range: null
    })
  })

  it('没设开学日期 / 没设设置项 → 空信息，不抛', () => {
    expect(semesterWeekInfo({ semesterLabel: '某学期' }, '2026-03-09')).toEqual({ label: '某学期', week: null, range: null })
    expect(semesterWeekInfo(null, '2026-03-09')).toEqual({ label: '', week: null, range: null })
  })
})

describe('uid：同毫秒批量生成也不能撞（评审 0.7）', () => {
  it('一次生成 2000 个都是唯一的', () => {
    // 原来取的是「毫秒 + 4 位 base36」（36^4 ≈ 168 万）：同一毫秒里连续建记录时
    // 按生日问题会碰撞。2000 条只是一次普通导入的量级。
    const ids = new Set()
    for (let i = 0; i < 2000; i++) ids.add(uid())
    expect(ids.size).toBe(2000)
  })

  it('前缀会带上，且前缀不影响唯一性', () => {
    const a = uid('s')
    expect(a.startsWith('s_')).toBe(true)
    expect(a.length).toBeGreaterThan(3)
    expect(new Set(Array.from({ length: 500 }, () => uid('x'))).size).toBe(500)
  })

  it('没有 crypto.randomUUID 时退回旧形状，但仍然唯一', () => {
    try {
      vi.stubGlobal('crypto', { randomUUID: undefined })
      const ids = new Set(Array.from({ length: 500 }, () => uid()))
      expect(ids.size).toBe(500)
      for (const id of ids) expect(typeof id).toBe('string')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
