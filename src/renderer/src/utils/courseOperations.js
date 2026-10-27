/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import {
  normalizeCourse,
  courseIdentityKey,
  courseWeightErrors,
  COURSE_GRADE_MODE
} from './courseModel'

/** @param {any} value */
function text(value) {
  return String(value ?? '').trim()
}

/**
 * @param {any} courseId
 * @param {any[]} scores
 * @param {any[]} timetable
 */
export function courseUsage(courseId, scores, timetable = []) {
  const scoreRows = (scores || []).filter(r => r && r.courseId === courseId)
  const lessonRows = (timetable || []).filter(r => r && r.courseId === courseId)
  return {
    records: scoreRows.length,
    students: new Set(scoreRows.map(r => text(r.studentName)).filter(Boolean)).size,
    classes: new Set([
      ...scoreRows.map(r => text(r.className)),
      ...lessonRows.map(r => text(r.className))
    ].filter(Boolean)).size,
    scoreRows,
    lessonRows
  }
}

/**
 * @param {any} draft
 * @param {any[]} courses
 * @param {any} currentId
 */
export function validateCourseDraft(draft, courses, currentId = '') {
  const course = normalizeCourse(draft)
  const errors = []
  if (!course.name) errors.push('请填写课程名称')
  if (!course.term) errors.push('请选择或填写学期')
  if (!(Number(course.credit) > 0)) errors.push('学分必须大于 0')
  if (!(Number(course.fullScore) > 0)) errors.push('满分必须大于 0')
  if (!course.assessmentMethod || course.assessmentMethod === '未设置') errors.push('请选择考核方式')
  if (course.assessmentMethod === '其他' && !course.assessmentMethodCustom) errors.push('请填写自定义考核方式')
  if (course.gradeMode === COURSE_GRADE_MODE.COMPONENTS) errors.push(...courseWeightErrors(course))

  const identity = courseIdentityKey(course)
  const duplicate = (courses || []).find(c => c.id !== currentId && courseIdentityKey(normalizeCourse(c)) === identity)
  if (duplicate) {
    errors.push(course.code
      ? `同一学期已有课程代码「${course.code}」`
      : `同一学期已有同名课程「${course.name}」`)
  }
  return { ok: errors.length === 0, errors, course }
}

/**
 * @param {any} before
 * @param {any} after
 * @param {{scores?: any[], timetable?: any[]}} options
 */
export function courseChangeImpact(before, after, { scores = [], timetable = [] } = {}) {
  const oldCourse = normalizeCourse(before)
  const nextCourse = normalizeCourse(after)
  const usage = courseUsage(oldCourse.id, scores, timetable)
  const creditChanged = Number(oldCourse.credit) !== Number(nextCourse.credit)
  const weightChanged = Number(oldCourse.usualWeight) !== Number(nextCourse.usualWeight)
    || Number(oldCourse.finalWeight) !== Number(nextCourse.finalWeight)
    || oldCourse.gradeMode !== nextCourse.gradeMode
  const assessmentChanged = oldCourse.assessmentMethod !== nextCourse.assessmentMethod
    || oldCourse.assessmentMethodCustom !== nextCourse.assessmentMethodCustom
  const nameChanged = oldCourse.name !== nextCourse.name
  return {
    ...usage,
    creditChanged,
    weightChanged,
    assessmentChanged,
    nameChanged,
    changed: creditChanged || weightChanged || assessmentChanged || nameChanged
      || Number(oldCourse.fullScore) !== Number(nextCourse.fullScore)
      || JSON.stringify(oldCourse.classNames) !== JSON.stringify(nextCourse.classNames)
  }
}

/**
 * 合并课程的可执行计划。返回改动前后快照，调用方负责一次性落库；
 * 撤销台账也直接读这里的快照。
 * @param {{courses?: any[], scores?: any[], timetable?: any[], sourceId?: any, targetId?: any}} input
 */
export function buildCourseMergePlan({ courses, scores, timetable, sourceId, targetId }) {
  const sourceBefore = (courses || []).find(c => c.id === sourceId)
  const targetBefore = (courses || []).find(c => c.id === targetId)
  if (!sourceBefore) return { ok: false, reason: '找不到被合并课程' }
  if (!targetBefore) return { ok: false, reason: '找不到目标课程' }
  if (sourceId === targetId) return { ok: false, reason: '不能合并到自身' }
  if (sourceBefore.term !== targetBefore.term) {
    return { ok: false, reason: '只能合并同学期课程；跨学期合并会污染成绩归属' }
  }

  const changedScores = (scores || [])
    .filter(r => r && r.courseId === sourceId)
    .map(r => ({ id: r.id, before: { ...r }, after: { courseId: targetId } }))
  const changedTimetable = (timetable || [])
    .filter(r => r && r.courseId === sourceId)
    .map(r => ({ id: r.id, before: { ...r }, after: { courseId: targetId } }))

  const sourceAfter = {
    ...sourceBefore,
    status: 'archived',
    mergedInto: targetId
  }
  const targetAfter = {
    ...targetBefore,
    classNames: [...new Set([...(targetBefore.classNames || []), ...(sourceBefore.classNames || [])])]
  }

  return {
    ok: true,
    sourceBefore: { ...sourceBefore },
    targetBefore: { ...targetBefore },
    sourceAfter,
    targetAfter,
    changedScores,
    changedTimetable,
    stats: {
      students: new Set(changedScores.map(x => x.before.studentName).filter(Boolean)).size,
      records: changedScores.length,
      timetableRows: changedTimetable.length
    }
  }
}
