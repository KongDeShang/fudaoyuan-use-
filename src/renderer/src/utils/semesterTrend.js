// @ts-check

import { termOf } from './term'
import { computeScoreStats } from './scoreStats'
import { buildCreditResolvers } from './creditResolver'

/**
 * 跨学期趋势（B7-2）：把成绩按学期聚合成「平均绩点 / 挂科数 / 覆盖学生」走势。
 *
 * 口径复用 scoreStats.computeScoreStats 与 termOf，不另写一套绩点公式；
 * 学期按字符串升序（自然教学顺序），无成绩的学期不会出现。
 *
 * @param {any} store
 * @returns {Array<{term:string, avgGpa:number|null, failingCount:number, scoreCount:number, studentCount:number}>}
 */
export function buildSemesterTrend(store) {
  const scores = /** @type {any[]} */ (Array.isArray(store && store.scores) ? store.scores : [])
  const creditOptions = buildCreditResolvers({
    courses: (store && store.courses) || [],
    timetable: (store && store.timetable) || [],
    classOf: (name) => (store && typeof store.classOf === 'function' ? store.classOf(name) : ''),
    fallbackTerm: (store && store.settings && store.settings.semesterLabel) || ''
  })

  const byTerm = /** @type {Map<string, any[]>} */ (new Map())
  for (const s of scores) {
    if (!s || typeof s !== 'object') continue
    const term = termOf('scores', s)
    if (!term) continue
    if (!byTerm.has(term)) byTerm.set(term, [])
    ;(/** @type {any[]} */ (byTerm.get(term))).push(s)
  }

  return [...byTerm.entries()]
    .map(([term, list]) => {
      const stats = computeScoreStats(list, creditOptions)
      const students = new Set(
        list.map(s => String((s && (s.studentId || s.studentName)) || '')).filter(Boolean)
      ).size
      return {
        term: String(term),
        avgGpa: stats.gpa != null ? Math.round(stats.gpa * 100) / 100 : null,
        failingCount: Number(stats.failingCount) || 0,
        scoreCount: list.length,
        studentCount: students
      }
    })
    .sort((a, b) => String(a.term).localeCompare(String(b.term), 'zh-Hans-CN'))
}
