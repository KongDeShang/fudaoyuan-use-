import { describe, it, expect, vi } from 'vitest'
import {
  dataVersionOf,
  planMigration,
  withDataVersion,
  migrateLoadedData,
  DATA_VERSION_FIELD
} from '../src/renderer/src/utils/dataMigration.js'
import { SCHEMA_VERSION, SCHEMA_MIGRATIONS } from '../src/renderer/src/utils/backup.js'

/**
 * 批次五 · 7c：启动时的数据结构迁移。
 *
 * 这块的验收标准（计划里写死的两条）是：
 *   · 旧 schemaVersion 的数据 → 启动自动迁移 → 升级成功
 *   · **模拟迁移失败 → 回滚且原数据完整**
 *
 * 所以这里最要紧的一条不是"迁移函数被调用了"，而是**失败时原数据一个字节没动**。
 * 迁移是本项目唯一一处"自动改写用户数据"的代码，它的失败语义必须是
 * "什么都没发生"，而不是"改了一半"。
 *
 * 用注入的假迁移表（不碰真的 SCHEMA_MIGRATIONS）：
 * 真表当前是空的，拿它测等于什么都没测；而假表能把每条分支都走到。
 */

const FAKE_MIGRATIONS = {
  1: (d) => ({ ...d, students: (d.students || []).map(s => ({ ...s, name: s.name || '未命名' })), 痕迹: [1] }),
  2: (d) => ({ ...d, 痕迹: [...(d.痕迹 || []), 2] })
}

const seed = (version) => ({
  students: [{ id: 's1', name: '张伟', class: '计算机2班' }],
  talks: [{ id: 't1' }],
  settings: version === undefined ? { school: '石家庄铁道大学' } : { school: '石家庄铁道大学', [DATA_VERSION_FIELD]: version },
  _savedAt: 1700000000000
})

describe('dataVersionOf / planMigration', () => {
  it('没有版本号一律当 v1（与备份文件的 migrateBackup 同口径）', () => {
    expect(dataVersionOf(seed(undefined))).toBe(1)
    expect(dataVersionOf({})).toBe(1)
    expect(dataVersionOf(null)).toBe(1)
    // 垃圾值也不许变成 NaN 传下去
    expect(dataVersionOf({ settings: { schemaVersion: 'abc' } })).toBe(1)
    expect(dataVersionOf({ settings: { schemaVersion: 0 } })).toBe(1)
    expect(dataVersionOf({ settings: { schemaVersion: -3 } })).toBe(1)
  })

  it('读出真实版本号（小数按整数版本处理）', () => {
    expect(dataVersionOf(seed(3))).toBe(3)
    expect(dataVersionOf({ settings: { schemaVersion: '4' } })).toBe(4)
    expect(dataVersionOf({ settings: { schemaVersion: 2.7 } })).toBe(2)
  })

  it('按 from→to 排出步骤，缺函数就停在那儿（不跳过）', () => {
    expect(planMigration(1, 3, FAKE_MIGRATIONS).map(s => `${s.from}->${s.to}`)).toEqual(['1->2', '2->3'])
    expect(planMigration(3, 3, FAKE_MIGRATIONS)).toEqual([])
    // 缺 2 的函数：只到 1->2 为止。跳过会把 v1 的数据当 v3 用
    expect(planMigration(1, 3, { 1: FAKE_MIGRATIONS[1] }).map(s => s.to)).toEqual([2])
  })

  it('真表里的每一步都能被排出来（SCHEMA_VERSION 与 SCHEMA_MIGRATIONS 没有脱节）', () => {
    // 这条是给未来的人提个醒：改了 SCHEMA_VERSION 就必须补升级函数，
    // 否则启动时那条迁移会被静默跳过（planMigration 只排登记过的步骤）。
    const steps = planMigration(1, SCHEMA_VERSION, SCHEMA_MIGRATIONS)
    expect(steps).toHaveLength(SCHEMA_VERSION - 1)
  })

    it('升级链断档时 migrateLoadedData 必须失败，且不许盖上目标版本号', async () => {
      // 只登记 v1 的函数、目标却是 v3：步骤只能排到 1->2。
      // 改动前这里是「跑完 1->2 再盖 v3」—— 数据被标成 v3 之后，此后每次启动都走
      // 「版本已对齐」的捷径，被跳过的 2->3 永远不再执行（评审 0.5）。
      const data = seed(1)
      const r = await migrateLoadedData(data, { migrations: { 1: FAKE_MIGRATIONS[1] }, to: 3 })
      expect(r.ok).toBe(false)
      expect(r.kind).toBe('failed')
      expect(r.error).toContain('升级链断了')
      expect(r.data).toBe(null)
      // 契约①：原数据一个字节没动
      expect(dataVersionOf(data)).toBe(1)
      expect(data.痕迹).toBeUndefined()
    })
})

