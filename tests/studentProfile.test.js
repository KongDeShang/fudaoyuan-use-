import { describe, it, expect } from 'vitest'
import {
  recentDynamicsForAll,
  matchByStudent,
  collectByStudent,
  recordDate,
  sortByDateDesc,
  buildStudentProfile,
  buildTimeline,
  getStudentPhoto,
  levelLabel,
  RECORD_SECTIONS
} from '../src/renderer/src/utils/studentProfile.js'
import { normalizeStudent } from '../src/renderer/src/utils/normalize/student.js'

/**
 * 学生全息档案的聚合层。
 *
 * 这里的用例锁的是三件查证过的事，不是想当然：
 *   1. **关联键不统一**。演示数据写 studentId，表单写的记录只有 studentName
 *      （EditorModal 的选人控件过去只写姓名）。聚合必须两种都能挂上。
 *   2. **字段名不一致**。psych 有 level / riskLevel 两套 schema；
 *      focus 有 measure / measures；safety 有 handler / handling / title / type。
 *   3. **分数是字符串**。档案里的平均分不能跟着退化成 1.87e+98。
 */

const student = { id: 'stu_1', name: '张三', studentNo: '2024001', class: '计算机1班' }
// 同名不同人 —— 姓名匹配的固有风险，界面上无法区分，这里把行为钉住
const twin = { id: 'stu_3', name: '张三', studentNo: '2024003', class: '计算机2班' }

describe('matchByStudent', () => {
  it('studentId 命中', () => {
    expect(matchByStudent({ studentId: 'stu_1', studentName: '随便写错' }, student)).toBe(true)
  })

  it('只有 studentName 也命中（表单写出来的记录就是这样）', () => {
    expect(matchByStudent({ studentName: '张三' }, student)).toBe(true)
  })

  it('下划线命名兼容', () => {
    expect(matchByStudent({ student_id: 'stu_1' }, student)).toBe(true)
    expect(matchByStudent({ student_name: '张三' }, student)).toBe(true)
  })

  it('别人不命中', () => {
    expect(matchByStudent({ studentId: 'stu_2', studentName: '李四' }, student)).toBe(false)
  })

  it('两个字段都空不命中', () => {
    expect(matchByStudent({}, student)).toBe(false)
    expect(matchByStudent({ studentName: '' }, student)).toBe(false)
    expect(matchByStudent(null, student)).toBe(false)
    expect(matchByStudent({ studentName: '张三' }, null)).toBe(false)
  })

  it('同名学生会被一并算进来 —— 这是既有约定，不是 bug 修复点', () => {
    // alertRules.js 的注释里已经承认过：没有 id 的记录只能按姓名认
    const records = [
      { studentId: 'stu_1', studentName: '张三' },
      { studentName: '张三' },
      { studentName: '李四' }
    ]
    expect(collectByStudent(records, student)).toHaveLength(2)
    expect(collectByStudent(records, twin)).toHaveLength(2)
  })
})

describe('日期取用与排序', () => {
  it('取第一个有值的日期字段', () => {
    expect(recordDate({ date: '2024-03-01' })).toBe('2024-03-01')
    expect(recordDate({ leaveDate: '2024-03-02' }, ['leaveDate'])).toBe('2024-03-02')
    expect(recordDate({ date: '', startDate: '2024-03-03' }, ['date', 'startDate'])).toBe('2024-03-03')
    expect(recordDate({})).toBe('')
  })

  it('按日期倒序，没日期的排最后', () => {
    const sorted = sortByDateDesc([
      { id: 'a', date: '2024-01-01' },
      { id: 'b', date: '' },
      { id: 'c', date: '2024-06-01' }
    ])
    expect(sorted.map(r => r.id)).toEqual(['c', 'a', 'b'])
  })

  it('不改动原数组', () => {
    const input = [{ id: 'a', date: '2024-01-01' }, { id: 'b', date: '2024-06-01' }]
    sortByDateDesc(input)
    expect(input.map(r => r.id)).toEqual(['a', 'b'])
  })
})

