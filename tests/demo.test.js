import { describe, it, expect, vi, afterEach } from 'vitest'
import { generateDemoData, validateDemoData, DEMO_COLLECTION_PARTITION,
  clearDemoData, hasDemoData } from '../src/renderer/src/utils/demo.js'
import fs from 'fs'
import path from 'path'
import { BACKUP_COLLECTIONS, BACKUP_OBJECTS } from '../src/renderer/src/utils/backup.js'
import { buildContext } from '../src/renderer/src/utils/alertRules.js'
import { attStartDate, isAbsent } from '../src/renderer/src/utils/attendanceFields.js'
import { today, termOfDate, weekOfDate, TERM_RULES, TERM_OPTIONS } from '../src/renderer/src/utils/dates.js'
import { ROUTINE_SEED } from '../src/renderer/src/utils/taskRoutines.js'
import {
  ATTENDANCE_TYPES, DISCIPLINE_TYPES, DISCIPLINE_STATUS, DISCIPLINE_REFLECTION,
  WARNHELP_TYPES, WARNHELP_STATUS, LEAVE_STATUS, LEAVE_HOLIDAYS, LEAVE_TRANSPORTS,
  LEAVE_ARRIVE, PSYCH_RISK_LEVELS, PSYCH_MOODS, SAFETY_TYPES, SAFETY_LEVELS,
  SAFETY_STATUS, GRADUATE_STATUS, COMP_LEVELS, COMP_GRADES, COMP_WORK_TYPES,
  COMP_STATUS, ZONGCE_GRADES, DORM_CHECK_LEVELS, MEETING_TYPES, PARTY_KINDS,
  PARTY_STAGES, LEAGUE_STAGES, PCONTACT_WAYS, PCONTACT_RESULTS, TALK_WAYS
} from '../src/renderer/src/utils/constants/status.js'
import {
  HONOR_TYPES, SINGLE_SCHOLARSHIP_TYPES, FINANCE_TYPES, FINANCE_STATUS,
  SCHOLARSHIP_LEVELS
} from '../src/renderer/src/utils/constants/school.js'
import { FOCUS_CATEGORIES } from '../src/renderer/src/utils/constants/dict.js'

/**
 * 「生成示例数据」的替换语义。
 *
 * 首页那个按钮的确认框写的是"将清空现有数据"，所以这个函数的契约是**整体替换**，
 * 不是合并：凡是它不生成的集合都必须清空。以前它只清了自己会赋值的那 26 项，
 * 剩下的原样留着 —— 其中 `alumni` 会污染 `studentByName`（先查在读再查往届），
 * 于是考勤/成绩/宿舍/档案抽屉按姓名找学生时会命中上一批的残留数据。
 */
