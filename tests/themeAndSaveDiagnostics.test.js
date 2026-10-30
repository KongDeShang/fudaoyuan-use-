// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyPref,
  readMirror,
  useDarkState,
  useThemePref,
  watchSystem
} from '../src/renderer/src/utils/theme.js'
import {
  createSaveObserver,
  observeSave
} from '../src/renderer/src/utils/diagnostics/saveDiagnostics.js'

function installMatchMedia(matches = false) {
  const listeners = new Set()
  const media = {
    matches,
    addEventListener: vi.fn((name, fn) => {
      if (name === 'change') listeners.add(fn)
    }),
    removeEventListener: vi.fn((name, fn) => {
      if (name === 'change') listeners.delete(fn)
    }),
    emit(next) {
      media.matches = next
      for (const fn of listeners) fn({ matches: next })
    }
  }
  vi.stubGlobal('matchMedia', vi.fn(() => media))
  window.matchMedia = globalThis.matchMedia
  return media
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  document.documentElement.classList.remove('dark', 'theme-switching')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('theme', () => {
  it('applyPref 同步 DOM、localStorage 和共享 ref', () => {
    installMatchMedia(false)
    applyPref('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('edu-workbench:theme-pref')).toBe('dark')
    expect(readMirror()).toBe('dark')
    expect(useThemePref().value).toBe('dark')
    expect(useDarkState().value).toBe(true)
    expect(document.documentElement.classList.contains('theme-switching')).toBe(true)
    vi.advanceTimersByTime(350)
    expect(document.documentElement.classList.contains('theme-switching')).toBe(false)
  })

  it('跟随系统时读取 matchMedia，并监听系统变化', () => {
    const media = installMatchMedia(true)
    const onChange = vi.fn()
    applyPref('system')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    const off = watchSystem(onChange)
    media.emit(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith(false)
    off()
    media.emit(true)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('系统监听不可用时返回安全卸载函数', () => {
    window.matchMedia = undefined
    expect(() => watchSystem()()).not.toThrow()
  })
})

describe('慢保存观察', () => {
  it('快速完成时不记事件，也不触发慢提示', async () => {
    const onSlow = vi.fn()
    await expect(observeSave(Promise.resolve('ok'), { part: 'students', thresholdMs: 1000, onSlow })).resolves.toBe('ok')
    vi.advanceTimersByTime(1000)
    expect(onSlow).not.toHaveBeenCalled()
  })

  it('超过阈值时记 warn 并回调，原 Promise 仍原样返回', async () => {
    window.electronAPI = {
      diag: { event: vi.fn(async () => ({ ok: true })) }
    }
    let finish
    const pending = new Promise((resolve) => { finish = resolve })
    const onSlow = vi.fn()
    const observed = observeSave(pending, { part: 'grades', thresholdMs: 1000, onSlow })
    await vi.advanceTimersByTimeAsync(1000)
    expect(window.electronAPI.diag.event).toHaveBeenCalledWith(expect.objectContaining({
      feature: 'storage',
      operation: 'save.grades',
      code: 'WORKSPACE_SAVE_SLOW',
      level: 'warn'
    }))
    expect(onSlow).toHaveBeenCalledWith(expect.objectContaining({ part: 'grades', elapsed_ms: expect.any(Number) }))
    finish('saved')
    await expect(observed).resolves.toBe('saved')
  })

  it('createSaveObserver 合并默认值并允许局部覆盖', async () => {
    const onSlow = vi.fn()
    const observer = createSaveObserver({ thresholdMs: 1000, onSlow })
    let finish
    const pending = new Promise((resolve) => { finish = resolve })
    const observed = observer.observe(pending, { part: 'backup', thresholdMs: 2000 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(onSlow).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(onSlow).toHaveBeenCalledWith(expect.objectContaining({ part: 'backup' }))
    finish('done')
    await expect(observed).resolves.toBe('done')
  })
})