describe('字段名别名（展示兼容，不动数据）', () => {
  const store = {
    talks: [],
    attendance: [],
    focus: [{ studentName: '张三', measure: '每周谈话一次', level: 'L1' }],
    psych: [{ studentName: '张三', level: '危机', scale: 'SCL-90', relieved: false }],
    warnhelp: [],
    pcontact: [],
    discipline: [],
    honor: [],
    finance: [],
    compAwards: [],
    party: [],
    org: [],
    graduate: [],
    safety: [{ studentName: '张三', type: '宿舍矛盾', handler: '辅导员', status: '处理中' }],
    leave: [],
    stay: [],
    scores: []
  }
  const profile = buildStudentProfile(student, store)

  it('focus 的单数 measure 读得到', () => {
    const section = RECORD_SECTIONS.find(s => s.key === 'focus')
    const label = section.fields.find(f => f.label === '措施')
    expect(label.get(profile.records.focus[0])).toBe('每周谈话一次')
  })

  it('psych 的演示 schema（level）读得到，并标出未缓解', () => {
    const section = RECORD_SECTIONS.find(s => s.key === 'psych')
    expect(section.tag(profile.records.psych[0])).toEqual({ label: '危机', variant: 'danger' })
  })

  it('psych 的表单 schema（riskLevel）也读得到', () => {
    const section = RECORD_SECTIONS.find(s => s.key === 'psych')
    expect(section.tag({ riskLevel: '高危' })).toEqual({ label: '高危', variant: 'danger' })
    expect(section.tag({ riskLevel: '低危' })).toEqual({ label: '低危', variant: 'info' })
  })

  it('safety 演示数据用 type / handler，表单用 title / handling', () => {
    const section = RECORD_SECTIONS.find(s => s.key === 'safety')
    expect(section.title({ type: '宿舍矛盾' })).toBe('宿舍矛盾')
    expect(section.title({ title: '消防演练' })).toBe('消防演练')
    const handling = section.fields.find(f => f.label === '处理')
    expect(handling.get({ handler: '辅导员' })).toBe('辅导员')
    expect(handling.get({ handling: '已约谈' })).toBe('已约谈')
  })
})

