import { describe, it, expect } from 'vitest'
import { buildSemesterTrend } from '../src/renderer/src/utils/semesterTrend.js'

/**
 * B7-2 · 跨学期趋势：按学期聚合平均绩点与挂科数，口径复用 computeScoreStats。
 */

function store(rows) {
  return {
    scores: rows,
    courses: [],
    timetable: [],
    settings: { semesterLabel: '2026-2027-1' },
    classOf: () => '计算机1班'
  }
}

describe('跨学期趋势（B7-2）', () => {
  it('按学期聚合平均绩点，学期升序，无成绩的学期不出现', () => {
    const rows = [
      { studentId: 's1', subject: '高数', score: 90, term: '2025-2026-2' },
      { studentId: 's2', subject: '高数', score: 80, term: '2025-2026-2' },
      { studentId: 's1', subject: '英语', score: 70, term: '2026-2027-1' }
    ]
    const trend = buildSemesterTrend(store(rows))
    expect(trend.map(t => t.term)).toEqual(['2025-2026-2', '2026-2027-1'])
    expect(trend[0].scoreCount).toBe(2)
    expect(trend[0].studentCount).toBe(2)
    expect(trend[0].avgGpa).toBeTypeOf('number')
    expect(trend[1].scoreCount).toBe(1)
    expect(trend[1].studentCount).toBe(1)
  })

  it('没有成绩时返回空数组，不抛', () => {
    expect(buildSemesterTrend(store([]))).toEqual([])
  })
})
