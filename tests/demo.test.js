import { describe, it, expect, vi, afterEach } from 'vitest'
import { generateDemoData, DEMO_COLLECTION_PARTITION } from '../src/renderer/src/utils/demo.js'
import { BACKUP_COLLECTIONS, BACKUP_OBJECTS } from '../src/renderer/src/utils/backup.js'
import { buildContext } from '../src/renderer/src/utils/alertRules.js'
import { attStartDate, isAbsent } from '../src/renderer/src/utils/attendanceFields.js'

/**
 * 「生成示例数据」的替换语义。
 *
 * 首页那个按钮的确认框写的是"将清空现有数据"，所以这个函数的契约是**整体替换**，
 * 不是合并：凡是它不生成的集合都必须清空。以前它只清了自己会赋值的那 26 项，
 * 剩下的原样留着 —— 其中 `alumni` 会污染 `studentByName`（先查在读再查往届），
 * 于是考勤/成绩/宿舍/档案抽屉按姓名找学生时会命中上一批的残留数据。
 */
describe('generateDemoData —— 生成前先清干净', () => {
  afterEach(() => vi.restoreAllMocks())

  const JUNK = (key) => [{ id: `junk_${key}`, studentName: '旧数据', name: '旧数据' }]

  /** 一个"每个集合都塞了旧数据"的 store —— 真实用户点这个按钮前就是这个样子 */
  function makeJunkStore() {
    const store = { markDirty: vi.fn() }
    for (const k of BACKUP_COLLECTIONS) store[k] = JUNK(k)
    for (const k of BACKUP_OBJECTS) store[k] = { junkFromPreviousRun: true }
    return store
  }

  // 生成时的自检会往控制台打警告（示例数据本来就是造出来的），别把测试输出弄脏
  const generate = (store, options) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    return generateDemoData(store, options)
  }

  it('生成过的集合里不留旧数据', () => {
    const store = makeJunkStore()
    generate(store, { studentCount: 40 })
    for (const k of DEMO_COLLECTION_PARTITION.generatedCollections) {
      expect(store[k].some(r => r.id === `junk_${k}`), `${k} 里还有旧数据`).toBe(false)
    }
    expect(store.settings.junkFromPreviousRun).toBe(true) // settings 是合并，见下
  })

  it('没生成过的集合一并清空（这是本次修的 G9）', () => {
    const store = makeJunkStore()
    generate(store, { studentCount: 40 })
    for (const k of DEMO_COLLECTION_PARTITION.clearedCollections) {
      expect(store[k], `${k} 没被清空`).toEqual([])
    }
    for (const k of DEMO_COLLECTION_PARTITION.clearedObjects) {
      expect(store[k], `${k} 没被清空`).toEqual({})
    }
  })

  it('清空过的集合也要标脏，否则那份"空"不会落盘', () => {
    const store = makeJunkStore()
    generate(store, { studentCount: 40 })
    for (const k of [
      ...DEMO_COLLECTION_PARTITION.clearedCollections,
      ...DEMO_COLLECTION_PARTITION.clearedObjects
    ]) {
      expect(store.markDirty, `${k} 没标脏`).toHaveBeenCalledWith(k)
    }
  })

  it('旧往届生不再污染 studentByName', () => {
    const store = makeJunkStore()
    store.alumni = [{ id: 'old_a1', name: '张三', class: '老班级' }]
    generate(store, { studentCount: 40 })
    // 生成的示例学生里可能有同名的人，但绝不能是那条残留的往届记录
    const hit = store.alumni.find(a => a.id === 'old_a1')
    expect(hit).toBeUndefined()
    expect(store.alumni).toEqual([])
  })

  it('settings 是合并而不是重置 —— 主题/隐私开关是用户偏好，不该被示例数据清掉', () => {
    const store = makeJunkStore()
    store.settings = { theme: 'dark', privacyMode: true }
    generate(store, { studentCount: 40 })
    expect(store.settings.theme).toBe('dark')
    expect(store.settings.privacyMode).toBe(true)
    expect(store.settings.grade).toBe('2024级') // 同时写入了演示用到的字段
  })
})

describe('生成清单的完整性（防止以后新增集合又被漏掉）', () => {
  const { generatedCollections, clearedCollections, generatedObjects, clearedObjects } =
    DEMO_COLLECTION_PARTITION

  it('数组型集合恰好被划分完：生成 + 清空 = backup.js 的全部集合', () => {
    expect([...generatedCollections, ...clearedCollections].sort())
      .toEqual([...BACKUP_COLLECTIONS].sort())
  })

  it('对象型字段同理', () => {
    expect([...generatedObjects, ...clearedObjects].sort())
      .toEqual([...BACKUP_OBJECTS].sort())
  })

  it('两张表不重叠', () => {
    const all = [...generatedCollections, ...clearedCollections]
    expect(new Set(all).size).toBe(all.length)
    const objs = [...generatedObjects, ...clearedObjects]
    expect(new Set(objs).size).toBe(objs.length)
  })
})

