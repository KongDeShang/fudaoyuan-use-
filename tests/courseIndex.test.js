import { describe, it, expect } from 'vitest'
import { buildCourseWorkspace, buildCourseRows, buildCourseDetail, buildCourseSummary } from '../src/renderer/src/utils/courseIndex.js'

const TERM = '2025-2026学年第一学期'
const courses = [
  { id: 'c1', name: '高等数学', term: TERM, credit: 4, classNames: ['计算机1班', '计算机2班'], status: 'active', assessmentMethod: '闭卷考试' },
  { id: 'c2', name: '大学英语', term: TERM, credit: 2, classNames: ['计算机1班'], status: 'active', assessmentMethod: '闭卷考试' }
]
const students = [
  { id: 's1', name: '张三', studentNo: '001', class: '计算机1班' },
  { id: 's2', name: '李四', studentNo: '002', class: '计算机1班' },
  { id: 's3', name: '王五', studentNo: '003', class: '计算机2班' }
]
const scores = [
  { id: 'sc1', courseId: 'c1', studentName: '张三', subject: '高等数学', term: TERM, score: 90, fullScore: 100 },
  { id: 'sc2', courseId: 'c1', studentName: '李四', subject: '高等数学', term: TERM, score: 50, fullScore: 100 },
  { id: 'sc3', courseId: 'c1', studentName: '王五', subject: '高等数学', term: TERM, score: 80, fullScore: 100 },
  { id: 'sc4', courseId: 'c2', studentName: '张三', subject: '大学英语', term: TERM, score: 88, fullScore: 100 }
]

function workspace() {
  return buildCourseWorkspace({ courses, scores, students })
}

describe('课程视图取数', () => {
  it('课程统计按每名学生最新成绩计算，并统计缺分', () => {
    const rows = buildCourseRows(workspace(), { term: TERM })
    const math = rows.find(r => r.id === 'c1')
    const english = rows.find(r => r.id === 'c2')
    expect(math.students).toBe(3)
    expect(math.avg).toBe(73.3)
    expect(math.passRate).toBe(67)
    expect(math.failCount).toBe(1)
    expect(english.students).toBe(2)
    expect(english.missing).toBe(1)
  })

  it('按班级筛选时，课程与详情只显示该班', () => {
    const ws = workspace()
    const rows = buildCourseRows(ws, { term: TERM, className: '计算机2班' })
    expect(rows.map(r => r.id)).toEqual(['c1'])
    const detail = buildCourseDetail(ws, rows[0], { className: '计算机2班' })
    expect(detail.rows.map(r => r.name)).toEqual(['王五'])
  })

  it('搜索课程名称与代码', () => {
    const ws = workspace()
    expect(buildCourseRows(ws, { search: '英语' }).map(r => r.id)).toEqual(['c2'])
  })

  it('没有成绩的学生也出现在课程详情并标记未录入', () => {
    const ws = workspace()
    const english = buildCourseRows(ws, { term: TERM }).find(r => r.id === 'c2')
    const detail = buildCourseDetail(ws, english)
    expect(detail.rows.find(r => r.name === '李四').status).toBe('未录入')
  })

  it('摘要数出课程、缺分和不及格学生', () => {
    const summary = buildCourseSummary(buildCourseRows(workspace(), { term: TERM }))
    expect(summary.courses).toBe(2)
    expect(summary.missing).toBe(1)
    expect(summary.fail).toBe(1)
  })
})
