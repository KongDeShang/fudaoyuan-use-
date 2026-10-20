import { describe, it, expect } from 'vitest'
import { buildStudentProfile } from '../src/renderer/src/utils/studentProfile.js'
import { buildContext } from '../src/renderer/src/utils/alertRules.js'
import { buildCompareRows } from '../src/renderer/src/utils/compareScore.js'
import { buildRiskRadar } from '../src/renderer/src/utils/riskRadar.js'

const TERM = '2025-2026学年第一学期'
const student = { id: 's1', name: '张三', class: '计算机1班', major: '计算机', status: '在读' }
const scores = [
  { id: 'sc1', studentId: 's1', studentName: '张三', courseId: 'c1', subject: '高等数学', term: TERM, score: 90, fullScore: 100, credit: 1, date: '2026-01-10' },
  { id: 'sc2', studentId: 's1', studentName: '张三', subject: '大学英语', term: TERM, score: 80, fullScore: 100, credit: 1, date: '2026-01-11' }
]
const courses = [
  { id: 'c1', name: '高等数学', term: TERM, credit: 5, fullScore: 100, status: 'active' }
]
const timetable = [
  { id: 't1', className: '计算机1班', term: TERM, course: '高等数学', credit: 2 }
]

function store() {
  const empty = {}
  for (const key of [
    'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline', 'warnhelp', 'zongce',
    'finance', 'honor', 'comp', 'comp_awards', 'comp_works', 'party', 'org', 'focus', 'psych',
    'meeting', 'safety', 'tasks', 'talks', 'node', 'graduate', 'alumni', 'policy', 'feedSources',
    'feedItems', 'logs', 'conversations', 'drafts', 'workSummaries'
  ]) empty[key] = []
  return {
    ...empty,
    students: [student],
    courses,
    scores,
    timetable,
    settings: { semesterLabel: TERM },
    custom: {},
    seatPlan: {},
    classOf: (name) => name === '张三' ? '计算机1班' : '',
    studentByName: (name) => name === '张三' ? student : null
  }
}

describe('课程主数据跨模块一致性', () => {
  it('课程学分覆盖成绩自带与课表学分：档案、预警、对比和风险雷达同一口径', () => {
    const s = store()
    const expected = (90 * 5 + 80) / 6

    const profile = buildStudentProfile(student, s)
    expect(profile.academics.summary.avg).toBeCloseTo(expected)
    expect(profile.academics.scores.find(r => r.id === 'sc1').courseId).toBe('c1')

    const ctx = buildContext(s)[0]
    expect(ctx.gpa).toBe(profile.academics.summary.gpa)

    const compare = buildCompareRows({
      students: s.students,
      scores: s.scores,
      courses: s.courses,
      zongce: [],
      attendance: [],
      talks: [],
      honor: [],
      warnhelp: [],
      focus: [],
      psych: [],
      timetable: s.timetable,
      settings: s.settings,
      classOf: s.classOf
    })
    expect(compare[0].weightedAvg).toBeCloseTo(expected)
    expect(compare[0].gpa).toBe(profile.academics.summary.gpa)

    const radar = buildRiskRadar(student, s)
    expect(radar.dimensions.find(d => d.key === 'academic')).toBeTruthy()
  })
})
