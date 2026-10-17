import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '../src/renderer/src/stores/appStore'
import { useViewState, VIEW_STATE_KEY } from '../src/renderer/src/utils/useViewState'

describe('useViewState · C4 视图状态落盘', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.runOnlyPendingTimers()
    vi.useRealTimers()
  })

  it('从 settings.viewState 恢复筛选与视图模式，只认 defaults 白名单里的键', () => {
    const store = useAppStore()
    store.settings = {
      [VIEW_STATE_KEY]: {
        'c4-restore': {
          viewMode: 'all',
          filterClass: '软件2201',
          transientDrawerOpen: true
        }
      }
    }

    const ui = useViewState('c4-restore', { viewMode: 'class', filterClass: '' })

    expect(ui.viewMode).toBe('all')
    expect(ui.filterClass).toBe('软件2201')
    expect(ui.transientDrawerOpen).toBeUndefined()
  })

  it('状态变化会写回 settings 并标记 settings 脏，重启后不丢', async () => {
    const store = useAppStore()
    store.settings = {}
    store.markDirty = vi.fn()

    const ui = useViewState('c4-write', { viewMode: 'class', filterClass: '', expanded: [] })
    ui.viewMode = 'period'
    ui.filterClass = '机械2401'
    ui.expanded.push('policy-a')

    await nextTick()
    vi.advanceTimersByTime(200)

    expect(store.settings[VIEW_STATE_KEY]['c4-write']).toEqual({
      viewMode: 'period',
      filterClass: '机械2401',
      expanded: ['policy-a']
    })
    expect(store.markDirty).toHaveBeenCalledWith('settings')
  })
})
