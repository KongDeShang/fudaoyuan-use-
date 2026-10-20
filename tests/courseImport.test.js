import { describe, it, expect } from 'vitest'
import { prepareScoreCourseLinks } from '../src/renderer/src/utils/courseImport.js'

const TERM = '2025-2026学年第一学期'

describe('成绩导入的课程关联', () => {
  it('已有课程可直接关联，并按权重自动计算总评', () => {
    const store = {
      students: [{ name: '张三', class: '计算机1班' }],
      courses: [
        { id: 'c1', name: '高等数学', code: 'MATH1', term: TERM, credit: 4, fullScore: 100, gradeMode: 'components', usualWeight: 40, finalWeight: 60 }
      ],
      scores: []
    }
    const r = prepareScoreCourseLinks([
      { studentName: '张三', subject: '高等数学', courseCode: 'MATH1', term: TERM, usualScore: 80, finalScore: 90, score: '' }
    ], store)
    expect(r.errors).toEqual([])
    expect(r.newCourses).toEqual([])
    expect(r.rows[0].courseId).toBe('c1')
    expect(r.rows[0].score).toBe(86)
    expect(r.rows[0].scoreMode).toBe('auto')
  })

  it('没有课程时生成待审核课程，并请求调用方确认', () => {
    const store = { students: [{ name: '张三', class: '计算机1班' }], courses: [], scores: [] }
    const r = prepareScoreCourseLinks([
      { studentName: '张三', subject: '线性代数', term: TERM, score: 88, credit: 3 }
    ], store)
    expect(r.newCourses).toHaveLength(1)
    expect(r.newCourses[0].name).toBe('线性代数')
    expect(r.newCourses[0].needsReview).toBe(true)
    expect(r.newCourses[0].classNames).toEqual(['计算机1班'])
    expect(r.rows[0].courseId).toBe(r.newCourses[0].id)
  })

  it('分项总评缺少课程权重时不猜，作为跳过行报告', () => {
    const store = { students: [{ name: '张三', class: '计算机1班' }], courses: [], scores: [] }
    const r = prepareScoreCourseLinks([
      { __line: 3, studentName: '张三', subject: '新课程', term: TERM, usualScore: 80, finalScore: 90, score: '' }
    ], store)
    expect(r.rows).toHaveLength(0)
    expect(r.errors[0]).toMatchObject({ line: 3 })
  })
})