/**
 * 写入方 → 读取方 的字段一致性。
 *
 * 这一组的存在理由，是 B1 那类 bug **结构上测不出来**：考勤的写入方
 * （demo.js / Attendance.vue）写 `type` / `startDate`，而读取方
 * （alertRules.js）读 `date` / `status`，两边各自都有测试、各自都过，
 * 合起来却是"预警规则永不触发"。
 *
 * 所以这里不手抄任何字段名 —— 直接**跑真实的生成器**，把它产出的记录
 * 丢给真实的读取方，只看结果对不对。字段再漂一次，这里就会红。
 */
describe('示例数据 → 预警引擎：字段一致性（B1 的回归护栏）', () => {
  afterEach(() => vi.restoreAllMocks())

  /** 用真实生成器造一份数据，返回 store */
  function demoStore() {
    const store = { markDirty: vi.fn(), settings: {} }
    for (const k of BACKUP_COLLECTIONS) store[k] = []
    for (const k of BACKUP_OBJECTS) store[k] = {}
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    generateDemoData(store, { studentCount: 60 })
    return store
  }

  it('生成器确实写的是 type/startDate 这套字段（不是 date/status）', () => {
    const store = demoStore()
    expect(store.attendance.length).toBeGreaterThan(0)
    const withNewSchema = store.attendance.filter(a => a.type && attStartDate(a)).length
    const withOldSchema = store.attendance.filter(a => a.status || (a.date && !a.startDate)).length
    expect(withNewSchema).toBe(store.attendance.length)
    expect(withOldSchema).toBe(0)
  })

  it('预警引擎读得懂生成器的输出：有考勤记录的学生必须算出出勤率', () => {
    const store = demoStore()

    // 用「最近一条考勤所在的月份」而不是固定"本月"：生成器的"本周示例数据"
    // 是按当前周铺的，跨月那一周里上个月的那几天不算本月，写死本月会偶发空集。
    const latest = store.attendance.map(attStartDate).filter(Boolean).sort().at(-1)
    const month = latest.slice(0, 7)
    const recorded = new Set(
      store.attendance.filter(a => attStartDate(a).startsWith(month)).map(a => a.studentId)
    )
    expect(recorded.size).toBeGreaterThan(0) // 样本非空，否则下面等于空比空

    const ctxs = buildContext(store)
    for (const c of ctxs) {
      if (!recorded.has(c.id)) continue
      // 旧实现这里恒为 -1（`.startsWith` 作用在 undefined 上），
      // 于是 answer.js 会说"本月还没有考勤记录"，规则也永不触发。
      expect(c.monthAttendanceRate, `${c.name} 的出勤率没算出来`).toBeGreaterThanOrEqual(0)
    }
  })

  it('预警引擎数得出缺勤：每个学生的 consecutiveAbsent 与独立算出的期望值逐人相等', () => {
    const store = demoStore()

    // 测试侧按原始记录**独立**算一遍期望值：把每人按日期倒序排，
    // 从最近一条往前数连续的缺勤条数，遇到非缺勤就停。
    // 用的是同一个字段访问器，但算法写在测试里 —— 引擎如果读错了键，
    // 两边就对不上（旧实现读 `a.status`，这里恒为 0 vs 期望的 N）。
    const expected = new Map()
    const byStudent = new Map()
    for (const a of store.attendance) {
      if (!byStudent.has(a.studentId)) byStudent.set(a.studentId, [])
      byStudent.get(a.studentId).push(a)
    }
    let nonVacuous = 0
    for (const [sid, recs] of byStudent) {
      const sorted = [...recs].sort((a, b) =>
        String(attStartDate(b)).localeCompare(String(attStartDate(a))))
      let run = 0
      for (const r of sorted) {
        if (isAbsent(r)) run++
        else break
      }
      expected.set(sid, run)
      if (run > 0) nonVacuous++
    }
    expect(expected.size).toBeGreaterThan(0)
    // 至少有一个人"最近一条就是缺勤"，否则下面等于全 0 比全 0，测不出东西。
    expect(nonVacuous, '示例数据里没有"最近一条是缺勤"的学生，这条测试会变成空比空').toBeGreaterThan(0)

    const ctxs = new Map(buildContext(store).map(c => [c.id, c]))
    for (const [sid, run] of expected) {
      expect(ctxs.get(sid)?.consecutiveAbsent ?? -1, `${sid} 的缺勤数对不上`).toBe(run)
    }
  })

  it('只有考勤记录的学生，也进得了"最近活动记录"', () => {
    const store = demoStore()
    const ctxs = buildContext(store)
    const withAttendance = ctxs.filter(c => store.attendance.some(a => a.studentId === c.id))
    expect(withAttendance.length).toBeGreaterThan(0)
    // 旧实现里考勤日期全被读成 undefined 再被 filter(Boolean) 丢掉，
    // 只有考勤没有谈话的学生 hasRecord 恒为 false。
    for (const c of withAttendance) {
      expect(c.hasRecord, `${c.name} 有考勤却算"无任何记录"`).toBe(true)
    }
  })
})
