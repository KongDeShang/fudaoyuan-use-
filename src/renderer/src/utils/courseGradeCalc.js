/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import {
  normalizeCourse,
  computeCourseTotal,
  roundScore1,
  COURSE_GRADE_MODE
} from './courseModel'

/** @param {any} value */
function numberOrBlank(value) {
  if (value === '' || value == null) return ''
  const n = Number(value)
  return Number.isFinite(n) ? n : ''
}

/** @param {any} value @param {any} fullScore */
function within(value, fullScore) {
  return value === '' || (value >= 0 && value <= Number(fullScore || 100))
}

/**
 * 单条课程成绩 → 要写入成绩记录的补丁。
 *
 * `auto`：自动总评；`manual`：手工修正总评；`total`：旧总分制。
 */
export function gradePatchForCourse(/** @type {any} */ courseInput, input = /** @type {any} */ ({})) {
  const course = normalizeCourse(courseInput)
  const fullScore = Number(course.fullScore) || 100
  const mode = input.scoreMode || (course.gradeMode === COURSE_GRADE_MODE.COMPONENTS ? 'auto' : 'total')
  const usualScore = numberOrBlank(input.usualScore)
  const finalScore = numberOrBlank(input.finalScore)
  const manualScore = numberOrBlank(input.score)
  const errors = []

  if (!within(usualScore, fullScore)) errors.push(`平时成绩必须在 0–${fullScore} 之间`)
  if (!within(finalScore, fullScore)) errors.push(`期末成绩必须在 0–${fullScore} 之间`)
  if (!within(manualScore, fullScore)) errors.push(`总评必须在 0–${fullScore} 之间`)

  if (course.gradeMode !== COURSE_GRADE_MODE.COMPONENTS || mode === 'total') {
    if (manualScore === '') errors.push('请填写总评成绩')
    return {
      ok: errors.length === 0,
      errors,
      patch: {
        usualScore: '',
        finalScore: '',
        autoScore: '',
        score: manualScore,
        scoreMode: 'total',
        fullScore
      }
    }
  }

  const autoScore = computeCourseTotal({
    gradeMode: COURSE_GRADE_MODE.COMPONENTS,
    usualWeight: course.usualWeight,
    finalWeight: course.finalWeight,
    usualScore,
    finalScore
  })

  if (mode === 'manual') {
    if (manualScore === '') errors.push('请填写手工修正后的总评')
    return {
      ok: errors.length === 0,
      errors,
      patch: {
        usualScore,
        finalScore,
        autoScore: autoScore == null ? '' : autoScore,
        score: manualScore,
        scoreMode: 'manual',
        fullScore
      }
    }
  }

  if (autoScore == null) errors.push('请补全平时成绩和期末成绩')
  return {
    ok: errors.length === 0,
    errors,
    patch: {
      usualScore,
      finalScore,
      autoScore: autoScore == null ? '' : autoScore,
      score: autoScore == null ? '' : autoScore,
      scoreMode: 'auto',
      fullScore
    }
  }
}

/** 重新计算一条自动总评；手工修正保持不动。 */
export function recalcAutoRecord(/** @type {any} */ courseInput, /** @type {any} */ record) {
  const course = normalizeCourse(courseInput)
  if (course.gradeMode !== COURSE_GRADE_MODE.COMPONENTS || record?.scoreMode === 'manual') return null
  const autoScore = computeCourseTotal({
    gradeMode: COURSE_GRADE_MODE.COMPONENTS,
    usualWeight: course.usualWeight,
    finalWeight: course.finalWeight,
    usualScore: record?.usualScore,
    finalScore: record?.finalScore
  })
  if (autoScore == null) return null
  const score = roundScore1(autoScore)
  if (Number(record.score) === score && Number(record.autoScore) === score && record.scoreMode === 'auto') return null
  return { autoScore: score, score, scoreMode: 'auto', fullScore: Number(course.fullScore) || 100 }
}

/**
 * 解析批量录入文本。每行：学号/姓名、平时、期末；总分制则是 学号/姓名、总评。
 * 这里只解析格式，学生匹配与最终写入由调用方完成。
 */
export function parseBulkGradeText(/** @type {any} */ text, { mode = 'components', fullScore = 100 } = {}) {
  /** @type {any[]} */
  const rows = []
  /** @type {any[]} */
  const errors = []
  const lines = String(text || '').split(/\r?\n/)
  lines.forEach((line, index) => {
    if (!line.trim()) return
    const parts = line.split(/[\t,，]/).map(v => v.trim())
    const lineNo = index + 1
    if (mode === 'components') {
      if (parts.length < 3 || !parts[0]) {
        errors.push({ line: lineNo, message: '应为：学号或姓名、平时成绩、期末成绩' })
        return
      }
      const usual = Number(parts[1])
      const final = Number(parts[2])
      if (!Number.isFinite(usual) || usual < 0 || usual > fullScore || !Number.isFinite(final) || final < 0 || final > fullScore) {
        errors.push({ line: lineNo, message: `平时/期末成绩必须是 0–${fullScore} 的数字` })
        return
      }
      rows.push({ line: lineNo, identifier: parts[0], usualScore: usual, finalScore: final })
    } else {
      if (parts.length < 2 || !parts[0]) {
        errors.push({ line: lineNo, message: '应为：学号或姓名、总评成绩' })
        return
      }
      const score = Number(parts[1])
      if (!Number.isFinite(score) || score < 0 || score > fullScore) {
        errors.push({ line: lineNo, message: `总评成绩必须是 0–${fullScore} 的数字` })
        return
      }
      rows.push({ line: lineNo, identifier: parts[0], score })
    }
  })
  return { rows, errors }
}
