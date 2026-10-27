/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import {
  buildCourseIndex,
  findCourseForScore,
  courseIdFor,
  courseIdentityKey,
  computeCourseTotal
} from './courseModel'
import { termOf } from './term'

/**
 * 成绩导入前建立课程关联。
 *
 * - 能按课程代码 / 学期 + 课程名唯一匹配的，直接写 courseId。
 * - 匹配不到时生成“待审核课程”，但由 ImportDialog 在真正写入前统一征求同意。
 * - 分项成绩在已有权重时自动算总评；新课权重未知时不猜。
 */
/** @param {any} rows @param {any} [store] */
export function prepareScoreCourseLinks(rows, store = {}) {
  const courses = Array.isArray(store.courses) ? store.courses : []
  const index = buildCourseIndex(courses)
  const students = Array.isArray(store.students) ? store.students : []
  const classOf = new Map(students.map((/** @type {any} */ s) => [s.name, String(s.class || '').trim()]))
  const pending = new Map()
  const errors = []
  const nextRows = []

  for (const raw of rows || []) {
    const row = { ...raw }
    const term = String(row.term || termOf('scores', row) || '').trim()
    const name = String(row.subject || row.course || '').trim()
    let course = findCourseForScore(index, { ...row, term, subject: name })
    if (!course && name) {
      const identity = courseIdentityKey({ name, code: row.courseCode || row.code, term })
      course = pending.get(identity)
      if (!course) {
        course = {
          id: courseIdFor({ name, code: row.courseCode || row.code, term }),
          name,
          code: String(row.courseCode || row.code || '').trim(),
          term,
          classNames: [],
          credit: row.credit || '',
          assessmentMethod: '未设置',
          gradeMode: row.usualScore !== undefined || row.finalScore !== undefined ? 'components' : 'total',
          usualWeight: '',
          finalWeight: '',
          fullScore: row.fullScore || 100,
          status: 'active',
          needsReview: true,
          source: 'imported'
        }
        pending.set(identity, course)
      }
      const cls = classOf.get(row.studentName) || row.className || ''
      if (cls && !course.classNames.includes(cls)) course.classNames.push(cls)
    }
    if (!course) {
      errors.push({ line: row.__line || '', message: `成绩「${name || '未填课程'}」无法关联课程` })
      continue
    }
    row.courseId = course.id
    const usual = row.usualScore === '' || row.usualScore == null ? null : Number(row.usualScore)
    const final = row.finalScore === '' || row.finalScore == null ? null : Number(row.finalScore)
    if (usual != null || final != null) {
      const auto = computeCourseTotal({
        gradeMode: course.gradeMode,
        usualWeight: course.usualWeight,
        finalWeight: course.finalWeight,
        usualScore: usual,
        finalScore: final
      })
      if (auto != null) {
        row.autoScore = auto
        if (row.score === '' || row.score == null) {
          row.score = auto
          row.scoreMode = 'auto'
        } else {
          row.scoreMode = 'manual'
        }
      } else if (row.score === '' || row.score == null) {
        errors.push({ line: row.__line || '', message: `「${name}」缺少课程权重或分项成绩，无法计算总评` })
        continue
      }
    }
    nextRows.push(row)
  }

  const newCourses = [...pending.values()]
  return { rows: nextRows, newCourses, errors }
}
