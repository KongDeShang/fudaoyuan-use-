import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  PRE_MIGRATION_KEY, readMigrationBackup, migrationBackupInfo,
  clearMigrationBackup, migrationBackupPayload
} from '../src/renderer/src/utils/migrationBackup.js'
import { migrateBackup, SCHEMA_VERSION, BACKUP_VERSION } from '../src/renderer/src/utils/backup.js'

/**
 * 迁移前留底（批次六 · 8c）。
 *
 * 7c 写这份东西的时候只写了"写"这一半：它躺在 localStorage 里，
 * 界面上既看不见也拿不走。这一组测的就是后加的另一半。
 *
 * 最要紧的两条不是"能读出来"，而是：
 *   · **"坏了"不能并进"没有"** —— 前者磁盘上确实有一份、后者压根没留过，
 *     用户该做的事完全不同（去别处找原件 / 本来就没事）。
 *   · 导出的那份**必须能被导入吃回去，并且按它自己的旧版本号升级** ——
 *     盖一个当前的版本号上去会让 v1→v2 的键名搬迁整个跳过，
 *     用户看到的是"导进来了、但科创那两个栏目空了"。
 *
 * vitest 是 node 环境，没有 localStorage，所以每一例都自己搭一个内存版。
 */

function fakeLocalStorage({ throwOnGet = false, throwOnRemove = false } = {}) {
  const mem = new Map()
  return {
    getItem: (k) => { if (throwOnGet) throw new Error('存储被禁用'); return mem.has(k) ? mem.get(k) : null },
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => { if (throwOnRemove) throw new Error('只读'); mem.delete(k) },
    clear: () => mem.clear(),
    _mem: mem
  }
}

/** 一份留底的原样形状（与 appStore.snapshotBeforeMigration 写的一致） */
const snapshot = (over = {}) => ({
  at: 1_700_000_000_000,
  from: 1,
  to: 2,
  steps: ['v1→v2'],
  data: { students: [{ id: 's1', name: '张伟' }], settings: { schemaVersion: 1 } },
  ...over
})

const put = (obj) => globalThis.localStorage.setItem(PRE_MIGRATION_KEY, JSON.stringify(obj))

beforeEach(() => { globalThis.localStorage = fakeLocalStorage() })
afterEach(() => { delete globalThis.localStorage; vi.restoreAllMocks() })

describe('readMigrationBackup：三种"没有"必须分开', () => {
  it('没留过底 → none（不是错误，是正常的）', () => {
    expect(readMigrationBackup()).toEqual({ ok: false, reason: 'none' })
  })

  it('键在、内容是坏 JSON → corrupt，并带上是哪儿坏了', () => {
    globalThis.localStorage.setItem(PRE_MIGRATION_KEY, '{ 这不是 JSON')
    const r = readMigrationBackup()
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('corrupt')
    expect(r.error).toBeTruthy()
  })

  it('键在、JSON 也解析得动，但不是一份留底（缺 data）→ 同样算 corrupt', () => {
    put({ at: 123, from: 1 })
    expect(readMigrationBackup()).toMatchObject({ ok: false, reason: 'corrupt' })
  })

  it('localStorage 整个用不了 → unavailable，而不是"没有留底"', () => {
    globalThis.localStorage = fakeLocalStorage({ throwOnGet: true })
    const r = readMigrationBackup()
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('unavailable')
    expect(r.error).toMatch(/禁用/)
  })

  it('正常的一份 → 原样交回，且带上写进去的那串原文', () => {
    put(snapshot())
    const r = readMigrationBackup()
    expect(r.ok).toBe(true)
    expect(r.from).toBe(1)
    expect(r.to).toBe(2)
    expect(r.steps).toEqual(['v1→v2'])
    expect(r.data.students).toHaveLength(1)
    expect(JSON.parse(r.raw).at).toBe(1_700_000_000_000)
  })
})

