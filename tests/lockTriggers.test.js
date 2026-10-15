// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createLockTriggers, IDLE_POLL_MS, PREPARE_TIMEOUT_MS } from '../src/main/startup/lockTriggers.js'

/**
 * 界面锁触发源（J2）——全部用假件驱动，不启动 Electron：
 *   · 空闲达标只推一次，回到活动重新武装；
 *   · 唤醒（resume）按策略推；
 *   · 托盘还原阈值（shouldLockOnRestore）；
 *   · "先锁后显"的握手（lock:prepared 回执 / 超时兜底）。
 */

function harness({ pinSet = true, policy, win = 'default' } = {}) {
  const handlers = new Map()
  const ipcMain = { handle: (ch, fn) => handlers.set(ch, fn) }
  const sent = []
  const state = {
    pinSet,
    policy: policy || { startupLock: true, lockOnResume: true, idleMinutes: 10 }
  }
  const listeners = {}
  const sys = { idle: 0 }
  const powerMonitor = {
    on: (ev, fn) => { listeners[ev] = fn },
    getSystemIdleTime: () => sys.idle
  }
  const winObj = { isDestroyed: () => false, webContents: { send: (ch) => sent.push(ch) } }
  const triggers = createLockTriggers({
    ipcMain,
    powerMonitor,
    readState: () => state,
    getWindow: () => (win === null ? null : winObj)
  })
  return { triggers, sent, state, sys, listeners, handlers }
}

afterEach(() => vi.useRealTimers())

describe('requestLock（推 lock:requested 的条件）', () => {
  it('有 PIN + 有窗口 → 推；没 PIN / 没窗口 → 不推', () => {
    const a = harness()
    expect(a.triggers.requestLock()).toBe(true)
    expect(a.sent).toEqual(['lock:requested'])

    const b = harness({ pinSet: false })
    expect(b.triggers.requestLock()).toBe(false)
    expect(b.sent).toEqual([])

    const c = harness({ win: null })
    expect(c.triggers.requestLock()).toBe(false)
  })
})

describe('shouldLockOnRestore（托盘还原阈值 = 离开锁定的同一设置）', () => {
  it('10 分钟档：9 分钟不锁、10 分钟锁', () => {
    const { triggers } = harness()
    expect(triggers.shouldLockOnRestore(9 * 60 * 1000)).toBe(false)
    expect(triggers.shouldLockOnRestore(10 * 60 * 1000)).toBe(true)
  })
  it('关闭（0 分钟）或没设 PIN → 从不锁', () => {
    expect(harness({ policy: { startupLock: true, lockOnResume: true, idleMinutes: 0 } })
      .triggers.shouldLockOnRestore(60 * 60 * 1000)).toBe(false)
    expect(harness({ pinSet: false }).triggers.shouldLockOnRestore(60 * 60 * 1000)).toBe(false)
  })
})

describe('唤醒（resume）与空闲轮询', () => {
  it('resume 按策略推锁', () => {
    const a = harness()
    a.triggers.start()
    a.listeners.resume()
    expect(a.sent).toEqual(['lock:requested'])
    a.triggers.stop()

    const b = harness({ policy: { startupLock: true, lockOnResume: false, idleMinutes: 10 } })
    b.triggers.start()
    b.listeners.resume()
    expect(b.sent).toEqual([])
    b.triggers.stop()
  })

  it('空闲达标只推一次；回到活动后再次达标会重新推', () => {
    vi.useFakeTimers()
    const { triggers, sent, sys } = harness()
    triggers.start()
    sys.idle = 10 * 60
    vi.advanceTimersByTime(IDLE_POLL_MS)
    vi.advanceTimersByTime(IDLE_POLL_MS)
    expect(sent).toEqual(['lock:requested']) // 连跑两轮不重复推
    sys.idle = 5 // 用户回来动了
    vi.advanceTimersByTime(IDLE_POLL_MS)
    sys.idle = 10 * 60
    vi.advanceTimersByTime(IDLE_POLL_MS)
    expect(sent).toEqual(['lock:requested', 'lock:requested'])
    triggers.stop()
  })

  it('关闭离开锁定 → 轮询不推', () => {
    vi.useFakeTimers()
    const { triggers, sent, sys } = harness({ policy: { startupLock: true, lockOnResume: true, idleMinutes: 0 } })
    triggers.start()
    sys.idle = 60 * 60
    vi.advanceTimersByTime(IDLE_POLL_MS * 3)
    expect(sent).toEqual([])
    triggers.stop()
  })
})

describe('"先锁后显"的握手（lock:prepared）', () => {
  it('渲染层回执 → waitPrepared 立即解决', async () => {
    const { triggers, handlers } = harness()
    const p = triggers.waitPrepared(1000)
    handlers.get('lock:prepared')({})
    await expect(p).resolves.toBe(true)
  })
  it('渲染层没回 → 超时兜底 false（窗口照常显示）', async () => {
    vi.useFakeTimers()
    const { triggers } = harness()
    const p = triggers.waitPrepared(PREPARE_TIMEOUT_MS)
    vi.advanceTimersByTime(PREPARE_TIMEOUT_MS + 10)
    await expect(p).resolves.toBe(false)
  })
  it('没设 PIN：不等待，直接 false', async () => {
    const { triggers } = harness({ pinSet: false })
    await expect(triggers.waitPrepared(1000)).resolves.toBe(false)
  })
})
