import { describe, it, expect } from 'vitest'
import { gradePatchForCourse, recalcAutoRecord, parseBulkGradeText } from '../src/renderer/src/utils/courseGradeCalc.js'

const course = {
  id: 'c1', name: '高等数学', term: '2025-2026学年第一学期',
  credit: 4, fullScore: 100, gradeMode: 'components', usualWeight: 40, finalWeight: 60
}

describe('课程分项成绩', () => {
  it('按权重自动计算总评', () => {
    const r = gradePatchForCourse(course, { usualScore: 88, finalScore: 91, scoreMode: 'auto' })
    expect(r.ok).toBe(true)
    expect(r.patch.autoScore).toBe(89.8)
    expect(r.patch.score).toBe(89.8)
    expect(r.patch.scoreMode).toBe('auto')
  })

  it('缺分不合成 0 分', () => {
    const r = gradePatchForCourse(course, { usualScore: '', finalScore: 90, scoreMode: 'auto' })
    expect(r.ok).toBe(false)
    expect(r.patch.score).toBe('')
  })

  it('手工修正保留自动值与最终值', () => {
    const r = gradePatchForCourse(course, { usualScore: 90, finalScore: 90, scoreMode: 'manual', score: 92 })
    expect(r.ok).toBe(true)
    expect(r.patch.autoScore).toBe(90)
    expect(r.patch.score).toBe(92)
    expect(r.patch.scoreMode).toBe('manual')
  })

  it('重算只改自动总评，手工修正不动', () => {
    expect(recalcAutoRecord(course, { usualScore: 80, finalScore: 90, scoreMode: 'manual', score: 99 })).toBe(null)
    expect(recalcAutoRecord(course, { usualScore: 80, finalScore: 90, scoreMode: 'auto', score: 0 })).toMatchObject({ score: 86, scoreMode: 'auto' })
  })

  it('解析批量分项文本与错误行', () => {
    const r = parseBulkGradeText('001, 80, 90\n002, 90\n003, 70, 88', { mode: 'components', fullScore: 100 })
    expect(r.rows).toHaveLength(2)
    expect(r.errors[0].line).toBe(2)
  })
})
