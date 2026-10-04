import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '../src/renderer/src/stores/appStore.js'
import { SCHEMA_VERSION } from '../src/renderer/src/utils/backup.js'

/**
 * 批次五 · 7c 的**接线**测试：单元测试证明迁移函数写得对，
 * 这里证明它真的**挂在了启动路径上**，而且结果会落盘。
 *
 * 为什么非要这一层：`migrateLoadedData` 全绿、而 appStore 里压根没调它，
 * 是这次改动最可能的失败形态 —— 单测发现不了，因为它测的是另一个世界。
 *
 * node 环境没有 indexedDB（主库自然不可用），于是整条链路落到
 * localStorage 这一级降级副本上：**正好**可以读回来验"落盘了没有"。
 */

const KEY = 'edu-workbench:data'
const PRE_KEY = 'edu-workbench:data:pre-migration'

function fakeLocalStorage() {
  const mem = new Map()
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear()
  }
}

const seed = (schemaVersion) => ({
  students: [{ id: 's1', name: '张伟', class: '计算机2班' }],
  talks: [{ id: 't1', studentName: '张伟' }],
  settings: {
    school: '石家庄铁道大学',
    userName: '王老师',
    ...(schemaVersion === undefined ? {} : { schemaVersion })
  },
  _savedAt: 1_700_000_000_000
})

const stored = () => JSON.parse(globalThis.localStorage.getItem(KEY))

beforeEach(() => {
  setActivePinia(createPinia())
  globalThis.localStorage = fakeLocalStorage()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  delete globalThis.localStorage
})

describe('启动装载会跑数据结构迁移', () => {
  it('旧版本的库 → 迁到当前版本、版本号落盘、迁移前快照留着', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(1)))
    const store = useAppStore()
    await store.initStore()

    expect(store.migrationError).toBe('')
    expect(store.dbError).toBe('')
    expect(store.dbReady).toBe(true)
    // 数据照常可用
    expect(store.students).toHaveLength(1)
    expect(store.settings.userName).toBe('王老师')
    // 版本号写进了库（下次启动才不会白跑一遍）
    expect(stored().settings.schemaVersion).toBe(SCHEMA_VERSION)
    // 迁移前的原样快照：版本号是旧的，说明存的是迁移**前**那份
    const pre = JSON.parse(globalThis.localStorage.getItem(PRE_KEY))
    expect(pre.from).toBe(1)
    expect(pre.data.settings.schemaVersion).toBe(1)
    expect(pre.data.students).toHaveLength(1)
  })

  it('库比程序新 → 报错但不改数据（版本号仍是新版的，没被降级盖掉）', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(99)))
    const store = useAppStore()
    await store.initStore()

    expect(store.migrationError).toMatch(/更新版本的程序/)
    // 数据仍然读出来给用户看（能查、能导出），只是没动它
    expect(store.students).toHaveLength(1)
    expect(stored().settings.schemaVersion).toBe(99)
    expect(globalThis.localStorage.getItem(PRE_KEY)).toBeNull()
  })

  it('版本已经对齐 → 不写快照、不报错（别每次启动都白干一遍）', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(SCHEMA_VERSION)))
    const store = useAppStore()
    await store.initStore()

    expect(store.migrationError).toBe('')
    expect(store.students).toHaveLength(1)
    expect(globalThis.localStorage.getItem(PRE_KEY)).toBeNull()
  })

  it('全新安装（库里什么都没有）→ 不报错、不打版本号', async () => {
    const store = useAppStore()
    await store.initStore()

    expect(store.migrationError).toBe('')
    expect(store.dbReady).toBe(true)
    expect(store.students).toEqual([])
    expect(globalThis.localStorage.getItem(KEY)).toBeNull()
  })

  it('retryMigration 会重新走一遍：把库修成当前版本后重试即成功', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(99)))
    const store = useAppStore()
    await store.initStore()
    expect(store.migrationError).not.toBe('')

    // 模拟"用户装了新版程序"：库里的版本号现在不再超前
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(1)))
    await store.retryMigration()

    expect(store.migrationError).toBe('')
    expect(stored().settings.schemaVersion).toBe(SCHEMA_VERSION)
  })
})
