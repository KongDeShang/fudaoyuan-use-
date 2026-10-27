/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`


/**
 * v3 → v4：从旧成绩和课表生成课程主数据。
 *
 * 只补结构和关联，不改旧分数。课程学分有多个候选时留空并标记待审核；
 * 旧成绩自己的 credit 仍原样保留，统计层可以继续回退。
 */

import {
  normalizeCourse,
  normalizeCourseName,
  courseIdentityKey,
  courseIdFor
} from './courseModel'
import { termOf } from './term'

/** @param {any} value */
function positiveNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * 在数据副本上生成课程并回填成绩关联。
 * @param {Record<string, any>} data
 * @returns {Record<string, any>}
 */
export function bootstrapCourses(data = {}) {
  const src = data && typeof data === 'object' ? data : {}
  const students = Array.isArray(src.students) ? src.students : []
  const classByStudent = new Map()
  for (const s of students) {
    if (s?.name) classByStudent.set(s.name, String(s.class || '').trim())
  }

  const groups = new Map()
  /** @type {string[]} */
  const scoreGroup = []
  /** @type {string[]} */
  const lessonGroup = []

  /** @param {{name:any, term:any, code:any}} o */
  function ensureGroup({ name, term, code }) {
    const normalized = normalizeCourseName(name)
    if (!normalized) return ''
    const key = courseIdentityKey({ term, name, code })
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name: String(name || '').trim(),
        term: String(term || '').trim(),
        code: String(code || '').trim(),
        credits: new Set(),
        classNames: new Set()
      })
    }
    return key
  }

  const scores = Array.isArray(src.scores) ? src.scores : []
  scores.forEach((rec, index) => {
    if (!rec || typeof rec !== 'object') {
      scoreGroup[index] = ''
      return
    }
    const term = termOf('scores', rec)
    const name = rec.subject || rec.course || rec.courseName
    const key = ensureGroup({ name, term, code: rec.courseCode || rec.code })
    scoreGroup[index] = key
    if (!key) return
    const group = groups.get(key)
    const credit = positiveNumber(rec.credit)
    if (credit) group.credits.add(credit)
    const className = String(rec.className || classByStudent.get(rec.studentName) || '').trim()
    if (className) group.classNames.add(className)
  })

  const timetable = Array.isArray(src.timetable) ? src.timetable : []
  const fallbackTerm = String(src.settings?.semesterLabel || '').trim()
  timetable.forEach((rec, index) => {
    if (!rec || typeof rec !== 'object') {
      lessonGroup[index] = ''
      return
    }
    const term = termOf('timetable', rec, fallbackTerm)
    const key = ensureGroup({ name: rec.course, term, code: rec.courseCode || rec.code })
    lessonGroup[index] = key
    if (!key) return
    const group = groups.get(key)
    const credit = positiveNumber(rec.credit)
    if (credit) group.credits.add(credit)
    const className = String(rec.className || '').trim()
    if (className) group.classNames.add(className)
  })

  const courses = []
  const byIdentity = new Map()
  for (const raw of Array.isArray(src.courses) ? src.courses : []) {
    const course = normalizeCourse(raw)
    if (!course.name) continue
    const key = courseIdentityKey(course)
    const existing = byIdentity.get(key)
    if (existing) {
      existing.classNames = [...new Set([...(existing.classNames || []), ...course.classNames])]
      continue
    }
    byIdentity.set(key, course)
    courses.push(course)
  }

  for (const group of groups.values()) {
    let course = byIdentity.get(group.key)
    const candidates = [...group.credits].sort((a, b) => a - b)
    if (!course) {
      course = normalizeCourse({
        id: courseIdFor({ name: group.name, term: group.term, code: group.code }),
        name: group.name,
        term: group.term,
        code: group.code,
        credit: candidates.length === 1 ? candidates[0] : '',
        classNames: [...group.classNames],
        assessmentMethod: '未设置',
        gradeMode: 'total',
        needsReview: !group.term || candidates.length > 1,
        legacyCreditCandidates: candidates.length > 1 ? candidates : [],
        source: 'migrated'
      })
      byIdentity.set(group.key, course)
      courses.push(course)
    } else {
      course.classNames = [...new Set([...(course.classNames || []), ...group.classNames])]
      if (!course.credit && candidates.length === 1) course.credit = candidates[0]
      if (!course.credit && candidates.length > 1) {
        course.needsReview = true
        course.legacyCreditCandidates = candidates
      }
    }
  }

  const keyToCourseId = new Map()
  for (const course of courses) keyToCourseId.set(courseIdentityKey(course), course.id)

  const nextScores = scores.map((rec, index) => {
    if (!rec || typeof rec !== 'object') return rec
    const courseId = keyToCourseId.get(scoreGroup[index]) || rec.courseId || ''
    return {
      ...rec,
      ...(courseId ? { courseId } : {}),
      usualScore: rec.usualScore ?? '',
      finalScore: rec.finalScore ?? '',
      autoScore: rec.autoScore ?? '',
      scoreMode: rec.scoreMode || 'total'
    }
  })

  const nextTimetable = timetable.map((rec, index) => {
    if (!rec || typeof rec !== 'object') return rec
    const courseId = keyToCourseId.get(lessonGroup[index]) || rec.courseId || ''
    return courseId ? { ...rec, courseId } : { ...rec }
  })

  return {
    ...src,
    courses: courses.map(normalizeCourse),
    scores: nextScores,
    timetable: nextTimetable
  }
}
