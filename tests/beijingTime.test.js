import { describe, it, expect } from 'vitest'
import {
  beijingParts,
  formatBeijingDate,
  formatBeijingTime,
  formatBeijingDateTime,
  formatBeijingShort,
  formatBeijingStamp
} from '../src/shared/beijingTime.mjs'

describe('北京时间格式化（B1-4）', () => {
  it('UTC 时间按北京时间 +8 显示，与运行环境时区无关', () => {
    // 2026-12-17 00:30 UTC = 2026-12-17 08:30 北京时间
    const iso = '2026-12-17T00:30:00.000Z'
    expect(formatBeijingDate(iso)).toBe('2026-12-17')
    expect(formatBeijingTime(iso)).toBe('08:30')
    expect(formatBeijingDateTime(iso)).toBe('2026-12-17 08:30')
    expect(formatBeijingDateTime(iso, { seconds: true })).toBe('2026-12-17 08:30:00')
    expect(formatBeijingShort(iso)).toBe('12-17 08:30')
  })

  it('跨日：UTC 16:00 已是北京时间次日 00:00', () => {
    const iso = '2026-12-16T16:00:00.000Z'
    expect(formatBeijingDate(iso)).toBe('2026-12-17')
    expect(formatBeijingTime(iso)).toBe('00:00')
  })

  it('时间戳与带「北京时间」标注的导出格式', () => {
    const ms = Date.UTC(2026, 11, 17, 4, 5, 6)
    expect(formatBeijingStamp(ms)).toBe('2026-12-17 12:05:06（北京时间）')
    expect(beijingParts(ms)).toEqual({ year: 2026, month: 12, day: 17, hour: 12, minute: 5, second: 6 })
  })

  it('非法输入返回空串，不编造时间', () => {
    expect(beijingParts('不是时间')).toBeNull()
    expect(formatBeijingDate('')).toBe('')
    expect(formatBeijingDateTime(null)).toBe('')
    expect(formatBeijingShort('bad')).toBe('')
    expect(formatBeijingStamp('bad')).toBe('')
  })
})
