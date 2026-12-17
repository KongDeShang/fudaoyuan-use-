import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  PRE_MIGRATION_KEY, MIGRATION_KEY, MIGRATION_STORE, MIGRATION_DB,
  readMigrationBackup, migrationBackupInfo, writeMigrationBackup,
  clearMigrationBackup, migrationBackupPayload
} from '../src/renderer/src/utils/migrationBackup.js'
import { migrateBackup, SCHEMA_VERSION, BACKUP_VERSION } from '../src/renderer/src/utils/backup.js'

/**
 * 迁移前留底（批次六 · 8c；落点在评审 0.4 换成 IndexedDB）。
 *
 * 两组要紧的判据：
 *   · 读的时候**「坏了」不能并进「没有」** —— 前者本机确实有一份、后者压根没留过，
 *     用户该做的事完全不同；
 *   · 导出的那份**必须能被导入吃回去、并按它自己的旧版本号升级** —— 盖一个当前
 *     版本号上去会让 v1→v2 的键名搬迁整个跳过。
 *
 * 0.4 之后还得钉住**落点本身**：首选 IndexedDB（localStorage 的 5MB 配额装不下
 * 一整份库），写不进去时退回 localStorage —— 那条退路是 node / 受限环境下唯一
 * 能让迁移继续跑的东西，绝不能只剩 IDB 一条路。
 *
 * vitest 是 node 环境，没有 localStorage 也没有 indexedDB，所以两样都自己搭。
 */

function fakeLocalStorage({ throwOnGet = false, throwOnRemove = false, throwOnSet = false } = {}) {
  const mem = new Map()
  return {
    getItem: (k) => { if (throwOnGet) throw new Error('存储被禁用'); return mem.has(k) ? mem.get(k) : null },
    setItem: (k, v) => { if (throwOnSet) throw new Error('配额已满'); mem.set(k, String(v)) },
    removeItem: (k) => { if (throwOnRemove) throw new Error('只读'); mem.delete(k) },
    clear: () => mem.clear(),
    _mem: mem
  }
}

/** 够用的假 IndexedDB：只实现留底真正用到的那几个方法（open/transaction/get/put/delete）。 */
function fakeIndexedDB({ failOpen = false, failGet = false, failPut = false, failDelete = false } = {}) {
  const mem = new Map()
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() {},
    close() {},
    transaction() {
      return {
        objectStore() {
          return {
            get(key) {
              const req = {}
              setTimeout(() => {
                if (failGet) { req.error = new Error('读失败'); req.onerror?.(); return }
                req.result = mem.has(key) ? mem.get(key) : undefined
                req.onsuccess?.()
              }, 0)
              return req
            },
            put(value, key) {
              const req = {}
              setTimeout(() => {
                if (failPut) { req.error = new Error('写失败'); req.onerror?.(); return }
                mem.set(key, value)
                req.onsuccess?.()
              }, 0)
              return req
            },
            delete(key) {
              const req = {}
              setTimeout(() => {
                if (failDelete) { req.error = new Error('删失败'); req.onerror?.(); return }
                mem.delete(key)
                req.onsuccess?.()
              }, 0)
              return req
            }
          }
        }
      }
    }
  }
  return {
    mem,
    api: {
      open() {
        const req = { result: db, error: null }
        setTimeout(() => {
          if (failOpen) { req.error = new Error('打不开'); req.onerror?.(); return }
          req.onupgradeneeded?.()
          req.onsuccess?.()
        }, 0)
        return req
      },
      deleteDatabase() { const req = {}; setTimeout(() => { mem.clear(); req.onsuccess?.() }, 0); return req }
    }
  }
}

/** 一份留底的原样形状（与 migrationBackup.writeMigrationBackup 写的一致） */
const snapshot = (over = {}) => ({
  at: 1_700_000_000_000,
  from: 1,
  to: 2,
  steps: ['v1→v2'],
  data: { students: [{ id: 's1', name: '张伟' }], settings: { schemaVersion: 1 } },
  ...over
})

