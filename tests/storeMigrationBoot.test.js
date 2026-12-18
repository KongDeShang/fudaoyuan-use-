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

/**
 * 批次六 · 8c：把迁移的**结论**留下来。
 *
 * 7c 只留了一句错误字符串，于是"没出错"这一格里挤着三件事：压根不用迁、
 * 补了个版本号、真搬过字段。设置页要如实说出来，就得有 kind。
 *
 * 这里验的是"结果真的挂上去了"，不是"迁移函数算得对"（那是 dataMigration 的活）。
 */
describe('迁移结论会留在 store 上（批次六 · 8c）', () => {
  it('真迁过 → kind=migrated，带上从哪到哪和走了哪几步', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(1)))
    const store = useAppStore()
    await store.initStore()

    expect(store.migrationResult.kind).toBe('migrated')
    expect(store.migrationResult.from).toBe(1)
    expect(store.migrationResult.to).toBe(SCHEMA_VERSION)
    expect(store.migrationResult.steps).toEqual(['v1→v2', 'v2→v3', 'v3→v4', 'v4→v5', 'v5→v6', 'v6→v7', 'v7→v8', 'v8→v9', 'v9→v10'])
    expect(store.migrationResult.at).toBeGreaterThan(0)
  })

  it('结果里**不带 data** —— 那是一整份库，界面一个字段都用不上', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(1)))
    const store = useAppStore()
    await store.initStore()
    expect(store.migrationResult.data).toBeUndefined()
    // 而且它不该被塞进响应式状态又原样交出去
    expect(Object.keys(store.migrationResult).sort())
      .toEqual(['at', 'changed', 'error', 'from', 'kind', 'ok', 'steps', 'to'])
  })

  it('版本已经对齐 → kind=none（"检查过、什么也不用做"也是结论）', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(SCHEMA_VERSION)))
    const store = useAppStore()
    await store.initStore()

    expect(store.migrationResult.kind).toBe('none')
    expect(store.migrationResult.changed).toBe(false)
  })

  it('库比程序新 → kind=ahead，且 migrationError 与之同源', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(99)))
    const store = useAppStore()
    await store.initStore()

    expect(store.migrationResult.kind).toBe('ahead')
    expect(store.migrationResult.ok).toBe(false)
    // 提示条读的那个字符串是**从结果派生**的，不是另写一份
    expect(store.migrationError).toBe(store.migrationResult.error)
    expect(store.migrationError).toMatch(/更新版本的程序/)
  })

  it('迁移失败时 error 一定是非空的 —— 派生出的 migrationError 不能是空的', async () => {
    // 造一个"版本对得上但一步也走不了"的库做不到，于是直接验不变式：
    // 只要结果是失败，字符串就必须说得出原因（空字符串会让提示条整个不弹）
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(99)))
    const store = useAppStore()
    await store.initStore()
    for (const r of [store.migrationResult]) {
      if (r.ok === false) expect(r.error).toBeTruthy()
    }
  })

  it('全新安装 → 没有结论可言，两个字段都不能乱说', async () => {
    const store = useAppStore()
    await store.initStore()

    expect(store.migrationResult).toBeNull()
    expect(store.migrationError).toBe('')
  })

  it('重试之后结论会被新的那次覆盖（不是留着上一次的）', async () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(99)))
    const store = useAppStore()
    await store.initStore()
    expect(store.migrationResult.kind).toBe('ahead')

    globalThis.localStorage.setItem(KEY, JSON.stringify(seed(1)))
    await store.retryMigration()

    expect(store.migrationResult.kind).toBe('migrated')
    expect(store.migrationError).toBe('')
  })
})