describe('migrateLoadedData：正常迁移', () => {
  it('旧版本数据被逐级升级并盖上版本号', async () => {
    const data = seed(1)
    const r = await migrateLoadedData(data, { migrations: FAKE_MIGRATIONS, to: 3 })

    expect(r.ok).toBe(true)
    expect(r.kind).toBe('migrated')
    expect(r.changed).toBe(true)
    expect(r.from).toBe(1)
    expect(r.steps).toEqual(['v1→v2', 'v2→v3'])
    expect(r.data.痕迹).toEqual([1, 2])
    expect(r.data.settings[DATA_VERSION_FIELD]).toBe(3)
    // 非迁移字段原样带过来
    expect(r.data.talks).toEqual([{ id: 't1' }])
    expect(r.data.settings.school).toBe('石家庄铁道大学')
    expect(r.data._savedAt).toBe(1700000000000)
  })

  it('没有版本号的旧库也能迁（缺失 = v1）', async () => {
    const r = await migrateLoadedData(seed(undefined), { migrations: FAKE_MIGRATIONS, to: 2 })
    expect(r.kind).toBe('migrated')
    expect(r.data.students[0].name).toBe('张伟')
    expect(r.data.settings[DATA_VERSION_FIELD]).toBe(2)
  })

  it('版本已经对齐 → 什么都不做，且返回的仍是同一份数据', async () => {
    const data = seed(2)
    const r = await migrateLoadedData(data, { migrations: FAKE_MIGRATIONS, to: 2 })
    expect(r).toMatchObject({ ok: true, kind: 'none', changed: false, data })
  })

  it('全新安装（没有数据）不迁、也不打版本号', async () => {
    const r = await migrateLoadedData(null, { migrations: FAKE_MIGRATIONS, to: 2 })
    expect(r).toMatchObject({ ok: true, kind: 'none', changed: false, data: null })
  })

  it('迁移前的备份钩子拿到的是**原样**的旧数据', async () => {
    const data = seed(1)
    const backup = vi.fn(async () => {})
    await migrateLoadedData(data, { migrations: FAKE_MIGRATIONS, to: 3, backup })

    expect(backup).toHaveBeenCalledTimes(1)
    const arg = backup.mock.calls[0][0]
    expect(arg.from).toBe(1)
    expect(arg.steps).toEqual(['v1→v2', 'v2→v3'])
    expect(arg.data.settings[DATA_VERSION_FIELD]).toBe(1)
    expect(arg.data.痕迹).toBeUndefined()
  })

  it('不需要迁移时不叫备份（别白写一份文件）', async () => {
    const backup = vi.fn(async () => {})
    await migrateLoadedData(seed(2), { migrations: FAKE_MIGRATIONS, to: 2, backup })
    await migrateLoadedData(null, { migrations: FAKE_MIGRATIONS, to: 2, backup })
    expect(backup).not.toHaveBeenCalled()
  })
})

describe('migrateLoadedData：失败一律"什么都没发生"', () => {
  it('某一步抛错 → ok:false、data 为 null，且**传进来的那份原数据完好**', async () => {
    const data = seed(1)
    const before = JSON.parse(JSON.stringify(data))
    const boom = {
      1: (d) => ({ ...d, 痕迹: [1] }),
      2: () => { throw new Error('字段搬不动') }
    }
    const r = await migrateLoadedData(data, { migrations: boom, to: 3 })

    expect(r.ok).toBe(false)
    expect(r.kind).toBe('failed')
    expect(r.failedAt).toBe(3)
    expect(r.error).toMatch(/升级到 v3 时失败：字段搬不动/)
    // data:null 的含义是"用你手里那份"，不是"数据没了"
    expect(r.data).toBeNull()
    // 契约①：原数据一个字节没动
    expect(data).toEqual(before)
    expect(data.痕迹).toBeUndefined()
    expect(data.settings[DATA_VERSION_FIELD]).toBe(1)
    // 已经跑完的步骤如实记着（排查"崩在第几步"要看它）
    expect(r.steps).toEqual(['v1→v2'])
  })

  it('迁移函数原地改（不返回对象）也算数 —— 两种写法都收', async () => {
    const inPlace = { 1: (d) => { d.痕迹 = [1] } }
    const r = await migrateLoadedData(seed(1), { migrations: inPlace, to: 2 })
    expect(r.ok).toBe(true)
    expect(r.data.痕迹).toEqual([1])
  })

  it('备份没做成 → **根本不开始迁移**（没有退路就不动数据）', async () => {
    const data = seed(1)
    const up = vi.fn((d) => d)
    const r = await migrateLoadedData(data, {
      migrations: { 1: up },
      to: 2,
      backup: async () => { throw new Error('配额满了') }
    })

    expect(r.ok).toBe(false)
    expect(r.kind).toBe('backup-failed')
    expect(r.error).toMatch(/备份没做成.*配额满了/)
    expect(up).not.toHaveBeenCalled()
    expect(dataVersionOf(data)).toBe(1)
  })

  it('库比程序新（用户装回了旧版）→ 不降级、不改数据，只报原因', async () => {
    const data = seed(9)
    const r = await migrateLoadedData(data, { migrations: FAKE_MIGRATIONS, to: 2 })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('ahead')
    expect(r.error).toMatch(/v9.*只认到 v2/)
    expect(r.data).toBeNull()
    expect(dataVersionOf(data)).toBe(9)
  })

  it('数据不是对象（库里被写坏了）→ 如实说不认识，不硬迁', async () => {
    for (const bad of ['x', 42, []]) {
      const r = await migrateLoadedData(bad, { migrations: FAKE_MIGRATIONS, to: 2 })
      expect(r.ok).toBe(false)
      expect(r.kind).toBe('unreadable')
    }
  })
})

describe('withDataVersion：只换版本号，别的不碰', () => {
  it('返回新对象、settings 也换新，原对象不受影响', () => {
    const data = seed(1)
    const next = withDataVersion(data, 2)
    expect(next).not.toBe(data)
    expect(next.settings).not.toBe(data.settings)
    expect(next.settings[DATA_VERSION_FIELD]).toBe(2)
    expect(next.settings.school).toBe('石家庄铁道大学')
    expect(data.settings[DATA_VERSION_FIELD]).toBe(1)
  })

  it('settings 缺失也能盖（不许因为少一个对象就抛）', () => {
    expect(withDataVersion({ students: [] }, 2).settings[DATA_VERSION_FIELD]).toBe(2)
  })
})
