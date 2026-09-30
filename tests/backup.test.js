import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  buildBackupPayload,
  validateBackup,
  applyBackup,
  BACKUP_VERSION,
  BACKUP_COLLECTIONS,
  BACKUP_OBJECTS
} from '../src/renderer/src/utils/backup.js'
import { useAppStore } from '../src/renderer/src/stores/appStore.js'

/**
 * 备份字段集与导入落盘 —— 两个真实缺陷的回归测试。
 *
 * 收敛之前，导出/导入有两份独立实现（Settings.vue 一份、Backup.vue 一份），
 * 于是：
 *   1. 设置页导出的备份**缺字段**（zongce / custom / seatPlan / logs /
 *      conversations），从设置页导出再到别处导入会静默丢数据；
 *   2. 两条路径都只改内存不落盘，提示"导入成功"、重启后数据全丢。
 *
 * 所以这里最重要的一条不是"函数返回了数组"，而是**字段集必须和 store 快照
 * 逐一对齐** —— 以后往 store 里加一个集合却忘了加进 BACKUP_COLLECTIONS，
 * 测试要当场红，而不是等用户导出一次才发现少东西。
 *
 * 假 store 只有 restoreFromSnapshot 是必需的：buildBackupPayload 读属性，
 * applyBackup 只调它。
 */

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('备份字段集', () => {
  it('与 store 快照的字段集完全一致（多一个少一个都算错）', () => {
    const store = useAppStore()
    const snapshotKeys = new Set(Object.keys(store.getSnapshot()))
    const backupKeys = new Set([...BACKUP_COLLECTIONS, ...BACKUP_OBJECTS])

    // 防空转：两个空集合比差值也"相等"。store 起不来时这条会先炸。
    expect(snapshotKeys.size).toBeGreaterThan(25)

    const 只在快照里 = [...snapshotKeys].filter(k => !backupKeys.has(k))
    const 只在备份里 = [...backupKeys].filter(k => !snapshotKeys.has(k))

    // 报出具体差集，别只给一句 toEqual 失败
    expect({ 只在快照里, 只在备份里 }).toEqual({ 只在快照里: [], 只在备份里: [] })
  })

  it('集合与对象不重名', () => {
    const overlap = BACKUP_COLLECTIONS.filter(k => BACKUP_OBJECTS.includes(k))
    expect(overlap).toEqual([])
  })

  it('payload 覆盖全部字段，且带上版本号与导出时间', () => {
    const store = useAppStore()
    const payload = buildBackupPayload(store)
    expect(payload.version).toBe(BACKUP_VERSION)
    expect(typeof payload.exportedAt).toBe('string')
    for (const key of BACKUP_COLLECTIONS) expect(Array.isArray(payload[key])).toBe(true)
    for (const key of BACKUP_OBJECTS) expect(typeof payload[key]).toBe('object')
  })

  it('store 缺字段时兜底成空数组/空对象，而不是 undefined', () => {
    // 以前是 payload[key] = store[key]，缺字段就带个 undefined 进 JSON，
    // 导入侧 Array.isArray(undefined) 为假，统计里悄悄变成 0。
    const payload = buildBackupPayload({})
    for (const key of BACKUP_COLLECTIONS) expect(payload[key]).toEqual([])
    for (const key of BACKUP_OBJECTS) expect(payload[key]).toEqual({})
  })

  it('不改动源 store 的数据（只读）', () => {
    const students = [{ id: 's1' }]
    const store = { students, settings: { a: 1 } }
    const payload = buildBackupPayload(store)
    expect(payload.students).toBe(students)
    expect(store.students).toHaveLength(1)
  })
})

