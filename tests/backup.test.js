import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  buildBackupPayload,
  validateBackup,
  applyBackup,
  migrateBackup,
  analyzeBackup,
  labelOf,
  BACKUP_VERSION,
  SCHEMA_VERSION,
  BACKUP_COLLECTIONS,
  BACKUP_OBJECTS,
  COLLECTION_LABELS,
  backupStateOf,
  withBackupFailure,
  withoutBackupFailure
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
    // 静态加密凭据（ADR-013）是持久化内部状态，不是业务数据：快照里有它，
    // 但备份**故意不导**（备份是明文，导出包裹后的 DEK 无意义且会混淆恢复语义）。
    const internalOnly = new Set(['cryptoVault'])

    // 防空转：两个空集合比差值也"相等"。store 起不来时这条会先炸。
    expect(snapshotKeys.size).toBeGreaterThan(25)

    const 只在快照里 = [...snapshotKeys].filter(k => !backupKeys.has(k) && !internalOnly.has(k))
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

  it('不改动源 store 的数据（只读，且不与源共享引用）', () => {
    const students = [{ id: 's1' }]
    const store = { students, settings: { a: 1 } }
    const payload = buildBackupPayload(store)
    expect(payload.students).toEqual(students)
    // 这里**曾经**断言 toBe（同一个数组引用）。现在必须是副本：
    // payload 要过 IPC 的结构化克隆，而响应式代理克隆不了，
    // 所以 buildBackupPayload 末尾做了一次 JSON 往返，必然产生新对象。
    expect(payload.students).not.toBe(students)
    expect(payload.settings).not.toBe(store.settings)
    expect(store.students).toHaveLength(1)
    expect(store.settings).toEqual({ a: 1 })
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

describe('备份结构版本与迁移（G10）', () => {
  it('payload 带上 schemaVersion，而不是只有应用版本号', () => {
    const payload = buildBackupPayload(useAppStore())
    expect(payload.schemaVersion).toBe(SCHEMA_VERSION)
    expect(payload.version).toBe(BACKUP_VERSION)
    // 两者语义不同：app 版本每次发版都变，结构版本只在会读错文件时才 +1
    expect(typeof payload.schemaVersion).toBe('number')
  })

  it('没有 schemaVersion 的老文件按 v1 处理并升级', () => {
    const r = migrateBackup({ students: [] })
    expect(r.fromVersion).toBe(1)
    expect(r.data.schemaVersion).toBe(SCHEMA_VERSION)
    expect(r.steps).toEqual(['v1→v2', 'v2→v3', 'v3→v4', 'v4→v5', 'v5→v6', 'v6→v7', 'v7→v8', 'v8→v9', 'v9→v10'])
  })

  it('v1 的驼峰键名搬成下划线（否则导入后这两个集合会"凭空消失"）', () => {
    // 早期导出代码直接把 store 上的属性名写进文件
    const r = migrateBackup({
      students: [],
      compAwards: [{ id: 'a1' }],
      compWorks: [{ id: 'w1' }]
    })
    expect(r.data.comp_awards).toEqual([{ id: 'a1' }])
    expect(r.data.comp_works).toEqual([{ id: 'w1' }])
    expect(r.data).not.toHaveProperty('compAwards')
    expect(r.data).not.toHaveProperty('compWorks')
  })

  it('已是当前版本的文件不重复迁移', () => {
    const r = migrateBackup({ schemaVersion: SCHEMA_VERSION, students: [] })
    expect(r.steps).toEqual([])
    expect(r.data.schemaVersion).toBe(SCHEMA_VERSION)
  })

  it('来自更新版本的文件不降级、不改写，只标记', () => {
    const r = migrateBackup({ schemaVersion: SCHEMA_VERSION + 1, students: [] })
    expect(r.data.schemaVersion).toBe(SCHEMA_VERSION + 1)
    expect(analyzeBackup(r.data).futureVersion).toBe(true)
  })

  it('脏输入不炸', () => {
    for (const bad of [null, undefined, 'x', 42, []]) {
      expect(() => migrateBackup(bad)).not.toThrow()
      expect(() => analyzeBackup(bad)).not.toThrow()
    }
  })

  it('迁移不改原对象', () => {
    const src = { students: [], compAwards: [{ id: 'a1' }] }
    migrateBackup(src)
    expect(src.compAwards).toEqual([{ id: 'a1' }])
    expect(src).not.toHaveProperty('comp_awards')
  })
})

describe('导入前体检（G7/G8：缺什么必须点名）', () => {
  it('列出备份里没有的集合与对象', () => {
    // 一份只装了学生和工作任务的旧文件
    const info = analyzeBackup({ students: [{ id: 's1' }], tasks: [] })
    expect(info.missingCollections).toContain('timetable')
    expect(info.missingCollections).toContain('comp_works')
    expect(info.missingCollections).toContain('alumni')
    // 对象型（settings）缺失同样要点名 —— 以前清成 {}，首页直接变"未设置姓名"
    expect(info.missingObjects).toContain('settings')
    expect(info.missing).toContain('settings')
    // 有数据的集合不该出现在"将被清空"名单里
    expect(info.missing).not.toContain('students')
  })

  it('集合齐全时缺失名单为空', () => {
    const full = buildBackupPayload(useAppStore())
    const info = analyzeBackup(JSON.parse(JSON.stringify(full)))
    expect(info.missing).toEqual([])
  })

  it('合计条数只数数组，坏类型记 0 不算崩', () => {
    const info = analyzeBackup({ students: [{ id: 's1' }, { id: 's2' }], tasks: 'oops' })
    expect(info.total).toBe(2)
    expect(info.stats.students).toBe(2)
    expect(info.stats.tasks).toBe(0)
  })
})

describe('集合中文名（报告与统计共用一份）', () => {
  it('覆盖每个集合与对象，没有漏登的', () => {
    const missing = [...BACKUP_COLLECTIONS, ...BACKUP_OBJECTS].filter(k => !COLLECTION_LABELS[k])
    expect(missing).toEqual([])
  })

  it('表里没有的键退回键名，不显示 undefined', () => {
    expect(labelOf('students')).toBe('学生档案')
    expect(labelOf('不存在的东西')).toBe('不存在的东西')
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

  it('v1 备份经 applyBackup 后，驼峰集合落到正确的键上', async () => {
    const store = { restoreFromSnapshot: vi.fn(async () => {}) }
    const r = await applyBackup(store, {
      version: '1.0.0',
      students: [{ id: 's1' }],
      compAwards: [{ id: 'a1' }]
    })
    expect(r.ok).toBe(true)
    expect(r.stats.comp_awards).toBe(1)
    expect(store.restoreFromSnapshot.mock.calls[0][0].comp_awards).toEqual([{ id: 'a1' }])
  })
})

describe('导入时学生档案过一遍 normalize（G11）', () => {
  /**
   * 直接打真 store 的 restoreFromSnapshot。
   *
   * node 环境下没有 IndexedDB 也没有 localStorage，函数末尾的
   * flushNow({strict:true}) 必然抛"读取本地数据失败" —— 这是预期的，
   * 因为 refs 是在落盘**之前**赋值的：真正的断言点是"内存里规范化了没有"。
   * 把真实落盘行为交给备份/持久化各自的测试，这里只关心形状。
   */
  // 上面那段失败日志是持久化层如实打的（node 环境确实没有存储），
  // 但三条用例各刷两屏会把真正的失败淹没在噪声里，这里就地静音。
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function restoreAndIgnoreStorage(store, snapshot) {
    await store.restoreFromSnapshot(snapshot).catch(() => {})
  }

  it('下划线字段名被认出来（旧备份/手写 JSON 的常见写法）', async () => {
    const store = useAppStore()
    await restoreAndIgnoreStorage(store, {
      students: [{
        id: 's1',
        student_no: '2023001',
        name: '张伟',
        class_name: '计科1班',
        home_addr: '石家庄',
        dorm_room: '412'
      }]
    })
    const s = store.students[0]
    expect(s.studentNo).toBe('2023001')
    expect(s.class).toBe('计科1班')
    expect(s.homeAddr).toBe('石家庄')
    expect(s.dormRoom).toBe('412')
  })

  it('已有 id 不被换掉，未知字段进 customFields 而不是被丢弃', async () => {
    const store = useAppStore()
    await restoreAndIgnoreStorage(store, {
      students: [{ id: 'stu_keep', name: '李娜', 辅导员备注: '走读' }]
    })
    expect(store.students[0].id).toBe('stu_keep')
    expect(store.students[0].customFields['辅导员备注']).toBe('走读')
  })

  it('往届毕业生不过 normalize —— graduateBatch 必须留在顶层', async () => {
    // normalizeStudent 没有 graduateBatch 这个键，过一遍会被收进 customFields，
    // 而 Alumni.vue 读的是 s.graduateBatch，往届毕业生页会全部退化成"往届"。
    const store = useAppStore()
    await restoreAndIgnoreStorage(store, {
      alumni: [{ id: 's9', name: '王强', graduateBatch: '2026届', graduatedAt: '2026-06-30' }]
    })
    expect(store.alumni[0].graduateBatch).toBe('2026届')
    expect(store.alumni[0].graduatedAt).toBe('2026-06-30')
  })
})

/**
 * 自动备份的状态判定（F5）—— 以前这里**什么都不记**：
 * autoBackupFlow 失败只回一个 `{ ok:false }`，App.vue 的 catch 是空的，
 * 于是"自动备份停在某个只读盘上"在界面上零痕迹。
 *
 * 这一段把判定抽出来单测，是因为它有一个很容易写错的分支：
 * 「失败过」不等于「现在是失败的」。
 */
describe('自动备份状态：backupStateOf / withBackupFailure / withoutBackupFailure', () => {
  const ok = (iso) => ({ lastBackupAt: iso })
  const fail = (iso, error = '没有权限写入「D:\bak」') => ({
    lastBackupFailedAt: iso, lastBackupError: error
  })

  it('从没备份过：everSucceeded=false，且不算失败', () => {
    const s = backupStateOf({})
    expect(s.everSucceeded).toBe(false)
    expect(s.failing).toBe(false)
    expect(s.error).toBe('')
  })

  it('只有成功：everSucceeded=true，不算失败', () => {
    const s = backupStateOf(ok('2026-10-01T02:00:00.000Z'))
    expect(s.everSucceeded).toBe(true)
    expect(s.failing).toBe(false)
  })

  it('失败晚于最后一次成功：算失败（这才是"现在没有新备份"）', () => {
    const s = backupStateOf({
      ...ok('2026-09-01T02:00:00.000Z'),
      ...fail('2026-10-03T02:00:00.000Z')
    })
    expect(s.failing).toBe(true)
    expect(s.error).toBe('没有权限写入「D:\bak」')
  })

  it('成功晚于最后一次失败：不算失败（修好了就不该永远挂红字）', () => {
    const s = backupStateOf({
      ...fail('2026-09-01T02:00:00.000Z'),
      ...ok('2026-10-03T02:00:00.000Z')
    })
    expect(s.failing).toBe(false)
    // 痕迹还在，只是不参与判定 —— 设置页要靠它显示"上次成功：3天前"
    expect(s.error).toBe('没有权限写入「D:\bak」')
  })

  it('从未成功过、只失败过：算失败（不能因为"没有可比的成功时间"就放过去）', () => {
    const s = backupStateOf(fail('2026-10-03T02:00:00.000Z'))
    expect(s.everSucceeded).toBe(false)
    expect(s.failing).toBe(true)
  })

  it('时间戳是垃圾值时按无效处理，不抛异常', () => {
    expect(backupStateOf({ lastBackupAt: '不是日期', lastBackupFailedAt: '也不是' }))
      .toMatchObject({ everSucceeded: false, failing: false })
    expect(backupStateOf(null)).toMatchObject({ everSucceeded: false, failing: false })
  })

  it('withBackupFailure 返回新对象、不改原对象，并补上默认原因', () => {
    const before = { theme: 'dark' }
    const after = withBackupFailure(before, '')
    expect(before.lastBackupError).toBeUndefined()
    expect(after.theme).toBe('dark')
    expect(after.lastBackupError).toBe('未知原因')
    expect(Number.isFinite(new Date(after.lastBackupFailedAt).getTime())).toBe(true)
    expect(backupStateOf(after).failing).toBe(true)
  })

  it('withoutBackupFailure 清掉两个键，但不动其它设置', () => {
    const after = withoutBackupFailure({
      theme: 'dark',
      ...ok('2026-10-01T02:00:00.000Z'),
      ...fail('2026-10-03T02:00:00.000Z')
    })
    expect(after.lastBackupError).toBeUndefined()
    expect(after.lastBackupFailedAt).toBeUndefined()
    expect(after.theme).toBe('dark')
    expect(after.lastBackupAt).toBe('2026-10-01T02:00:00.000Z')
    expect(backupStateOf(after).failing).toBe(false)
  })

  it('没有失败痕迹时 withoutBackupFailure 原样返回（不制造新对象）', () => {
    const same = { theme: 'dark' }
    expect(withoutBackupFailure(same)).toBe(same)
    expect(withoutBackupFailure(null)).toBe(null)
  })
})

/**
 * 备份包必须是**纯数据**（回归测试）。
 *
 * 这条是本批最值钱的一条：`store.students` 拿到的是 Vue 的响应式代理，
 * 而 Electron 的 IPC 走结构化克隆，**代理克隆不了** —— 送过去直接抛
 * "An object could not be cloned."。
 *
 * 具体后果（都是真发生过的）：
 *   · `backup:autoExport` 的调用方 catch 是空的 → 自动备份从第一天起就没成功过，
 *     而界面上一点痕迹都没有（A9 的病根）；
 *   · 「导出全部数据」走同一条路，异常冒到返回值上没人接 → 桌面上点它，
 *     连保存对话框都不弹。
 *
 * 用 structuredClone 做判据而不是"看它像不像普通对象"：那正是 IPC 用的算法，
 * 代理、函数、类实例、Symbol 在里面全都过不去。以后有人往 payload 里塞响应式对象，
 * 这里当场就红。
 */
describe('buildBackupPayload：产物必须能过 IPC 的结构化克隆', () => {
  it('装满了数据的 store，产出的 payload 能被 structuredClone', () => {
    const store = {
      students: [{ id: 's1', name: '张伟', customFields: { 备注: '走读' } }],
      tasks: [{ id: 't1', title: '学业预警排查', subtasks: [{ id: 'x', done: false }] }],
      psych: [{ id: 'p1', records: [{ at: '2026-10-01', level: '关注' }] }],
      conversations: [{ id: 1, role: 'user', content: '问问看' }],
      settings: { userName: '王老师', backupDir: 'D:/bak', nested: { a: [1, 2, 3] } },
      custom: { fields: [{ key: '辅导员备注' }] },
      seatPlan: { rows: 3, cols: 4, assignments: [{ seat: 1, id: 's1' }] }
    }

    const payload = buildBackupPayload(store)

    // 抛异常就是失败
    const cloned = structuredClone(payload)
    expect(cloned.students[0].name).toBe('张伟')
    expect(cloned.settings.backupDir).toBe('D:/bak')
    expect(cloned.seatPlan.rows).toBe(3)
  })

  it('真 Vue 响应式 store 也一样 —— 代理才是这条要防的东西', async () => {
    // 用真 store：上面的假 store 是普通对象，反而测不出"代理过不去"这个病。
    // node 环境没有存储，restore 会抛；这里只关心内存里的形状。
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = useAppStore()
    await store.restoreFromSnapshot({
      students: [{ id: 's1', name: '李娜' }],
      tasks: [{ id: 't1', title: '谈话安排' }]
    }).catch(() => {})
    vi.restoreAllMocks()

    expect(store.students.length).toBe(1)
    const payload = buildBackupPayload(store)
    expect(() => structuredClone(payload)).not.toThrow()
    expect(structuredClone(payload).students[0].name).toBe('李娜')
  })

  it('payload 里不能夹带函数或 undefined（JSON 往返时会被静默丢掉）', () => {
    const store = {
      students: [{ id: 's1', name: '张伟', dropped: undefined, fn: () => 1 }]
    }
    const payload = buildBackupPayload(store)
    expect('dropped' in payload.students[0]).toBe(false)
    expect('fn' in payload.students[0]).toBe(false)
  })
})
