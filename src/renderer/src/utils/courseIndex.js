/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 课程视图的只读取数层。
 *
 * 页面只负责筛选和排版；课程匹配、学生范围、最新成绩、缺分人数与统计
 * 都在这里完成，保证后续课程设置、AI 和导出共用同一份口径。
 */

import {
  normalizeCourse,
  normalizeCourseName,
  buildCourseIndex,
  findCourseForScore
} from './courseModel'
import { latestOf, isRecordPassed, toNum } from './scoreStats'
import { termRank } from './term'
import { compareStudentsByNo } from './studentSort'

const round1 = (/** @type {any} */ n) => Math.round((n + Number.EPSILON) * 10) / 10

/** @param {any} value */
function text(value) {
  return String(value ?? '').trim()
}

/** @param {any} students */
function buildClassOf(students) {
  const map = new Map()
  for (const s of students || []) {
    if (s?.name) map.set(s.name, text(s.class))
  }
  return (/** @type {any} */ name) => map.get(name) || ''
}

/** @param {any} students */
function buildStudentOf(students) {
  const map = new Map()
  for (const s of students || []) {
    if (s?.name && !map.has(s.name)) map.set(s.name, s)
  }
  return (/** @type {any} */ name) => map.get(name) || null
}

/**
 * 建立一次课程工作区索引。后续筛选和详情都读它，避免每行重复全表扫描。
 */
/**
 * @param {{courses?: Record<string, any>[], scores?: Record<string, any>[], students?: Record<string, any>[]}} [input]
 */
export function buildCourseWorkspace({ courses, scores, students } = {}) {
  const normalizedCourses = (courses || []).map(normalizeCourse)
  const courseIndex = buildCourseIndex(normalizedCourses)
  const classOf = buildClassOf(students)
  const studentOf = buildStudentOf(students)
  /** @type {Map<any, any[]>} */
  const byCourseId = new Map(normalizedCourses.map(c => [c.id, []]))
  const unlinked = []

  for (const score of scores || []) {
    if (!score || typeof score !== 'object') continue
    const course = findCourseForScore(courseIndex, score)
    if (!course) {
      unlinked.push(score)
      continue
    }
    const list = byCourseId.get(course.id) || []
    list.push(score)
    byCourseId.set(course.id, list)
  }

  return {
    courses: normalizedCourses,
    scores: scores || [],
    students: students || [],
    classOf,
    studentOf,
    byCourseId,
    unlinked
  }
}

/**
 * @param {any} course
 * @param {any} records
 * @param {any} classOf
 */
function safeCourseClasses(course, records, classOf) {
  const set = new Set(course.classNames || [])
  for (const rec of records) {
    const cls = text(rec.className || classOf(rec.studentName))
    if (cls) set.add(cls)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'zh'))
}

/**
 * @param {any} workspace
 * @param {any} classNames
 */
function eligibleStudents(workspace, classNames) {
  if (!classNames.length) return []
  const classes = new Set(classNames)
  return (/** @type {any[]} */ (workspace.students)).filter((/** @type {any} */ s) => classes.has(text(s.class)))
}

/**
 * @param {any} records
 * @param {any} classOf
 */
function latestByStudent(records, classOf) {
  const map = new Map()
  for (const rec of records) {
    const name = text(rec.studentName)
    if (!name) continue
    const list = map.get(name) || []
    list.push(rec)
    map.set(name, list)
  }
  const out = new Map()
  for (const [name, list] of map) {
    const latest = latestOf(list)
    if (latest) out.set(name, latest)
    else if (list.length) out.set(name, list[list.length - 1])
  }
  return out
}

/**
 * 课程列表 + 每门课的统计。
 *
 * 不在这里做“每个学生都遍历全部成绩”：workspace.byCourseId 已按课程分组，
 * 这里只在该课程的记录里取每个学生的最新一条。
 * @param {any} workspace
 */
