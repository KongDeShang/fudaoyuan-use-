import { describe, it, expect } from 'vitest'
import {
  courseUsage,
  validateCourseDraft,
  courseChangeImpact,
  buildCourseMergePlan
} from '../src/renderer/src/utils/courseOperations.js'

const TERM = '2025-2026学年第一学期'
const course = {
  id: 'c1', name: '高等数学', term: TERM, credit: 4, fullScore: 100,
  assessmentMethod: '闭卷考试', gradeMode: 'total', classNames: ['计算机1班'], status: 'active'
}
const courses = [
  course,
  { id: 'c2', name: '高数', term: TERM, credit: 4, fullScore: 100, assessmentMethod: '闭卷考试', gradeMode: 'total', classNames: ['计算机2班'], status: 'active' }
]
const scores = [
  { id: 's1', courseId: 'c1', studentName: '张三', className: '计算机1班', score: 90 }
]
const timetable = [
  { id: 't1', courseId: 'c1', className: '计算机1班' }
]

describe('课程维护操作', () => {
  it('统计课程影响范围', () => {
    expect(courseUsage('c1', scores, timetable)).toMatchObject({ records: 1, students: 1, classes: 1 })
  })

  it('校验必填、学分、权重与重复课程', () => {
    expect(validateCourseDraft({ ...course, name: '线性代数' }, courses, 'c1').ok).toBe(true)
    expect(validateCourseDraft({ ...course, name: '' }, courses, 'c1').ok).toBe(false)
    expect(validateCourseDraft({ ...course, name: '高数' }, courses, 'c1').errors[0]).toContain('同名')
    expect(validateCourseDraft({
      ...course, name: '新课程', gradeMode: 'components', usualWeight: 40, finalWeight: 70
    }, courses, 'c1').ok).toBe(false)
  })

  it('修改学分只提示统计影响，不改成绩', () => {
    const impact = courseChangeImpact(course, { ...course, credit: 5 }, { scores, timetable })
    expect(impact.creditChanged).toBe(true)
    expect(impact.records).toBe(1)
    expect(scores[0].score).toBe(90)
  })

  it('合并计划同时重绑成绩和课表，并归档原课程', () => {
    const plan = buildCourseMergePlan({ courses, scores, timetable, sourceId: 'c1', targetId: 'c2' })
    expect(plan.ok).toBe(true)
    expect(plan.sourceAfter.status).toBe('archived')
    expect(plan.sourceAfter.mergedInto).toBe('c2')
    expect(plan.changedScores[0].after.courseId).toBe('c2')
    expect(plan.changedTimetable[0].after.courseId).toBe('c2')
    expect(plan.targetAfter.classNames.sort()).toEqual(['计算机1班', '计算机2班'])
  })

  it('跨学期不允许合并', () => {
    const plan = buildCourseMergePlan({
      courses: [course, { ...courses[1], term: '2025-2026学年第二学期' }],
      scores: [], timetable: [], sourceId: 'c1', targetId: 'c2'
    })
    expect(plan.ok).toBe(false)
    expect(plan.reason).toContain('同学期')
  })
})