describe('buildStudentProfile', () => {
  const store = {
    talks: [
      { studentName: '张三', date: '2024-03-01', topic: '学业情况' },
      { studentId: 'stu_2', studentName: '李四', date: '2024-03-02', topic: '就业规划' }
    ],
    attendance: [
      { studentId: 'stu_1', studentName: '张三', date: '2024-03-01', status: '缺勤' },
      { studentId: 'stu_1', studentName: '张三', date: '2024-03-02', status: '到校' }
    ],
    scores: [
      { studentName: '张三', subject: '高等数学', score: '90', fullScore: '100', date: '2024-01-10' },
      { studentName: '张三', subject: '大学英语', score: '80', fullScore: '100', date: '2024-01-11' }
    ],
    honor: [{ studentName: '张三', title: '三好学生', date: '2024-02-01' }],
    focus: [], psych: [], warnhelp: [], pcontact: [], discipline: [],
    finance: [], compAwards: [], party: [], org: [], graduate: [], safety: [],
    leave: [], stay: []
  }
  const profile = buildStudentProfile(student, store)

  it('只收本学生的记录', () => {
    expect(profile.records.talks).toHaveLength(1)
    expect(profile.records.talks[0].topic).toBe('学业情况')
  })

  it('id 和姓名两种挂法都能收到（考勤走 id，谈话走姓名）', () => {
    expect(profile.records.attendance).toHaveLength(2)
  })

  it('计数与总数对得上', () => {
    expect(profile.counts.talks).toBe(1)
    expect(profile.counts.honor).toBe(1)
    // 成绩不占 RECORD_SECTIONS 的位（它有独立页签），但总数要算进去：
    // 谈话 1 + 考勤 2 + 荣誉 1 + 成绩 2 = 6
    expect(profile.totalRecords).toBe(6)
  })

  it('平均分是正常数字，不是科学计数法', () => {
    expect(profile.academics.summary.avg).toBe(85)
    expect(String(profile.academics.summary.avg)).not.toMatch(/e\+/)
  })

  it('按日期倒序', () => {
    expect(profile.records.attendance.map(a => a.date)).toEqual(['2024-03-02', '2024-03-01'])
  })

  it('基础信息只保留非空项', () => {
    const labels = profile.basics.map(b => b.label)
    expect(labels).toContain('学号')
    expect(labels).toContain('班级')
    expect(labels).not.toContain('生源地') // 没填就不显示
  })

  it('每个记录域都有键，界面不用到处判 undefined', () => {
    for (const section of RECORD_SECTIONS) {
      expect(Array.isArray(profile.records[section.key])).toBe(true)
      expect(typeof profile.counts[section.key]).toBe('number')
    }
  })

  it('学生为空时返回空档案而不是抛错', () => {
    const empty = buildStudentProfile(null, store)
    expect(empty.student).toBe(null)
    expect(empty.basics).toEqual([])
    expect(empty.totalRecords).toBe(0)
    expect(empty.timeline).toEqual([])
    expect(empty.academics.summary.avg).toBe(null)
  })

  it('store 缺字段时不崩', () => {
    const bare = buildStudentProfile(student, {})
    expect(bare.totalRecords).toBe(0)
  })
})

describe('buildTimeline', () => {
  it('合并各域并按时间倒序', () => {
    const records = {
      talks: [{ date: '2024-03-01', topic: '学业情况' }],
      honor: [{ date: '2024-05-01', title: '三好学生' }],
      attendance: [{ date: '', status: '到校' }]
    }
    const line = buildTimeline(records)
    expect(line.map(i => i.date)).toEqual(['2024-05-01', '2024-03-01'])
    expect(line[0].sectionLabel).toBe('荣誉奖励')
  })

  it('空记录返回空数组', () => {
    expect(buildTimeline({})).toEqual([])
  })
})

describe('getStudentPhoto', () => {
  it('优先读顶层 photo', () => {
    expect(getStudentPhoto({ photo: 'data:image/jpeg;base64,AAA' })).toBe('data:image/jpeg;base64,AAA')
  })

  it('顶层是刚换的新图：优先于桶里的旧图', () => {
    globalThis.localStorage = {
      getItem: () => JSON.stringify({ s1: 'data:old' }),
      setItem: () => {}
    }
    expect(getStudentPhoto({ id: 's1', photo: 'data:new' })).toBe('data:new')
    delete globalThis.localStorage
  })

  it('顶层为空时读独立照片桶', () => {
    globalThis.localStorage = {
      getItem: () => JSON.stringify({ s1: 'data:bucket' }),
      setItem: () => {}
    }
    expect(getStudentPhoto({ id: 's1', photo: '' })).toBe('data:bucket')
    delete globalThis.localStorage
  })

  it('回落到 photoAssets[photoIds[0]]（多图挂载点）', () => {
    const s = { photo: '', photoIds: ['p1', 'p2'], photoAssets: { p1: 'data:first', p2: 'data:second' } }
    expect(getStudentPhoto(s)).toBe('data:first')
  })

  it('什么都没有返回空串', () => {
    expect(getStudentPhoto({})).toBe('')
    expect(getStudentPhoto(null)).toBe('')
  })
})

describe('levelLabel', () => {
  it('英文枚举翻成中文', () => {
    expect(levelLabel('undergraduate')).toBe('本科')
    expect(levelLabel('graduate')).toBe('硕士')
    expect(levelLabel('doctoral')).toBe('博士')
    expect(levelLabel('')).toBe('')
  })
})