describe('migrationBackupInfo：给界面看的那份概况', () => {
  it('条数只数"真数据"——留底里躺着的日志和 AI 对话不算', () => {
    put(snapshot({
      data: {
        students: [{ id: 's1' }, { id: 's2' }],
        talks: [{ id: 't1' }],
        logs: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }],
        conversations: [{ id: 'c1' }],
        drafts: [{ id: 'd1' }]
      }
    }))
    expect(migrationBackupInfo().rows).toBe(3)
  })

  it('字节数算的是真正写进去的那串（UTF-8），不是重新序列化一遍的长度', () => {
    put(snapshot())
    const info = migrationBackupInfo()
    const raw = globalThis.localStorage.getItem(PRE_MIGRATION_KEY)
    // 含中文 → 字节数必然大于字符数；若实现里拿 String.length 当字节数，
    // 这里就会相等（那是"这个键占了多少"的一个假数字）
    expect(info.bytes).toBeGreaterThan(raw.length)
  })

  it('纯 ASCII 时两者相等（说明上一条的"大于"确实来自多字节字符）', () => {
    // steps 里那支箭头 `→` 也是多字节的 —— 想造一份真正全是 ASCII 的留底，
    // 它也得一起清掉（第一版就是这么被自己的用例抓到的）
    globalThis.localStorage.setItem(PRE_MIGRATION_KEY, JSON.stringify(snapshot({
      steps: [],
      data: { students: [{ id: 'a' }] }
    })))
    const raw = globalThis.localStorage.getItem(PRE_MIGRATION_KEY)
    expect(migrationBackupInfo().bytes).toBe(raw.length)
  })

  it('概况里**不带 data** —— 界面一个字段都用不上，递出去只会被复制来复制去', () => {
    put(snapshot())
    expect(migrationBackupInfo().data).toBeUndefined()
  })

  it('三种"没有"原样透传，不在这里被抹平成一个 null', () => {
    expect(migrationBackupInfo()).toEqual({ ok: false, reason: 'none' })
    globalThis.localStorage.setItem(PRE_MIGRATION_KEY, 'x')
    expect(migrationBackupInfo().reason).toBe('corrupt')
  })
})

describe('clearMigrationBackup', () => {
  it('清掉之后就是真的没有（再读是 none，不是 corrupt）', () => {
    put(snapshot())
    expect(clearMigrationBackup()).toBe(true)
    expect(readMigrationBackup()).toEqual({ ok: false, reason: 'none' })
  })

  it('清不掉时返回 false —— 不能默默报成功，否则用户以为清了、下次它还在', () => {
    globalThis.localStorage = fakeLocalStorage({ throwOnRemove: true })
    expect(clearMigrationBackup()).toBe(false)
  })
})

describe('migrationBackupPayload：导出的那份要能直接导入回去', () => {
  it('盖上的是**来源版本**，不是当前版本', () => {
    const p = migrationBackupPayload(snapshot({ from: 1 }), BACKUP_VERSION)
    expect(p.schemaVersion).toBe(1)
    expect(p.version).toBe(BACKUP_VERSION)
    expect(p.exportedAt).toBeTruthy()
  })

  it('from 缺失/是垃圾时退到 1（与 migrateBackup 的"缺失按 v1"同一口径）', () => {
    expect(migrationBackupPayload(snapshot({ from: 0 }), BACKUP_VERSION).schemaVersion).toBe(1)
    expect(migrationBackupPayload(snapshot({ from: undefined }), BACKUP_VERSION).schemaVersion).toBe(1)
  })

  it('**关键**：v1 的旧键名会被正常搬过去 —— 盖当前版本号就会漏掉这一步', () => {
    const p = migrationBackupPayload(snapshot({
      from: 1,
      data: { students: [{ id: 's1' }], compAwards: [{ id: 'a1' }], compWorks: [{ id: 'w1' }] }
    }), BACKUP_VERSION)

    // 导入时走的是这条路（backup.js 的 migrateBackup）
    const { data, fromVersion, steps } = migrateBackup(p)
    expect(fromVersion).toBe(1)
    expect(steps).toEqual(['v1→v2', 'v2→v3'])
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