const ROOT = path.resolve(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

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

  it('旧往届生不再污染 studentByName（DM-4：校友与在读姓名去重）', () => {
    const store = makeJunkStore()
    store.alumni = [{ id: 'old_a1', name: '张三', class: '老班级' }]
    generate(store, { studentCount: 40 })
    // 生成的示例学生里可能有同名的人，但绝不能是那条残留的往届记录
    const hit = store.alumni.find(a => a.id === 'old_a1')
    expect(hit).toBeUndefined()
    // DM-4：校友现在由生成器赋值，且姓名与在读学生去重。
    expect(store.alumni.length).toBeGreaterThan(0)
    const inStudy = new Set(store.students.map(s => s.name))
    expect(store.alumni.every(a => !inStudy.has(a.name))).toBe(true)
  })

  it('settings 是合并而不是重置 —— 主题/隐私开关是用户偏好，不该被示例数据清掉', () => {
    const store = makeJunkStore()
    store.settings = { theme: 'dark', privacyMode: true }
    generate(store, { studentCount: 40 })
    expect(store.settings.theme).toBe('dark')
    expect(store.settings.privacyMode).toBe(true)
    expect(store.settings.grade).toBe('2024级') // 同时写入了演示用到的字段
  })

  it('演示课程包含分项制样例，学生成绩带平时/期末/总评', () => {
    const store = makeJunkStore()
    generate(store, { studentCount: 40 })
    const component = store.courses.find(c => c.gradeMode === 'components')
    expect(component).toBeTruthy()
    const rows = store.scores.filter(s => s.courseId === component.id && Number.isFinite(Number(s.score)))
    expect(rows.length).toBeGreaterThan(0)
    expect(rows[0].usualScore).not.toBe('')
    expect(rows[0].finalScore).not.toBe('')
    expect(rows[0].autoScore).toBe(rows[0].score)
  })

  it('写入一份独立的默认学期事项模板与演示工作区标记，但保留其他个人偏好', () => {
    const store = makeJunkStore()
    store.settings = {
      theme: 'dark',
      taskRoutines: [{ id: 'mine', title: '我的自定义事项', month: 12, day: 1 }],
      demoWorkspace: false
    }

    generate(store, { studentCount: 20 })

    expect(store.settings.theme).toBe('dark')
    expect(store.settings.demoWorkspace).toBe(true)
    expect(store.settings.taskRoutines).toHaveLength(ROUTINE_SEED.length)
    expect(store.settings.taskRoutines).toEqual(ROUTINE_SEED)
    expect(store.settings.taskRoutines).not.toBe(ROUTINE_SEED)
    expect(store.settings.taskRoutines[0]).not.toBe(ROUTINE_SEED[0])
    expect(store.settings.taskRoutines.some(r => r.id === 'mine')).toBe(false)
    expect(store.settings.demoWorkspace).toBe(true)
  })
})

describe('演示数据 profile（DM-1）：多班默认 / 单班班委', () => {
  const generate = (options) => {
    const store = { markDirty: vi.fn() }
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    try { generateDemoData(store, options) } finally { vi.restoreAllMocks() }
    return store
  }

  it('默认 profile 是 10 个班、每班 40 人', () => {
    const store = generate({})
    const sizes = new Map()
    for (const s of store.students) sizes.set(s.class, (sizes.get(s.class) || 0) + 1)
    expect(sizes.size).toBe(10)
    expect([...sizes.values()]).toEqual(Array(10).fill(40))
    expect(store.students).toHaveLength(400)
  })

  it('单班 profile：40 人、班级名用工作区名，课表/考勤/班委/会议都只落这一个班', () => {
    const NAME = '机械2401班'
    const store = generate({ studentCount: 40, classCount: 1, classNames: [NAME] })

    expect(store.students).toHaveLength(40)
    expect([...new Set(store.students.map(s => s.class))]).toEqual([NAME])

    const nameOf = new Map(store.students.map(s => [s.name, s.class]))
    expect([...new Set(store.timetable.map(t => t.className))]).toEqual([NAME])
    expect(store.attendance.every(a => a.className === NAME)).toBe(true)
    expect(store.meeting.every(m => m.class === NAME)).toBe(true)
    expect(store.org.every(o => nameOf.get(o.studentName) === NAME)).toBe(true)

    for (const coll of ['talks', 'scores', 'dorm', 'leave', 'tasks', 'pcontact']) {
      expect(store[coll].length, `${coll} 不该为空`).toBeGreaterThan(0)
    }
  })

  it('同一 seed 与参数重复生成，结果一致（单班也确定）', () => {
    const opts = { studentCount: 40, classCount: 1, classNames: ['机械2401班'], seed: 20261028 }
    const a = generate(opts)
    const b = generate(opts)
    expect(JSON.stringify(b.students)).toBe(JSON.stringify(a.students))
    expect(JSON.stringify(b.timetable)).toBe(JSON.stringify(a.timetable))
  })
})