describe('normalizeStudent 的新字段', () => {
  it('户籍字段两种命名都认', () => {
    const a = normalizeStudent({ name: '张三', hukou_location: '河北省', hukou_type: '农业户口' })
    expect(a.hukouLocation).toBe('河北省')
    expect(a.hukouType).toBe('农业户口')

    const b = normalizeStudent({ name: '张三', householdLocation: '河南省', householdType: '居民户口' })
    expect(b.hukouLocation).toBe('河南省')
    expect(b.hukouType).toBe('居民户口')
  })

  it('照片字段是已知键，不会掉进 customFields', () => {
    const s = normalizeStudent({ name: '张三', photo: 'data:image/jpeg;base64,AAA' })
    expect(s.photo).toBe('data:image/jpeg;base64,AAA')
    expect(s.customFields).toEqual({})
  })

  it('没给照片时是空串，不是 undefined', () => {
    expect(normalizeStudent({ name: '张三' }).photo).toBe('')
  })

  it('户籍字段留空时不进 customFields', () => {
    const s = normalizeStudent({ name: '张三' })
    expect(s.customFields).toEqual({})
  })
})

/**
 * recentDynamicsForAll（2.3.4 · F4）：给全部学生各取最近几条动态的单遍分桶。
 * 钉三件事：归属判定与 matchByStudent 同口径（id 优先、姓名兜底）；
 * 只取带日期的记录且倒序截断；返回按学生姓名索引的 Map。
 */
describe('recentDynamicsForAll：单遍分桶取近期动态', () => {
  const store = {
    talks: [
      { studentId: 's1', date: '2026-01-05', topic: '谈话A', content: 'a' },
      { studentId: 's1', date: '2026-03-01', topic: '谈话B', content: 'b' },
      { studentId: 's1', date: '2026-02-01', topic: '谈话C', content: 'c' },
      { studentName: '李四', date: '2026-01-10', topic: '谈话D', content: 'd' },
      { studentName: '王五', content: '没有日期' }  // 无日期 → 不进时间线
    ],
    scores: [
      { studentId: 's1', date: '2026-02-15', score: 88 }
    ]
  }
  const students = [
    { id: 's1', name: '张三' },
    { id: 's2', name: '李四' }
  ]

  it('每生只留最近的 limit 条，且新→旧排序', () => {
    const m = recentDynamicsForAll(students, store, 2)
    const tl = m.get('张三')
    expect(tl).toHaveLength(2)
    expect(tl[0].date).toBe('2026-03-01')
    expect(tl[1].date).toBe('2026-02-01')
    // 成绩不在时间线里 —— buildTimeline 的既有口径（RECORD_SECTIONS 不含 scores），这里保持一致
  })

  it('归属判定：studentId 优先，没 id 的记录按姓名兜底，无人认领的丢弃', () => {
    const m = recentDynamicsForAll(students, store, 5)
    expect(m.get('张三').some(e => e.title === '谈话B')).toBe(true)
    expect(m.get('李四').some(e => e.title === '谈话D')).toBe(true)
    expect(m.has('王五')).toBe(false)      // 名册里没有这个学生
  })

  it('空学生列表 / 非 students 输入返回空 Map，不抛', () => {
    expect(recentDynamicsForAll([], store).size).toBe(0)
    expect(recentDynamicsForAll(null, store).size).toBe(0)
  })

  it('时间线条目形状与 buildTimeline 一致（渲染层按同一形状渲染）', () => {
    const m = recentDynamicsForAll(students, store, 5)
    const e = m.get('张三')[0]
    expect(e).toHaveProperty('date')
    expect(e).toHaveProperty('section')
    expect(e).toHaveProperty('sectionLabel')
    expect(e).toHaveProperty('title')
    expect(e).toHaveProperty('text')
  })
})