describe('备份校验', () => {
  it('拒绝非对象、数组、null', () => {
    for (const bad of [null, undefined, 'not json', 42, [], true]) {
      const r = validateBackup(bad)
      expect(r.ok, `${JSON.stringify(bad)} 应当被拒绝`).toBe(false)
      expect(typeof r.error).toBe('string')
    }
  })

  it('一个可识别集合都没有就拒绝', () => {
    expect(validateBackup({ version: '1.0.0' }).ok).toBe(false)
    expect(validateBackup({ foo: [], bar: {} }).ok).toBe(false)
  })

  it('宽进：只要有一个可识别集合就接受', () => {
    expect(validateBackup({ students: [] }).ok).toBe(true)
    // 单个字段类型不对由 restoreFromSnapshot 兜底，不在这里拦
    expect(validateBackup({ students: 'oops', tasks: [] }).ok).toBe(true)
  })
})

describe('导入落盘（回归：以前只改内存，重启后数据全丢）', () => {
  it('applyBackup 返回前，restoreFromSnapshot 必须已经跑完', async () => {
    const order = []
    const store = {
      restoreFromSnapshot: async () => {
        await new Promise(r => setTimeout(r, 5))
        order.push('restore-done')
      }
    }
    const p = applyBackup(store, { students: [{ id: 's1' }] })
    order.push('called')
    await p
    order.push('awaited')
    // 如果 applyBackup 没 await 内部落盘，这里会是 ['called','awaited','restore-done']
    expect(order).toEqual(['called', 'restore-done', 'awaited'])
  })

  it('await 之后落盘标记已置位', async () => {
    let persisted = false
    const store = {
      restoreFromSnapshot: async () => {
        await new Promise(r => setTimeout(r, 5))
        persisted = true
      }
    }
    await applyBackup(store, { students: [] })
    expect(persisted).toBe(true)
  })

  it('校验不通过时不动 store', async () => {
    const restoreFromSnapshot = vi.fn()
    const r = await applyBackup({ restoreFromSnapshot }, { nothing: 1 })
    expect(r.ok).toBe(false)
    expect(restoreFromSnapshot).not.toHaveBeenCalled()
  })

  it('stats 只数数组长度，缺失字段记 0', async () => {
    const store = { restoreFromSnapshot: async () => {} }
    const r = await applyBackup(store, {
      students: [{ id: 's1' }, { id: 's2' }],
      tasks: [{ id: 't1' }],
      talks: 'oops'
    })
    expect(r.ok).toBe(true)
    expect(r.stats.students).toBe(2)
    expect(r.stats.tasks).toBe(1)
    expect(r.stats.talks).toBe(0)
    expect(r.stats.psych).toBe(0)
    // 每个可识别集合都有键，界面上的"共恢复 N 名学生"才拿得到数
    for (const key of BACKUP_COLLECTIONS) expect(r.stats).toHaveProperty(key)
  })
})

describe('端到端：导出再导入不丢数据', () => {
  it('快照 → payload → applyBackup，每个字段都原样回去', async () => {
    const src = useAppStore()
    src.students.push({ id: 's1', name: '张伟' })
    src.comp_awards.push({ id: 'a1', name: '一等奖' })
    src.settings = { ...src.settings, lastBackupAt: '2026-09-30T00:00:00.000Z' }

    const payload = buildBackupPayload(src)
    // 走一遍 JSON，模拟真的存盘再读回来
    const onDisk = JSON.parse(JSON.stringify(payload))

    setActivePinia(createPinia())
    const dst = useAppStore()
    const restored = []
    dst.restoreFromSnapshot = async (data) => {
      // 真实实现由 appStore 提供，这里只验证"传进去的东西是全的"
      restored.push(data)
    }

    const r = await applyBackup(dst, onDisk)
    expect(r.ok).toBe(true)
    expect(r.stats.students).toBe(1)
    expect(r.stats.comp_awards).toBe(1)
    expect(restored[0].comp_awards).toEqual([{ id: 'a1', name: '一等奖' }])
    expect(restored[0].settings.lastBackupAt).toBe('2026-09-30T00:00:00.000Z')
  })
})