const putLegacy = (obj) => globalThis.localStorage.setItem(PRE_MIGRATION_KEY, JSON.stringify(obj))

beforeEach(() => {
  globalThis.localStorage = fakeLocalStorage()
  // 默认**没有 indexedDB**：老用例走的正是那条退路，也让「没有可用的留底库」
  // 这一支始终被覆盖着（node 环境本来就是这样）
  delete globalThis.indexedDB
})
afterEach(() => {
  delete globalThis.localStorage
  delete globalThis.indexedDB
  vi.restoreAllMocks()
})

describe('落点：先 IndexedDB，写不进去才退回 localStorage', () => {
  it('IDB 可用时写进 IDB，并清掉旧版留在 localStorage 的那一份', async () => {
    const idb = fakeIndexedDB()
    globalThis.indexedDB = idb.api
    putLegacy(snapshot({ from: 9 }))   // 旧版留下的那一份
    const r = await writeMigrationBackup(snapshot())
    expect(r).toEqual({ ok: true, at: expect.any(Number), where: 'idb' })
    expect(idb.mem.has(MIGRATION_KEY)).toBe(true)
    expect(globalThis.localStorage.getItem(PRE_MIGRATION_KEY)).toBeNull()
  })

  it('IDB 写不进去 → 退回 localStorage，并在结果里说清落在哪', async () => {
    globalThis.indexedDB = fakeIndexedDB({ failPut: true }).api
    const r = await writeMigrationBackup(snapshot())
    expect(r.where).toBe('localStorage')
    expect(globalThis.localStorage.getItem(PRE_MIGRATION_KEY)).toBeTruthy()
  })

  it('没有 indexedDB 的环境照样写得进去（这正是那条退路的意义）', async () => {
    const r = await writeMigrationBackup(snapshot())
    expect(r.where).toBe('localStorage')
    expect(globalThis.localStorage.getItem(PRE_MIGRATION_KEY)).toBeTruthy()
  })

  it('两处都写不进去 → 抛（契约③：没有退路就不动用户的数据）', async () => {
    globalThis.indexedDB = fakeIndexedDB({ failPut: true }).api
    globalThis.localStorage = fakeLocalStorage({ throwOnSet: true })
    await expect(writeMigrationBackup(snapshot())).rejects.toThrow('升级前的自动备份写不进去')
  })
})

describe('readMigrationBackup：三种「没有」必须分开', () => {
  it('没留过底 → none（不是错误，是正常的）', async () => {
    expect(await readMigrationBackup()).toEqual({ ok: false, reason: 'none' })
  })

  it('键在、内容是坏 JSON → corrupt，并带上是哪儿坏了', async () => {
    globalThis.localStorage.setItem(PRE_MIGRATION_KEY, '{ 这不是 JSON')
    const r = await readMigrationBackup()
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('corrupt')
    expect(r.error).toBeTruthy()
  })

  it('键在、JSON 也解析得动，但不是一份留底（缺 data）→ 同样算 corrupt', async () => {
    putLegacy({ at: 123, from: 1 })
    expect(await readMigrationBackup()).toMatchObject({ ok: false, reason: 'corrupt' })
  })

  it('localStorage 整个用不了 → unavailable，而不是「没有留底」', async () => {
    globalThis.localStorage = fakeLocalStorage({ throwOnGet: true })
    const r = await readMigrationBackup()
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('unavailable')
    expect(r.error).toMatch(/禁用/)
  })

  it('正常的一份（旧落点）→ 原样交回，且带上写进去的那串原文', async () => {
    putLegacy(snapshot())
    const r = await readMigrationBackup()
    expect(r.ok).toBe(true)
    expect(r.from).toBe(1)
    expect(r.to).toBe(2)
    expect(r.steps).toEqual(['v1→v2'])
    expect(r.data.students).toHaveLength(1)
    expect(JSON.parse(r.raw).at).toBe(1_700_000_000_000)
  })

  it('新落点（IDB）里的留底也读得出来，且优先于旧落点', async () => {
    const idb = fakeIndexedDB()
    globalThis.indexedDB = idb.api
    idb.mem.set(MIGRATION_KEY, JSON.stringify(snapshot({ from: 2, data: { students: [{ id: 'new' }] } })))
    putLegacy(snapshot({ from: 1 }))   // 旧的那份还在，但应当让位给 IDB
    const r = await readMigrationBackup()
    expect(r.ok).toBe(true)
    expect(r.from).toBe(2)
    expect(r.data.students[0].id).toBe('new')
  })
})

