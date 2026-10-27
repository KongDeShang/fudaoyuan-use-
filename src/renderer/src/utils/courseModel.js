/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`


/**
 * 课程主数据。
 *
 * 课程不是"成绩记录上的几个字段"：一门课程可以覆盖多个班级、多个学生和多次
 * 考试。这里只放纯数据规则 —— 名称归一、身份键、索引、权重校验与总评计算。
 * 文件系统、Vue 和 store 都不认识，方便迁移、导入、AI 和页面共用同一套口径。
 */

import { matchTerm, termOf } from './term'

export const ASSESSMENT_METHODS = [
  '闭卷考试',
  '开卷考试',
  '课程论文',
  '实践考核',
  '作品评价',
  '过程考核',
  '其他'
]

export const COURSE_STATUS = {
  ACTIVE: 'active',
  ARCHIVED: 'archived'
}

export const COURSE_GRADE_MODE = {
  TOTAL: 'total',
  COMPONENTS: 'components'
}

const GRADE_MODE_VALUES = new Set(Object.values(COURSE_GRADE_MODE))
const COURSE_STATUS_VALUES = new Set(Object.values(COURSE_STATUS))

const SEP = '\u0001'

function text(/** @type {any} */ value) {
  return String(value ?? '').trim()
}

function positiveNumber(/** @type {any} */ value) {
  if (value === '' || value == null) return ''
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : ''
}

/**
 * 课程名归一。只处理"看起来是同一门课"的差异，不做同义词替换：
 * 「高数」不会自动等于「高等数学」，那属于需要用户确认的合并。
 */
export function normalizeCourseName(/** @type {any} */ value) {
  return text(value)
    .replace(/[\u3000\s]+/g, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .toLowerCase()
}

export function normalizeCourseCode(/** @type {any} */ value) {
  return text(value).replace(/[\u3000\s]+/g, '').toUpperCase()
}

/** 课程自然身份：有代码时按代码，没有代码时按学期 + 归一化名称。 */
export function courseIdentityKey(/** @type {any} */ course) {
  const term = matchTerm(course?.term) || text(course?.term)
  const code = normalizeCourseCode(course?.code)
  if (code) return `code${SEP}${term}${SEP}${code}`
  return `name${SEP}${term}${SEP}${normalizeCourseName(course?.name)}`
}

/** 迁移用的稳定 id：同一门课重复迁移得到同一个 id，避免每跑一次多一批课程。 */
export function courseIdFor(/** @type {any} */ course) {
  const key = courseIdentityKey(course)
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `course_${(h >>> 0).toString(36)}`
}

function uniqueClasses(/** @type {any} */ value) {
  const list = Array.isArray(value) ? value : (value == null ? [] : String(value).split(/[,，、;；]/))
  return [...new Set(list.map(text).filter(Boolean))]
}

/**
 * 课程对象唯一构造口。未识别的旧字段原样保留，避免导入/迁移静默丢数据。
 * @param {Record<string, any>} [raw]
 */
export function normalizeCourse(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const name = text(src.name || src.courseName || src.course)
  const term = matchTerm(src.term) || text(src.term)
  const gradeMode = GRADE_MODE_VALUES.has(src.gradeMode)
    ? src.gradeMode
    : (src.gradeMode === 'components' ? 'components' : 'total')
  const usualWeight = src.usualWeight === '' || src.usualWeight == null ? '' : Number(src.usualWeight)
  const finalWeight = src.finalWeight === '' || src.finalWeight == null ? '' : Number(src.finalWeight)
  const id = text(src.id) || courseIdFor({ name, code: src.code, term })

  return {
    ...src,
    id,
    name,
    normalizedName: normalizeCourseName(name),
    code: text(src.code || src.courseCode),
    term,
    classNames: uniqueClasses(src.classNames || src.classes || src.className),
    credit: positiveNumber(src.credit),
    assessmentMethod: text(src.assessmentMethod) || '未设置',
    assessmentMethodCustom: text(src.assessmentMethodCustom),
    gradeMode,
    usualWeight: Number.isFinite(usualWeight) ? usualWeight : '',
    finalWeight: Number.isFinite(finalWeight) ? finalWeight : '',
    fullScore: positiveNumber(src.fullScore) || 100,
    status: COURSE_STATUS_VALUES.has(src.status) ? src.status : COURSE_STATUS.ACTIVE,
    needsReview: src.needsReview === true,
    legacyCreditCandidates: Array.isArray(src.legacyCreditCandidates)
      ? [...new Set(src.legacyCreditCandidates.map(Number).filter(n => Number.isFinite(n) && n > 0))]
      : [],
    notes: text(src.notes),
    source: text(src.source) || 'manual'
  }
}

/** 权重问题；返回空数组表示可用于分项制。 */
export function courseWeightErrors(/** @type {any} */ course) {
  if (course?.gradeMode !== COURSE_GRADE_MODE.COMPONENTS) return []
  const usual = Number(course.usualWeight)
  const final = Number(course.finalWeight)
  const out = []
  if (!Number.isFinite(usual) || usual < 0 || usual > 100) out.push('平时成绩占比必须在 0–100 之间')
  if (!Number.isFinite(final) || final < 0 || final > 100) out.push('期末成绩占比必须在 0–100 之间')
  if (!out.length && Math.abs(usual + final - 100) > 0.001) out.push('平时成绩与期末成绩占比之和必须为 100%')
  return out
}

/** 只填一侧时补齐另一侧；非法输入原样返回空串，由调用方提示。 */
export function complementWeight(/** @type {any} */ value) {
  if (value === '' || value == null) return ''
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 100) return ''
  return Math.round((100 - n) * 10) / 10
}

function scoreNumber(/** @type {any} */ value) {
  if (value === '' || value == null) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function roundScore1(/** @type {any} */ value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 10) / 10 : null
}

/**
 * 自动总评。只在分项制、两项分数都有且权重合法时返回数字。
 * 缺一项就返回 null —— "待补分"不是 0 分。
 */
/**
 * @param {{usualScore?: any, finalScore?: any, usualWeight?: any, finalWeight?: any, gradeMode?: string}} [input]
 */
export function computeCourseTotal({ usualScore, finalScore, usualWeight, finalWeight, gradeMode = COURSE_GRADE_MODE.COMPONENTS } = {}) {
  if (gradeMode !== COURSE_GRADE_MODE.COMPONENTS) return null
  const errors = courseWeightErrors({ gradeMode, usualWeight, finalWeight })
  if (errors.length) return null
  const u = scoreNumber(usualScore)
  const f = scoreNumber(finalScore)
  if (u == null || f == null || u < 0 || f < 0) return null
  return roundScore1((u * Number(usualWeight) + f * Number(finalWeight)) / 100)
}

/** 课程索引：id、代码、学期+名称三路查找；按学期+名称可能有多条。 */
export function buildCourseIndex(/** @type {any} */ courses) {
  const byId = new Map()
  const byCode = new Map()
  const byName = new Map()

  for (const raw of courses || []) {
    const course = normalizeCourse(raw)
    if (!course.id || byId.has(course.id)) continue
    byId.set(course.id, course)
    if (course.code) {
      const key = `${course.term}${SEP}${normalizeCourseCode(course.code)}`
      const list = byCode.get(key) || []
      list.push(course)
      byCode.set(key, list)
    }
    if (course.normalizedName) {
      const key = `${course.term}${SEP}${course.normalizedName}`
      const list = byName.get(key) || []
      list.push(course)
      byName.set(key, list)
    }
  }
  return { byId, byCode, byName }
}

/**
 * 成绩 → 课程。优先 courseId；没有关联时只接受"学期 + 名称/代码"唯一匹配。
 * 同一键命中多门课程时返回 null，交给待审核，不随机挑一门。
 */
export function findCourseForScore(/** @type {any} */ index, /** @type {any} */ score) {
  if (!index || !score) return null
  const byId = score.courseId && index.byId.get(String(score.courseId))
  if (byId) return byId

  const term = termOf('scores', score)
  if (!term) return null
  const code = normalizeCourseCode(score.courseCode || score.code)
  if (code) {
    const list = index.byCode.get(`${term}${SEP}${code}`) || []
    return list.length === 1 ? list[0] : null
  }

  const name = normalizeCourseName(score.subject || score.course || score.courseName)
  if (!name) return null
  const list = index.byName.get(`${term}${SEP}${name}`) || []
  return list.length === 1 ? list[0] : null
}

/**
 * 给一组班级补出课程覆盖范围；只用于展示，不改课程主数据。
 * @param {Record<string, any>} course
 * @param {Record<string, any>[]} scores
 * @param {(studentName:string)=>string} [classOf]
 */
export function courseClassNames(course, scores, classOf = () => '') {
  const set = new Set(Array.isArray(course?.classNames) ? course.classNames.filter(Boolean) : [])
  const index = buildCourseIndex([course])
  for (const rec of scores || []) {
    if (!rec || (course?.id && rec.courseId && rec.courseId !== course.id)) continue
    const matched = findCourseForScore(index, rec)
    if (!matched) continue
    const cls = text(classOf(rec.studentName))
    if (cls) set.add(cls)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'zh'))
}
