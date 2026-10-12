import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore, _testResetPersistenceState } from '../src/renderer/src/stores/appStore.js'

/**
 * 落盘**成功**之后不能再抛异常。
 *
 * `saveToStorage` 在两级存储都写完之后有一段收尾，U1 那次重构里它被写成了
 * `store.storageDegraded.value = …`，而 Pinia 的 store 是 reactive 对象、
 * 读出来的 ref 已经解包成字符串 —— 对字符串赋 `.value` 直接抛
 * `TypeError: Cannot create property 'value' on string ''`。
 *
 * 后果不是"少一句提示"，而是**每一次保存的最后一步都失败**：
 * 数据其实已经写进 IndexedDB，`flushNow` 却拿到 reject → 界面挂出红色
 * "数据未能保存"；更要命的是带 `strict` 的导入因此报"导入失败"，而数据已经落盘了。
 * 用户看到失败、实际成功，比反过来更难排查。
 *
 * node 环境没有 indexedDB，正好落在"主库不可用、降级副本可写"这一支 ——
 * 也就是出问题的那一支。
 */

const KEY = 'edu-workbench:data'

function fakeLocalStorage({ failOnSet = null } = {}) {
  const mem = new Map()
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      if (failOnSet) throw failOnSet
      mem.set(k, String(v))
    },
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear()
  }
}

/** 等 0ms 的防抖 flush 跑完（markDirty 对非同步集合用的是 setTimeout(flushNow, 0)） */
const settle = () => new Promise(r => setTimeout(r, 30))

describe('落盘收尾：保存成功不能被误报成失败', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    // 影子库/副本节流是模块级状态，同文件的用例共享 —— 每个用例都从"全新启动"开始
    _testResetPersistenceState()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete globalThis.localStorage
  })

  it('主库不可用 + 降级副本可写 → 算成功：saveError 为空，降级提示也为空', async () => {
    globalThis.localStorage = fakeLocalStorage()
    const store = useAppStore()
    store.settings = { userName: '王老师' }

    store.markDirty('tasks')
    await settle()

    expect(store.saveError).toBe('')
    expect(store.storageDegraded).toBe('')
    // 降级副本确实写进去了，说明走的正是"主库失败、副本成功"这一支
    expect(JSON.parse(globalThis.localStorage.getItem(KEY))._savedAt).toBeTypeOf('number')
  })

  it('strict 模式下（导入备份 / 恢复出厂用）必须 resolve —— 否则会报"失败"而数据其实已落盘', async () => {
    globalThis.localStorage = fakeLocalStorage()
    const store = useAppStore()
    store.settings = { userName: '王老师' }

    // markDirty 对 tasks 用的是 0ms 定时器；此刻还没触发，脏标记仍在，
    // 于是这次 strict flush 真的会走一遍完整的保存流程。
    store.markDirty('tasks')
    await expect(store.flushNow({ strict: true })).resolves.toBeUndefined()
    expect(store.saveError).toBe('')

    // 再标一次脏，确认后续的普通保存也一路干净
    store.markDirty('tasks')
    await settle()
    expect(store.saveError).toBe('')
  })

  it('两份副本都读不出来时拒绝写入，而不是拿空对象覆盖全库', async () => {
    const ls = fakeLocalStorage()
    ls.getItem = () => { throw new Error('读也读不了') }
    globalThis.localStorage = ls
    const store = useAppStore()

    store.markDirty('tasks')
    await settle()

    expect(store.saveError).toContain('读取本地数据失败')
    // 拒绝写入 = 一个字节都没落盘
    expect(ls.getItem).toThrow()
  })
})
