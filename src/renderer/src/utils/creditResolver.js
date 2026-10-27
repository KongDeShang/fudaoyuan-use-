/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 成绩学分回退：成绩自带 > 课表匹配 > 按 1 计。
 *
 * 课表是按“格子”存的：同一门课一周可能占两格。这里先按
 * `班级 + 学期 + 归一课程名` 建索引，再把课表里重复格子的学分收进 Set。
 * 只有 Set 恰好一个值才返回；学分冲突时不猜。
 */
import { termOf } from './term'
import { normalizeCourseName } from './timetableQuery'
import { buildCourseIndex, findCourseForScore } from './courseModel'

/**
 * @param {{
 *   timetable?: Object[],
 *   classOf?: (studentName:string) => string,
 *   fallbackTerm?: string
 * }} [options]
 * @returns {(score: Object) => number|null}
 */
export function buildTimetableCreditResolver({
  timetable = [],
  classOf = () => '',
  fallbackTerm = ''
} = {}) {
  const index = new Map()
  for (const lesson of /** @type {Array<any>} */ (timetable || [])) {
    const className = String(lesson?.className || '').trim()
    const course = normalizeCourseName(lesson?.course)
    const credit = Number(lesson?.credit)
    if (!className || !course || !Number.isFinite(credit) || credit <= 0) continue
    const term = termOf('timetable', lesson, fallbackTerm)
    const key = `${className}\u0001${term}\u0001${course}`
    if (!index.has(key)) index.set(key, new Set())
    index.get(key).add(credit)
  }

  return function resolveCredit(/** @type {any} */ score) {
    if (!score) return null
    const className = String(score.className || classOf(score.studentName) || '').trim()
    const course = normalizeCourseName(score.subject || score.course)
    if (!className || !course) return null
    const term = termOf('scores', score, fallbackTerm)
    const values = index.get(`${className}\u0001${term}\u0001${course}`)
    return values && values.size === 1 ? [...values][0] : null
  }
}

/**
 * 课程主数据学分解析器。
 *
 * 只认 courseId，或"学期 + 课程名/代码"的唯一匹配。旧成绩仍可在
 * `computeScoreStats` 里回退到自身学分与课表；这里不猜冲突课程。
 */
export function buildCourseCreditResolver(/** @type {any} */ courses) {
  const index = buildCourseIndex(courses)
  return function resolveCourseCredit(/** @type {any} */ score) {
    const course = findCourseForScore(index, score)
    if (!course) return null
    const credit = Number(course.credit)
    return Number.isFinite(credit) && credit > 0 ? credit : null
  }
}

/**
 * 全站推荐的组合解析器：课程 > 旧成绩 > 课表 > 1。
 *
 * `computeScoreStats` 接收 `courseCreditResolver` 与 `creditResolver` 两个入口，
 * 这样既能让课程学分覆盖旧成绩，又能保持旧测试与旧调用方的兼容。
 */
/**
 * @param {{
 *   courses?: Object[],
 *   timetable?: Object[],
 *   classOf?: (studentName:string) => string,
 *   fallbackTerm?: string
 * }} [options]
 */
export function buildCreditResolvers({ courses = [], timetable = [], classOf = () => '', fallbackTerm = '' } = {}) {
  return {
    courseCreditResolver: buildCourseCreditResolver(courses),
    creditResolver: buildTimetableCreditResolver({ timetable, classOf, fallbackTerm })
  }
}