describe('migrationBackupInfo：给界面看的那份概况', () => {
  it('条数只数「真数据」——留底里躺着的日志和 AI 对话不算', async () => {
    putLegacy(snapshot({
      data: {
        students: [{ id: 's1' }, { id: 's2' }],
        talks: [{ id: 't1' }],
        logs: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }],
        conversations: [{ id: 'c1' }],
        drafts: [{ id: 'd1' }]
      }
    }))
    expect((await migrationBackupInfo()).rows).toBe(3)
  })

  it('字节数算的是真正写进去的那串（UTF-8），不是重新序列化一遍的长度', async () => {
    putLegacy(snapshot())
    const info = await migrationBackupInfo()
    const raw = globalThis.localStorage.getItem(PRE_MIGRATION_KEY)
    // 含中文 → 字节数必然大于字符数；若实现里拿 String.length 当字节数，这里就会相等
    expect(info.bytes).toBeGreaterThan(raw.length)
  })

  it('纯 ASCII 时两者相等（说明上一条的「大于」确实来自多字节字符）', async () => {
    globalThis.localStorage.setItem(PRE_MIGRATION_KEY, JSON.stringify(snapshot({
      steps: [],
      data: { students: [{ id: 'a' }] }
    })))
    const raw = globalThis.localStorage.getItem(PRE_MIGRATION_KEY)
    expect((await migrationBackupInfo()).bytes).toBe(raw.length)
  })

  it('概况里**不带 data** —— 界面一个字段都用不上，递出去只会被复制来复制去', async () => {
    putLegacy(snapshot())
    expect((await migrationBackupInfo()).data).toBeUndefined()
  })

  it('三种「没有」原样透传，不在这里被抹平成一个 null', async () => {
    expect(await migrationBackupInfo()).toEqual({ ok: false, reason: 'none' })
    globalThis.localStorage.setItem(PRE_MIGRATION_KEY, 'x')
    expect((await migrationBackupInfo()).reason).toBe('corrupt')
  })
})

describe('缓存：设置页那张卡要能同步拿到概况', () => {
  it('prime 之前 peek 是 null，prime 之后同步就有值', async () => {
    // 用一份全新的模块实例，避免别的用例已经写过缓存
    vi.resetModules()
    const mod = await import('../src/renderer/src/utils/migrationBackup.js')
    expect(mod.peekMigrationBackupInfo()).toBeNull()
    putLegacy(snapshot())
    const info = await mod.primeMigrationBackup()
    expect(info.ok).toBe(true)
    expect(mod.peekMigrationBackupInfo()).toBe(info)
    // 概况里不带 data（上面那条的缓存版本）
    expect(mod.peekMigrationBackupInfo().data).toBeUndefined()
  })
})

describe('clearMigrationBackup', () => {
  it('清掉之后就是真的没有（再读是 none，不是 corrupt）', async () => {
    putLegacy(snapshot())
    expect(await clearMigrationBackup()).toBe(true)
    expect(await readMigrationBackup()).toEqual({ ok: false, reason: 'none' })
  })

  it('IDB 里那份也要一起清掉', async () => {
    const idb = fakeIndexedDB()
    globalThis.indexedDB = idb.api
    await writeMigrationBackup(snapshot())
    expect(idb.mem.has(MIGRATION_KEY)).toBe(true)
    expect(await clearMigrationBackup()).toBe(true)
    expect(idb.mem.has(MIGRATION_KEY)).toBe(false)
    expect(await readMigrationBackup()).toEqual({ ok: false, reason: 'none' })
  })

  it('清不掉时返回 false —— 不能默默报成功，否则用户以为清了、下次它还在', async () => {
    globalThis.localStorage = fakeLocalStorage({ throwOnRemove: true })
    expect(await clearMigrationBackup()).toBe(false)
  })
})

