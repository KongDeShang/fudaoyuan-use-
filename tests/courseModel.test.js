import { describe, it, expect } from 'vitest'
import {
  ASSESSMENT_METHODS,
  COURSE_GRADE_MODE,
  normalizeCourseName,
  normalizeCourse,
  courseIdentityKey,
  courseIdFor,
  courseWeightErrors,
  complementWeight,
  computeCourseTotal,
  buildCourseIndex,
  findCourseForScore
} from '../src/renderer/src/utils/courseModel.js'
import { buildCourseCreditResolver } from '../src/renderer/src/utils/creditResolver.js'
import { computeScoreStats } from '../src/renderer/src/utils/scoreStats.js'

const TERM = '2025-2026学年第一学期'

describe('课程名与身份', () => {
  it('归一化空格、括号和全角字母数字，但不擅自把高数等同高等数学', () => {
    expect(normalizeCourseName('  高等数学（一）  ')).toBe('高等数学(一)')
    expect(normalizeCourseName('高数')).not.toBe(normalizeCourseName('高等数学'))
  })

  it('有课程代码时按学期 + 代码识别', () => {
    const a = { name: '高等数学', code: 'math-01', term: TERM }
    const b = { name: '高数', code: 'MATH-01', term: TERM }
    expect(courseIdentityKey(a)).toBe(courseIdentityKey(b))
  })

  it('没有代码时按学期 + 归一化名称识别', () => {
    const a = { name: '高等数学（一）', term: TERM }
    const b = { name: ' 高等数学(一) ', term: TERM }
    expect(courseIdentityKey(a)).toBe(courseIdentityKey(b))
    expect(courseIdFor(a)).toBe(courseIdFor(b))
  })
})

describe('normalizeCourse', () => {
  it('补齐稳定字段并保留未知旧字段', () => {
    const c = normalizeCourse({
      name: '高等数学',
      term: TERM,
      credit: '4.5',
      assessmentMethod: '闭卷考试',
      classNames: ['计算机1班', '计算机1班', '计算机2班'],
      legacyField: 'keep'
    })
    expect(c.id).toMatch(/^course_/)
    expect(c.credit).toBe(4.5)
    expect(c.classNames).toEqual(['计算机1班', '计算机2班'])
    expect(c.fullScore).toBe(100)
    expect(c.gradeMode).toBe(COURSE_GRADE_MODE.TOTAL)
    expect(c.legacyField).toBe('keep')
  })

  it('考核方式枚举非空', () => {
    expect(ASSESSMENT_METHODS.length).toBeGreaterThan(5)
  })
})

describe('课程权重与总评', () => {
  const components = {
    gradeMode: COURSE_GRADE_MODE.COMPONENTS,
    usualWeight: 40,
    finalWeight: 60
  }

  it('权重必须为 0–100 且合计 100', () => {
    expect(courseWeightErrors(components)).toEqual([])
    expect(courseWeightErrors({ ...components, finalWeight: 50 })[0]).toContain('100')
    expect(courseWeightErrors({ ...components, usualWeight: -1 }).length).toBeGreaterThan(0)
  })

  it('只填一侧时补齐另一侧', () => {
    expect(complementWeight(40)).toBe(60)
    expect(complementWeight(100)).toBe(0)
    expect(complementWeight('')).toBe('')
    expect(complementWeight(101)).toBe('')
  })

  it('自动总评保留一位小数', () => {
    expect(computeCourseTotal({ ...components, usualScore: 88, finalScore: 91 })).toBe(89.8)
    expect(computeCourseTotal({ ...components, usualScore: 90, finalScore: 90 })).toBe(90)
  })

  it('缺分返回 null，不按 0 分算', () => {
    expect(computeCourseTotal({ ...components, usualScore: '', finalScore: 90 })).toBe(null)
    expect(computeCourseTotal({ ...components, usualScore: 80 })).toBe(null)
  })

  it('总分制不计算分项总评', () => {
    expect(computeCourseTotal({
      gradeMode: COURSE_GRADE_MODE.TOTAL,
      usualScore: 80,
      finalScore: 90,
      usualWeight: 40,
      finalWeight: 60
    })).toBe(null)
  })
})

describe('课程匹配与学分优先级', () => {
  const courses = [
    { id: 'c1', name: '高等数学（一）', term: TERM, credit: 4, code: 'MATH1' },
    { id: 'c2', name: '大学英语', term: TERM, credit: 2 },
    { id: 'c3', name: '大学英语', term: '2025-2026学年第二学期', credit: 3 }
  ]

  it('按 courseId 命中', () => {
    const index = buildCourseIndex(courses)
    expect(findCourseForScore(index, { courseId: 'c1', subject: '别的名字', term: TERM })?.id).toBe('c1')
  })

  it('按学期 + 归一化名称唯一命中', () => {
    const index = buildCourseIndex(courses)
    expect(findCourseForScore(index, { subject: '高等数学(一)', term: TERM })?.id).toBe('c1')
    expect(findCourseForScore(index, { subject: '大学英语', term: '2025-2026学年第二学期' })?.id).toBe('c3')
  })

  it('跨学期同名课程不串', () => {
    const index = buildCourseIndex(courses)
    expect(findCourseForScore(index, { subject: '大学英语', term: TERM })?.id).toBe('c2')
    expect(findCourseForScore(index, { subject: '大学英语' })).toBe(null)
  })

  it('同名同代码重复时不猜', () => {
    const index = buildCourseIndex([
      { id: 'a', name: '物理', term: TERM, credit: 2 },
      { id: 'b', name: '物理', term: TERM, credit: 3 }
    ])
    expect(findCourseForScore(index, { subject: '物理', term: TERM })).toBe(null)
  })

  it('课程学分覆盖旧成绩自带学分', () => {
    const resolveCourse = buildCourseCreditResolver(courses)
    const stats = computeScoreStats([
      { courseId: 'c1', subject: '高等数学（一）', score: 90, credit: 1, term: TERM },
      { courseId: 'c2', subject: '大学英语', score: 80, credit: 1, term: TERM }
    ], { courseCreditResolver: resolveCourse })
    expect(stats.avg).toBeCloseTo((90 * 4 + 80 * 2) / 6)
  })

  it('同一 courseId 的不同显示名按一科聚合', () => {
    const stats = computeScoreStats([
      { courseId: 'c1', subject: '高等数学（一）', score: 90, term: TERM },
      { courseId: 'c1', subject: '高等数学(一)', score: 92, term: TERM }
    ])
    expect(stats.count).toBe(1)
    expect(stats.avg).toBe(92)
  })
})