export function buildCourseRows(workspace, { term = '', className = '', search = '' } = {}) {
  const query = normalizeCourseName(search)
  const rows = []

  for (const course of workspace.courses) {
    if (term && course.term !== term) continue
    const records = workspace.byCourseId.get(course.id) || []
    const classes = safeCourseClasses(course, records, workspace.classOf)
    if (className && !classes.includes(className)) continue
    if (query && !normalizeCourseName(`${course.name} ${course.code}`).includes(query)) continue

    const latest = latestByStudent(records, workspace.classOf)
    const scored = [...latest.values()].filter(r => Number.isFinite(toNum(r.score)))
    const eligible = eligibleStudents(workspace, className ? [className] : classes)
    const coveredNames = new Set([...latest.keys(), ...eligible.map(s => s.name)])
    const missing = Math.max(0, coveredNames.size - scored.length)
    const avg = scored.length
      ? round1(scored.reduce((sum, r) => sum + toNum(r.score), 0) / scored.length)
      : null
    const passed = scored.filter(r => isRecordPassed(r)).length
    const passRate = scored.length ? Math.round(passed / scored.length * 100) : null

    rows.push({
      ...course,
      classNames: classes,
      students: coveredNames.size,
      scored: scored.length,
      missing,
      avg,
      passRate,
      failCount: Math.max(0, scored.length - passed),
      recordCount: records.length
    })
  }

  return rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    const tr = termRank(b.term) - termRank(a.term)
    if (tr) return tr
    return a.name.localeCompare(b.name, 'zh')
  })
}

/** 课程详情：覆盖班级、学生最新成绩、考试次数与缺分状态。
 * @param {any} workspace
 * @param {any} course
 */
export function buildCourseDetail(workspace, course, { className = '' } = {}) {
  if (!course) return { rows: [], classNames: [], stats: null }
  const records = workspace.byCourseId.get(course.id) || []
  const classes = safeCourseClasses(course, records, workspace.classOf)
  const scopeClasses = className ? [className] : classes
  const eligible = eligibleStudents(workspace, scopeClasses)
  const latest = latestByStudent(records, workspace.classOf)
  const names = className
    ? new Set(eligible.map(s => s.name))
    : new Set([...eligible.map(s => s.name), ...latest.keys()])

  const rows = [...names].map(name => {
    const student = workspace.studentOf(name)
    const rec = latest.get(name) || null
    const attempts = records.filter((/** @type {any} */ r) => r.studentName === name)
    const score = rec && Number.isFinite(toNum(rec.score)) ? toNum(rec.score) : null
    const passed = rec && score != null ? isRecordPassed(rec) : null
    return {
      id: student?.id || rec?.studentId || '',
      studentNo: student?.studentNo || rec?.studentNo || '',
      name,
      className: student?.class || workspace.classOf(name) || rec?.className || '',
      usualScore: rec?.usualScore ?? '',
      finalScore: rec?.finalScore ?? '',
      score: score == null ? '' : rec.score,
      fullScore: rec?.fullScore ?? course.fullScore ?? 100,
      status: score == null ? '未录入' : (passed ? '正常' : '不及格'),
      attempts: attempts.length,
      record: rec
    }
  }).sort(compareStudentsByNo)

  const scoredRows = rows.filter(r => r.score !== '' && Number.isFinite(toNum(r.score)))
  const passed = scoredRows.filter(r => isRecordPassed(r.record)).length
  return {
    rows,
    classNames: classes,
    stats: {
      students: rows.length,
      scored: scoredRows.length,
      missing: rows.length - scoredRows.length,
      avg: scoredRows.length
        ? round1(scoredRows.reduce((sum, r) => sum + toNum(r.score), 0) / scoredRows.length)
        : null,
      passRate: scoredRows.length ? Math.round(passed / scoredRows.length * 100) : null,
      failCount: scoredRows.length - passed
    }
  }
}

/** 顶部一行摘要。
 * @param {any} rows
 */
export function buildCourseSummary(rows) {
  const active = (rows || []).filter((/** @type {any} */ r) => r.status === 'active')
  const studentNames = new Set()
  let scored = 0
  let missing = 0
  let fail = 0
  for (const row of active) {
    scored += row.scored || 0
    missing += row.missing || 0
    fail += row.failCount || 0
  }
  return {
    courses: active.length,
    scored,
    missing,
    fail,
    archived: (rows || []).length - active.length,
    studentNames
  }
}