describe('演示数据覆盖：40 人单班也能完整展示所有业务类型', () => {
  const generate = () => {
    const store = { markDirty: vi.fn(), settings: {} }
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    try { generateDemoData(store, { studentCount: 40, classCount: 1, classNames: ['机械2401班'] }) }
    finally { vi.restoreAllMocks() }
    return store
  }
  const valuesOf = (list, key) => new Set((list || []).map(r => r && r[key]).filter(v => v !== '' && v != null))
  const expectAll = (actual, expected, label) => {
    for (const value of expected) expect(actual.has(value), `${label} 缺类型：${value}`).toBe(true)
  }

  it('所有生成型模块都有记录', () => {
    const store = generate()
    for (const key of DEMO_COLLECTION_PARTITION.generatedCollections) {
      expect(store[key], `${key} 没有演示记录`).not.toHaveLength(0)
    }
  })

  it('任务、考勤、谈话、家长联系和请假覆盖全部主要状态', () => {
    const store = generate()
    expectAll(valuesOf(store.tasks, 'status'), ['todo', 'doing', 'done'], '任务状态')
    expectAll(valuesOf(store.attendance, 'type'), ATTENDANCE_TYPES, '考勤类型')
    expectAll(valuesOf(store.talks, 'way'), TALK_WAYS, '谈话方式')
    expectAll(valuesOf(store.pcontact, 'way'), PCONTACT_WAYS, '家长联系方式')
    expectAll(valuesOf(store.pcontact, 'result'), PCONTACT_RESULTS, '家长联系结果')
    expectAll(valuesOf(store.leave, 'status'), LEAVE_STATUS, '假期状态')
    expectAll(valuesOf(store.leave, 'holiday'), LEAVE_HOLIDAYS, '假期类型')
    expectAll(valuesOf(store.leave, 'transport'), LEAVE_TRANSPORTS, '交通方式')
    expectAll(valuesOf(store.leave, 'arriveHome'), LEAVE_ARRIVE, '到家状态')
  })

  it('处分、重点学生、心理与学业预警覆盖全部主要类型', () => {
    const store = generate()
    expectAll(valuesOf(store.discipline, 'type'), DISCIPLINE_TYPES, '处分类型')
    expectAll(valuesOf(store.discipline, 'status'), DISCIPLINE_STATUS, '处分状态')
    expectAll(valuesOf(store.discipline, 'reportStatus'), DISCIPLINE_REFLECTION, '改过报告状态')
    expectAll(valuesOf(store.focus, 'category'), FOCUS_CATEGORIES, '重点学生类别')
    expectAll(valuesOf(store.psych, 'riskLevel'), PSYCH_RISK_LEVELS, '心理风险等级')
    expectAll(valuesOf(store.psych, 'mood'), PSYCH_MOODS, '心情状态')
    expectAll(valuesOf(store.warnhelp, 'warnType'), WARNHELP_TYPES, '学业预警类型')
    expectAll(valuesOf(store.warnhelp, 'status'), WARNHELP_STATUS, '学业预警状态')
  })

  it('安全、党团、班会、荣誉、资助、竞赛和科创成果覆盖全部主要类型', () => {
    const store = generate()
    expectAll(valuesOf(store.safety, 'type'), SAFETY_TYPES, '安全事件类型')
    expectAll(valuesOf(store.safety, 'level'), SAFETY_LEVELS, '安全事件等级')
    expectAll(valuesOf(store.safety, 'status'), SAFETY_STATUS, '安全事件状态')
    expectAll(valuesOf(store.party, 'kind'), PARTY_KINDS, '党团发展类型')
    expectAll(valuesOf(store.party.filter(r => r.kind === '党员发展'), 'stage'), PARTY_STAGES, '党员发展阶段')
    expectAll(valuesOf(store.party.filter(r => r.kind === '团员发展'), 'stage'), LEAGUE_STAGES, '团员发展阶段')
    expectAll(valuesOf(store.meeting, 'type'), MEETING_TYPES, '班会类型')
    expectAll(valuesOf(store.honor, 'type'), HONOR_TYPES, '荣誉类型')
    expectAll(valuesOf(store.honor.filter(r => r.type === '单项奖学金'), 'subtype'), SINGLE_SCHOLARSHIP_TYPES, '单项奖学金类型')
    expectAll(valuesOf(store.finance, 'type'), FINANCE_TYPES, '资助类型')
    expectAll(valuesOf(store.finance, 'status'), FINANCE_STATUS, '资助状态')
    expectAll(valuesOf(store.finance.filter(r => r.type === '助学金'), 'level'), SCHOLARSHIP_LEVELS, '助学金等级')
    expectAll(valuesOf(store.comp, 'status'), COMP_STATUS, '竞赛状态')
    expectAll(valuesOf(store.comp_awards, 'awardLevel'), COMP_LEVELS, '竞赛获奖等级')
    expectAll(valuesOf(store.comp_awards, 'awardGrade'), COMP_GRADES, '竞赛获奖名次')
    expectAll(valuesOf(store.comp_works, 'type'), COMP_WORK_TYPES, '科创成果类型')
  })

  it('宿舍、综测和毕业生就业覆盖全部可展示状态', () => {
    const store = generate()
    expectAll(new Set(store.dorm.flatMap(r => (r.cleans || []).map(c => c.level))), DORM_CHECK_LEVELS, '宿舍检查等级')
    expectAll(valuesOf(store.zongce, 'grade'), ZONGCE_GRADES, '综测等级')
    expectAll(valuesOf(store.graduate, 'status'), GRADUATE_STATUS, '毕业生就业状态')
    for (const r of store.graduate) {
      expect(r.studentName, '毕业记录缺学生姓名').toBeTruthy()
      if (!['待就业', '未就业'].includes(r.status)) {
        expect(r.company, '已落实毕业记录缺单位').toBeTruthy()
        expect(r.position, '已落实毕业记录缺岗位').toBeTruthy()
        expect(r.signDate, '已落实毕业记录缺签约日期').toBeTruthy()
      }
    }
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

/**
 * 学期口径（B4 / B4c）与党团日期越界（B4b）。
 *
 * 计划里 B4 的现象是：Timetable 实测渲染「第 32 周」，而 app 自己按 dates.js
 * 算是「第 5 周」—— 根因是示例数据把 `semesterLabel` / `semesterStart`
 * 写死成「2025-2026学年春季学期 / 2026-02-23」。B4c 是同一处的延伸：那份
 * 写死的学期表停在 2025-2026 春季，而 dates.js 已覆盖到 2027。
 * 这里同时锁住"学期名只有一套"（TERM_OPTIONS）与"党团链不走进未来"。
 */
describe('示例数据 —— 学期口径与日期边界（B4 / B4b / B4c）', () => {
  afterEach(() => vi.restoreAllMocks())

  function demoStore() {
    const store = { markDirty: vi.fn(), settings: {} }
    for (const k of BACKUP_COLLECTIONS) store[k] = []
    for (const k of BACKUP_OBJECTS) store[k] = {}
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    generateDemoData(store, { studentCount: 60 })
    return store
  }

  it('当前学期从 dates.js 推断，不是写死的（且不再叫"春季/秋季学期"）', () => {
    const store = demoStore()
    const cur = termOfDate(today())
    // 今天的学期；若超出 TERM_RULES 覆盖范围（2027-08 之后），退到最后一个学期
    const expected = cur || TERM_RULES[TERM_RULES.length - 1].term
    expect(store.settings.semesterLabel).toBe(expected)
    expect(store.settings.semesterLabel).not.toContain('春季')
    expect(store.settings.semesterLabel).not.toContain('秋季')
    expect(store.settings.semesterStart).toBe(TERM_RULES.find(r => r.term === expected).start)
  })

  it('按 semesterStart 算出的周次是"当前学期的周次"，不是「第 32 周」', () => {
    const store = demoStore()
    // 只在今天落在学期表覆盖范围内时做数值断言（超出后学期表本身过期，
    // 那是 dates.js 覆盖面的事，不该由这条测试背）
    if (termOfDate(today())) {
      const wk = weekOfDate(today(), store.settings.semesterStart)
      expect(wk).toBeGreaterThanOrEqual(1)
      expect(wk).toBeLessThanOrEqual(30)
    }
  })

  it('学期名统一走 TERM_OPTIONS：学业预警与综测的学期都在其中', () => {
    const store = demoStore()
    expect(store.warnhelp.length).toBeGreaterThan(0)
    for (const w of store.warnhelp) {
      expect(TERM_OPTIONS, `预警学期「${w.semester}」不在学期表里`).toContain(w.semester)
    }
    for (const z of store.zongce) {
      expect(TERM_OPTIONS, `综测学期「${z.term}」不在学期表里`).toContain(z.term)
    }
  })

  it('党团发展链不产生未来日期（B4b：以前会一路加到 2027）', () => {
    const store = demoStore()
    expect(store.party.length).toBeGreaterThan(0)
    const future = store.party.filter(r => r.date > today())
    expect(future.map(r => r.date), '党团记录里出现了未来日期').toEqual([])
  })

  it('自检会把"党团日期在未来"报成问题（护栏本身有效）', () => {
    const store = demoStore()
    store.party.push({ id: 'party_probe', studentName: store.students[0].name, date: '2027-03-05' })
    const { problems } = validateDemoData(store)
    expect(problems.some(p => p.includes('党团发展') && p.includes('未来'))).toBe(true)
  })
})

/**
 * 宿舍满员率的判据（2026-10-06）。
 *
 * 老判据写死 `满员率 ≥ 90%`，60 人时必报「宿舍异常：满员率仅 88%（应 ≥90%）」——
 * 可那 88% 是**算法上就满不了**的：同班 4 人一间、余数进混宿池、宿舍不跨性别，
 * 于是某个性别的人数不是 4 的整数倍时最后一间必然不满，而人数越少这间占分母越大。
 * 60 人大致对半 → 男 30 女 30 → 各 7 满间 / 8 间 = 87.5%，数据本身毫无问题。
 *
 * 现在判据是"实际满员数 = 同性别内 4 人成间能达到的上限"，下面既测它不再误报，
 * 也测它**还抓得住真退化**（把余数整组丢进混宿池、或整间空着不凑）。
 */
describe('示例数据自检 —— 宿舍满员率不写死阈值', () => {
  afterEach(() => vi.restoreAllMocks())

  const makeStore = (studentCount, seed) => {
    const store = { markDirty: vi.fn(), settings: {} }
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    generateDemoData(store, { studentCount, seed })
    return store
  }
  const dormProblems = (store) => validateDemoData(store).problems.filter(p => p.includes('宿舍异常'))

  it('各种人数都不再误报（含 60 人这个原先必红的规模）', () => {
    for (const n of [60, 61, 63, 120, 137, 240]) {
      const store = makeStore(n)
      expect(store.dorm.length, `${n} 人没生成宿舍`).toBeGreaterThan(0)
      expect(dormProblems(store), `${n} 人时报了宿舍异常`).toEqual([])
    }
  })

  it('示例数据的房间数就是"同性别 4 人成间"的最少间数，满员数也是上限', () => {
    for (const n of [60, 137, 240]) {
      const store = makeStore(n)
      const beds = new Map() // 性别 → 人数
      let full = 0
      for (const d of store.dorm) {
        const size = (d.members || '').split('、').filter(Boolean).length
        beds.set(d.gender, (beds.get(d.gender) || 0) + size)
        if (size >= d.capacity) full++
      }
      let bestFull = 0
      let bestRooms = 0
      for (const total of beds.values()) {
        bestFull += Math.floor(total / 4)
        bestRooms += Math.ceil(total / 4)
      }
      // 60 人那组是 87.5%：这条同时说明"低满员率"在新判据下是合法的
      expect(full, `${n} 人的满员间数不是上限`).toBe(bestFull)
      expect(store.dorm.length, `${n} 人的间数不是最少间数`).toBe(bestRooms)
    }
  })

  it('护栏本身有效：把一间拆成两间（真退化）必须报出来', () => {
    const store = makeStore(240)
    const victim = store.dorm.find(d => d.capacity === 4)
    const names = victim.members.split('、')
    // 拆成 3 + 1，间数 +1、满间 -1 —— 正是"数据零散"，且与人数无关
    victim.members = names.slice(0, 3).join('、')
    victim.beds = ['1号床', '2号床', '3号床']
    store.dorm.push({ ...victim, id: 'dorm_split_probe', members: names.slice(3).join('、'), beds: ['1号床'] })
    expect(dormProblems(store).length).toBe(1)
    expect(dormProblems(store)[0]).toContain('最多能有')
  })

  it('床位表与住的人一一对应，且不超过核定床位', () => {
    // beds 是"住人的床位标签"，不是"这间有几张床"：不满的那间只列出已占的床位
    // （写这条时我以为 beds.length 应当等于 capacity，是错的 —— 测试帮我改了口径）。
    const store = makeStore(60)
    for (const d of store.dorm) {
      const members = (d.members || '').split('、').filter(Boolean)
      expect(d.beds.length, `${d.building}${d.room} 的床位表与人不一致`).toBe(members.length)
      expect(members.length, `${d.building}${d.room} 住超了`).toBeLessThanOrEqual(d.capacity)
    }
  })
})

/**
 * 演示数据必须是**可复现**的。
 *
 * 以前这里散着 46 处 Math.random()：同一个包每生成一次就换一批人，截图对不上、
 * 录屏要重来，而"示例数据里应当有一位最近缺勤的学生"这条断言随机落空 ——
 * 本案原先挂着"已知偶发失败"的标签。偶发失败的测试等于没有测试：
 * 真出问题时所有人都会先怀疑是它又抖了。
 */
describe('generateDemoData —— 固定种子，可复现', () => {
  const generate = (options) => {
    const store = { markDirty: vi.fn() }
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    generateDemoData(store, options)
    return store
  }
  afterEach(() => vi.restoreAllMocks())

  it('同样的参数生成两次，数据逐字节相同', () => {
    const a = generate({ studentCount: 40 })
    const b = generate({ studentCount: 40 })
    expect(JSON.stringify(b)).toBe(JSON.stringify(a))
  })

  it('生成两次不串味：第二次不依赖第一次跑过的状态', () => {
    // 中间夹一次别的生成，验证种子是"每次生成时重新播"而不是"接着上一次的序列往下走"
    generate({ studentCount: 40, seed: 7 })
    const a = generate({ studentCount: 40 })
    const b = generate({ studentCount: 40 })
    expect(JSON.stringify(b)).toBe(JSON.stringify(a))
  })

  it('换 seed 确实换一批数据（种子真的生效，而不是根本没随机）', () => {
    const a = generate({ studentCount: 40, seed: 1 })
    const b = generate({ studentCount: 40, seed: 2 })
    expect(JSON.stringify(b)).not.toBe(JSON.stringify(a))
  })

  it('studentCount 是公开选项，小到几个人也不能崩', () => {
    // 安全事件那两条写死过 students[10]/students[14]：一旦学生数少于 15，
    // 生成演示数据会抛 TypeError（"读不到 id"），用户看到的却是一句无从下手的报错。
    expect(() => generate({ studentCount: 3 })).not.toThrow()
    expect(() => generate({ studentCount: 1 })).not.toThrow()
  })
})

/**
 * 示例数据的**标记与清除**（B2）。
 *
 * 老问题：首页那个「清除示例数据」按钮走的是
 * `store.destroyStorage({ clearAll: true })` —— 名字和确认框都说"示例数据"，
 * 实际把整个库清空。用户生成示例数据、用它录了几天真实记录之后再去清理，
 * 丢的是全部工作，而且事后无从分辨。
 *
 * 修法：生成时给每条记录打 `source:'demo'`，清除时按这个标记逐条删。
 * 打标与清除共用同一张集合清单（DEMO_GENERATED_COLLECTIONS），
 * 所以下面第一条测的是"生成过的地方都带了标记"，而不是抽查一个域。
 */
describe('示例数据的标记与清除', () => {
  /** 与文件前面同样用纯对象当 store（不靠 Pinia） */
  const freshStore = () => ({ markDirty: vi.fn() })

  it('生成后，生成过的每个集合里的记录都带 source:demo', () => {
    const store = freshStore()
    generateDemoData(store, { studentCount: 12 })
    const missing = []
    for (const key of DEMO_COLLECTION_PARTITION.generatedCollections) {
      for (const r of store[key] || []) {
        if (!r || r.source !== 'demo') missing.push(`${key}:${r && r.id}`)
      }
    }
    expect(missing.slice(0, 5)).toEqual([])
    expect(hasDemoData(store)).toBe(true)
  })

  it('清除只删示例记录：用户自己录的那条必须留下', () => {
    const store = freshStore()
    generateDemoData(store, { studentCount: 12 })
    expect(store.students.length).toBeGreaterThan(1)
    store.students.push({ id: 'mine-1', name: '我自己录的', class: '我的班' })

    const { total } = clearDemoData(store)
    expect(total).toBeGreaterThan(0)
    expect(store.students).toHaveLength(1)
    expect(store.students[0].id).toBe('mine-1')
    expect(hasDemoData(store)).toBe(false)   // 清完就不再挂着那条提示
  })

  it('清除后每个生成过的集合都不再留示例记录（不漏域）', () => {
    const store = freshStore()
    generateDemoData(store, { studentCount: 12 })
    clearDemoData(store)
    for (const key of DEMO_COLLECTION_PARTITION.generatedCollections) {
      const left = (store[key] || []).filter(r => r && r.source === 'demo')
      expect(left, `${key} 里还留着示例记录`).toEqual([])
    }
  })

  it('没有示例数据时清一次是空操作（不动真实记录和用户模板）', () => {
    const mineTemplate = [{ id: 'mine', title: '我的自定义事项', month: 12, day: 1 }]
    const store = freshStore()
    store.students = [{ id: 'a', name: '张三' }]
    store.tasks = [{ id: 't', title: '待办' }]
    store.settings = { taskRoutines: mineTemplate, demoWorkspace: true }
    const { total } = clearDemoData(store)
    expect(total).toBe(0)
    expect(store.students).toHaveLength(1)
    expect(store.tasks).toHaveLength(1)
    expect(store.settings.taskRoutines).toBe(mineTemplate)
    expect(store.settings.demoWorkspace).toBe(true)
  })

  it('清除演示记录时一并恢复内置学期事项模板，并清掉旧版引导残留', () => {
    const store = freshStore()
    store.settings = { theme: 'dark', privacyMode: true }
    generateDemoData(store, { studentCount: 12 })
    expect(store.settings.taskRoutines).toHaveLength(ROUTINE_SEED.length)

    const result = clearDemoData(store)

    expect(result.total).toBeGreaterThan(0)
    expect(result.resetSettings).toBe(true)
    expect(store.settings.theme).toBe('dark')
    expect(store.settings.privacyMode).toBe(true)
    expect(store.settings.taskRoutines).toBeUndefined()
    expect(store.settings.demoWorkspace).toBeUndefined()
    expect(store.markDirty).toHaveBeenCalledWith('settings')
  })

  it('首页固定管理块通过统一工作流选择性清除，不再走整库清空', () => {
    const card = read('src/renderer/src/components/home/DemoWorkspaceCard.vue')
    const flow = read('src/renderer/src/utils/demoWorkspaceFlow.js')
    expect(card).toContain('v-if="demoActive"')
    expect(card).toContain('hasDemoData(store)')
    expect(card).toContain('clearDemoWorkspace(store)')
    expect(flow).toContain('clearDemoData(store)')
    expect(card).not.toContain('destroyStorage({ clearAll: true })')
    expect(flow).not.toContain('destroyStorage({ clearAll: true })')
  })
})
