import { describe, it, expect } from 'vitest'
import { buildTimetableCreditResolver, buildCourseCreditResolver } from '../src/renderer/src/utils/creditResolver.js'
import { computeScoreStats, avgOfStudents } from '../src/renderer/src/utils/scoreStats.js'

const TERM = '2025-2026学年第一学期'
const OTHER_TERM = '2025-2026学年第二学期'

function fixture() {
  return {
    settings: { semesterLabel: TERM },
    students: [
      { id: 's1', name: '张三', class: '计算机1班' },
      { id: 's2', name: '李四', class: '计算机2班' }
    ],
    timetable: [
      { id: 't1', className: '计算机1班', term: TERM, course: '高等数学（一）', credit: 3 },
      { id: 't2', className: '计算机1班', term: TERM, course: '高等数学（一）', credit: 3 },
      { id: 't3', className: '计算机1班', term: TERM, course: '大学英语', credit: 2 },
      { id: 't4', className: '计算机2班', term: TERM, course: '高等数学（一）', credit: 4 },
      { id: 't5', className: '计算机1班', term: OTHER_TERM, course: '大学英语', credit: 9 }
    ]
  }
}

function resolverOf(store) {
  return buildTimetableCreditResolver({
    timetable: store.timetable,
    classOf: (name) => (store.students.find(s => s.name === name) || {}).class || '',
    fallbackTerm: store.settings.semesterLabel
  })
}

describe('成绩学分回退课表', () => {
  it('成绩自带学分优先；缺失时才查课表', () => {
    const resolve = resolverOf(fixture())
    const own = { studentName: '张三', subject: '高等数学（一）', term: TERM, credit: 5 }
    const missing = { studentName: '张三', subject: '高等数学(一)', term: TERM }
    expect(resolve(own)).toBe(3)
    expect(computeScoreStats([{ ...own, score: 90 }], { creditResolver: resolve }).avg).toBe(90)
    expect(resolve(missing)).toBe(3)
  })

  it('跨班同名课程不串', () => {
    const resolve = resolverOf(fixture())
    expect(resolve({ studentName: '李四', subject: '高等数学（一）', term: TERM })).toBe(4)
  })

  it('跨学期不串；无学期时用当前学期兜底', () => {
    const resolve = resolverOf(fixture())
    expect(resolve({ studentName: '张三', subject: '大学英语', term: OTHER_TERM })).toBe(9)
    expect(resolve({ studentName: '张三', subject: '大学英语' })).toBe(2)
  })

  it('同一课程多格不重复；冲突学分不猜', () => {
    const store = fixture()
    store.timetable.push(
      { id: 'c1', className: '计算机1班', term: TERM, course: '物理', credit: 2 },
      { id: 'c2', className: '计算机1班', term: TERM, course: '物理', credit: 3 }
    )
    const resolve = resolverOf(store)
    expect(resolve({ studentName: '张三', subject: '物理', term: TERM })).toBe(null)
    const stats = computeScoreStats([{ studentName: '张三', subject: '物理', score: 80, term: TERM }], { creditResolver: resolve })
    expect(stats.avg).toBe(80)
    expect(stats.gpa).not.toBe(null)
  })

  it('加权平均分使用回退后的学分；avgOfStudents 同样生效', () => {
    const resolve = resolverOf(fixture())
    const scores = [
      { studentName: '张三', subject: '高等数学（一）', score: 90, term: TERM },
      { studentName: '张三', subject: '大学英语', score: 80, term: TERM }
    ]
    const one = computeScoreStats(scores, { creditResolver: resolve })
    expect(one.avg).toBe(86)
    const avg = avgOfStudents(scores, { creditResolver: resolve })
    expect(avg).toBe(86)
  })
})

describe('课程主数据学分', () => {
  it('课程学分优先于成绩自带学分与课表', () => {
    const resolveCourse = buildCourseCreditResolver([
      { id: 'c1', name: '高等数学（一）', term: TERM, credit: 4 }
    ])
    const resolveTimetable = resolverOf(fixture())
    const stats = computeScoreStats([
      { studentName: '张三', subject: '高等数学（一）', term: TERM, score: 90, credit: 2 }
    ], { courseCreditResolver: resolveCourse, creditResolver: resolveTimetable })
    expect(stats.avg).toBe(90)
    expect(stats.count).toBe(1)
  })

  it('课程无法匹配时继续回退旧成绩和课表', () => {
    const resolveCourse = buildCourseCreditResolver([])
    const resolveTimetable = resolverOf(fixture())
    const score = { studentName: '张三', subject: '高等数学（一）', term: TERM, score: 90 }
    expect(resolveCourse(score)).toBe(null)
    expect(computeScoreStats([score], { creditResolver: resolveTimetable }).avg).toBe(90)
  })
})
