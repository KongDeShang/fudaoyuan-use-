import { describe, it, expect } from 'vitest'
import { relativeTime, toDateStr, toMonthStr, isOverdue, weekOfDate } from '../src/renderer/src/utils/dates.js'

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