describe('migrationBackupPayload：导出的那份要能直接导入回去', () => {
  it('盖上的是**来源版本**，不是当前版本', () => {
    const p = migrationBackupPayload(snapshot({ from: 1 }), BACKUP_VERSION)
    expect(p.schemaVersion).toBe(1)
    expect(p.version).toBe(BACKUP_VERSION)
    expect(p.exportedAt).toBeTruthy()
  })

  it('from 缺失/是垃圾时退到 1（与 migrateBackup 的「缺失按 v1」同一口径）', () => {
    expect(migrationBackupPayload(snapshot({ from: 0 }), BACKUP_VERSION).schemaVersion).toBe(1)
    expect(migrationBackupPayload(snapshot({ from: undefined }), BACKUP_VERSION).schemaVersion).toBe(1)
  })

  it('**关键**：v1 的旧键名会被正常搬过去 —— 盖当前版本号就会漏掉这一步', () => {
    const p = migrationBackupPayload(snapshot({
      from: 1,
      data: { students: [{ id: 's1' }], compAwards: [{ id: 'a1' }], compWorks: [{ id: 'w1' }] }
    }), BACKUP_VERSION)
    const { data, fromVersion, steps } = migrateBackup(p)
    expect(fromVersion).toBe(1)
    expect(steps).toEqual(['v1→v2', 'v2→v3', 'v3→v4', 'v4→v5', 'v5→v6', 'v6→v7', 'v7→v8', 'v8→v9', 'v9→v10'])
    expect(data.comp_awards).toEqual([{ id: 'a1' }])
    expect(data.comp_works).toEqual([{ id: 'w1' }])
    expect(data.compAwards).toBeUndefined()
  })

  it('摘掉 _savedAt —— 那是本地落盘的内部字段，导出格式里从来不写它', () => {
    const p = migrationBackupPayload(snapshot({
      data: { students: [{ id: 's1' }], settings: {}, _savedAt: 1_700_000_000_000 }
    }), BACKUP_VERSION)
    expect(p._savedAt).toBeUndefined()
    expect(p.students).toHaveLength(1)
  })

  it('整份数据的其它栏目原样带着走（不因为加信封就少点什么）', () => {
    const p = migrationBackupPayload(snapshot({
      data: { students: [{ id: 's1' }], talks: [{ id: 't1' }], settings: { userName: '王老师' } }
    }), BACKUP_VERSION)
    expect(p.students).toHaveLength(1)
    expect(p.talks).toHaveLength(1)
    expect(p.settings.userName).toBe('王老师')
  })

  it('from 等于当前版本时导入是幂等的（不会因为多跑一遍而改坏东西）', () => {
    const p = migrationBackupPayload(snapshot({
      from: SCHEMA_VERSION,
      data: { students: [{ id: 's1' }], comp_awards: [{ id: 'a1' }] }
    }), BACKUP_VERSION)
    const { data, steps } = migrateBackup(p)
    expect(steps).toEqual([])
    expect(data.comp_awards).toEqual([{ id: 'a1' }])
  })
})

describe('常量：落点名字只在一处定义', () => {
  it('库名/仓库名/键名都导出且非空（写读两侧靠它们对齐）', () => {
    for (const v of [MIGRATION_DB, MIGRATION_STORE, MIGRATION_KEY, PRE_MIGRATION_KEY]) {
      expect(typeof v).toBe('string')
      expect(v.length).toBeGreaterThan(0)
    }
  })
})
