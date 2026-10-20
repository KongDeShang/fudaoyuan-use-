import { describe, it, expect } from 'vitest'
import { bootstrapCourses } from '../src/renderer/src/utils/courseMigration.js'

const TERM = '2025-2026学年第一学期'
const TERM2 = '2025-2026学年第二学期'

function baseData() {
  return {
    students: [
      { id: 's1', name: '张三', class: '计算机1班' },
      { id: 's2', name: '李四', class: '计算机2班' }
    ],
    settings: { semesterLabel: TERM },
    scores: [
      {
        id: 'sc1', studentName: '张三', subject: '高等数学（一）', term: TERM,
        credit: 4, score: '88', examName: `${TERM}期末`, custom: 'keep'
      },
      {
        id: 'sc2', studentName: '李四', subject: '高等数学(一)', term: TERM,
        credit: 4, score: '92', examName: `${TERM}期末`
      }
    ],
    timetable: [
      { id: 't1', className: '计算机1班', term: TERM, course: '高等数学（一）', credit: 4 }
    ]
  }
}

describe('bootstrapCourses', () => {
  it('同名课程跨班只生成一门课，并回填成绩与课表 courseId', () => {
    const out = bootstrapCourses(baseData())
    expect(out.courses).toHaveLength(1)
    const course = out.courses[0]
    expect(course.name).toBe('高等数学（一）')
    expect(course.credit).toBe(4)
    expect(course.classNames.sort()).toEqual(['计算机1班', '计算机2班'])
    expect(out.scores.every(s => s.courseId === course.id)).toBe(true)
    expect(out.timetable[0].courseId).toBe(course.id)
  })

  it('不改旧分数、考试名称、日期、备注和未知字段', () => {
    const out = bootstrapCourses(baseData())
    expect(out.scores[0].score).toBe('88')
    expect(out.scores[0].examName).toBe(`${TERM}期末`)
    expect(out.scores[0].custom).toBe('keep')
    expect(out.scores[0].usualScore).toBe('')
    expect(out.scores[0].finalScore).toBe('')
    expect(out.scores[0].scoreMode).toBe('total')
  })

  it('学分冲突不猜：课程学分留空并标记待审核', () => {
    const data = baseData()
    data.scores[1].credit = 3
    data.timetable = []
    const out = bootstrapCourses(data)
    expect(out.courses).toHaveLength(1)
    expect(out.courses[0].credit).toBe('')
    expect(out.courses[0].needsReview).toBe(true)
    expect(out.courses[0].legacyCreditCandidates).toEqual([3, 4])
  })

  it('跨学期同名课程分开', () => {
    const data = baseData()
    data.scores.push({
      id: 'sc3', studentName: '张三', subject: '高等数学（一）', term: TERM2,
      credit: 4, score: '85', examName: `${TERM2}期末`
    })
    const out = bootstrapCourses(data)
    expect(out.courses).toHaveLength(2)
    expect(new Set(out.courses.map(c => c.term))).toEqual(new Set([TERM, TERM2]))
  })

  it('只有课表没有成绩也建立课程', () => {
    const data = baseData()
    data.scores = []
    const out = bootstrapCourses(data)
    expect(out.courses).toHaveLength(1)
    expect(out.timetable[0].courseId).toBe(out.courses[0].id)
  })

  it('重复执行幂等，不会复制课程或关联', () => {
    const once = bootstrapCourses(baseData())
    const twice = bootstrapCourses(once)
    expect(twice.courses).toEqual(once.courses)
    expect(twice.scores).toEqual(once.scores)
    expect(twice.timetable).toEqual(once.timetable)
  })

  it('缺少学期时生成待审核课程，但仍保留可追溯关联', () => {
    const data = baseData()
    data.settings = {}
    data.scores = [{ id: 'sc1', studentName: '张三', subject: '随堂课程', score: '80', credit: 2 }]
    data.timetable = []
    const out = bootstrapCourses(data)
    expect(out.courses).toHaveLength(1)
    expect(out.courses[0].needsReview).toBe(true)
    expect(out.scores[0].courseId).toBe(out.courses[0].id)
  })
})

