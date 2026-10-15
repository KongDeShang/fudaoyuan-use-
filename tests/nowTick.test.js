// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { nowMinute, today, startNowTick, stopNowTick } from '../src/renderer/src/utils/nowTick.js'

/**
 * nowTick（J3）：时间型结论的响应依赖来源。
 * 对应"挂托盘过夜后，日期停在昨天、预警不刷新"那条用户实测。
 */

afterEach(() => {
  stopNowTick()
  vi.useRealTimers()
})

describe('nowTick', () => {
  it('每分钟刷新 nowMinute；跨天时 today 跟着变', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-02-28T23:59:00'))
    startNowTick()
    expect(today.value).toBe('2026-02-28')
    vi.advanceTimersByTime(60_000)
    expect(nowMinute.value).toBe(new Date('2026-03-01T00:00:00').getTime())
    expect(today.value).toBe('2026-03-01')
  })

  it('start 幂等；stop 之后不再刷新', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T10:00:00'))
    startNowTick()
    startNowTick() // 不应开出第二只表
    vi.advanceTimersByTime(60_000)
    expect(nowMinute.value).toBe(new Date('2026-03-01T10:01:00').getTime())
    stopNowTick()
    vi.advanceTimersByTime(120_000)
    expect(nowMinute.value).toBe(new Date('2026-03-01T10:01:00').getTime())
  })
})
