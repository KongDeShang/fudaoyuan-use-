/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 课表查询的共享口径。
 *
 * AI 规则回答、ReAct 读工具和测试都从这里取数，避免三处各自写一遍
 * “班级 + 学期 + 星期 + 第几节”的过滤。这里不渲染文案，只返回结构化结果。
 */
import { toDateStr, weekOfDate } from './dates'
import { DAYS, PERIODS, dayLabel, periodLabel, dayValue, periodValue } from './schedule'
import { currentTermOf, matchTerm, termOf } from './term'
import { extractClassFilter } from './ai/queryFilters'

const PART_RANGES = {
  morning: [1, 2, 3, 4],
  afternoon: [5, 6, 7, 8],
  evening: [9, 10]
}

/** @param {any} v */
function text(v) {
  return String(v == null ? '' : v).trim()
}

/** 课程名归一：只处理空格和全/半角括号，不猜测“高数”=“高等数学”。
 * @param {any} v
 */
export function normalizeCourseName(v) {
  return text(v)
    .replace(/\s+/g, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .toLowerCase()
}

/** @param {any} store */
function classesOf(store) {
  const names = new Set((store?.classList || []).map(text).filter(Boolean))
  for (const s of store?.students || []) if (s?.class) names.add(text(s.class))
  return [...names]
}

/**
 * @param {any} dateStr
 * @param {any} days
 */
function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  d.setDate(d.getDate() + days)
  return toDateStr(d)
}

/** @param {any} now */
function currentDayOfWeek(now) {
  return ((now.getDay() + 6) % 7) + 1
}

/**
 * @param {any} question
 * @param {any} now
 */
function parseDay(question, now) {
  const q = text(question)
  const direct = DAYS.find(d => q.includes(d.label) || q.includes(`星期${d.short}`))
  if (direct) return direct.value
  if (q.includes('明天')) {
    const d = new Date(`${addDays(toDateStr(now), 1)}T00:00:00`)
    return currentDayOfWeek(d)
  }
  if (q.includes('后天')) {
    const d = new Date(`${addDays(toDateStr(now), 2)}T00:00:00`)
    return currentDayOfWeek(d)
  }
  if (q.includes('今天')) return currentDayOfWeek(now)
  const raw = q.match(/(?:周|星期)\s*([1-7]|[一二三四五六日天])/)
  if (raw) return dayValue(raw[0]) || null
  return null
}

/** @param {any} question */
function parsePart(question) {
  const q = text(question)
  if (/上午|早上|早晨/.test(q)) return { key: 'morning', label: '上午', periods: PART_RANGES.morning }
  if (/下午/.test(q)) return { key: 'afternoon', label: '下午', periods: PART_RANGES.afternoon }
  if (/晚上|傍晚/.test(q)) return { key: 'evening', label: '晚上', periods: PART_RANGES.evening }
  if (/中午/.test(q)) return { key: 'noon', label: '中午', periods: [3, 4, 5] }
  const m = q.match(/第?\s*([0-9]{1,2}|[一二三四五六七八九十]{1,3})\s*节/)
  if (m) {
    const p = periodValue(m[0])
    return p ? { key: `period:${p}`, label: `第${p}节`, periods: [p] } : null
  }
  return { key: 'all', label: '全天', periods: PERIODS.map(p => p.value) }
}

/**
 * 从问题里解析查询上下文。班级优先级：明确班级 > 工作区班级 > 唯一班级。
 * 无法唯一确定时返回 `needsClass:true`，由上层负责澄清。
 */
/**
 * @param {any} store
 * @param {any} question
 */
export function resolveTimetableContext(store, question, now = new Date()) {
  const classes = classesOf(store)
  const q = text(question)
  const explicit = extractClassFilter(q, store?.students || [])
  let className = explicit?.value || ''
  let classOptions = []
  if (!className) {
    const workspace = text(store?.settings?.workspaceClass)
    if (workspace && (!classes.length || classes.includes(workspace))) className = workspace
    else if (classes.length === 1) className = classes[0]
  }
  if (explicit?.ambiguous) classOptions = explicit.ambiguous
  else if (!className && classes.length) classOptions = classes.slice(0, 5)
  const term = matchTerm(q)
    || (/这学期|本学期/.test(q) ? text(store?.settings?.semesterLabel) : '')
    || currentTermOf('timetable', store?.timetable, store?.settings?.semesterLabel)
    || ''
  const day = parseDay(q, now)
  const part = parsePart(q)
  const week = weekOfDate(toDateStr(now), store?.settings?.semesterStart)
  return {
    className,
    classOptions,
    needsClass: !className,
    term,
    day,
    dayLabel: day ? dayLabel(day) : '',
    part,
    periods: part?.periods || PERIODS.map(p => p.value),
    week,
    now,
    today: toDateStr(now)
  }
}

/**
 * @param {any} weeks
 * @param {any} week
 */
function weekMatches(weeks, week) {
  const s = text(weeks)
  if (!s || s === '每周') return true
  if (s === '单周') return !Number.isFinite(week) || week % 2 === 1
  if (s === '双周') return !Number.isFinite(week) || week % 2 === 0
  if (!Number.isFinite(week)) return true
  const range = s.match(/(\d+)\s*[-~至]\s*(\d+)/)
  if (range) return week >= Number(range[1]) && week <= Number(range[2])
  const list = s.match(/^\d+(?:\s*[,、]\s*\d+)*\s*周?$/)
  if (list) return (s.match(/\d+/g) || []).map(Number).includes(week)
  return true
}

/**
 * @param {any} lesson
 * @param {any} term
 */
function lessonMatchesTerm(lesson, term) {
  return !term || termOf('timetable', lesson, term) === term
}

/** 某个班、某学期、某天（可限定上午/下午）的课。
 * @param {any} store
 * @param {any} context
 */
export function dayLessons(store, context) {
  if (!context?.className || !context.day) return []
  return (/** @type {any[]} */ (store?.timetable) || [])
    .filter((/** @type {any} */ l) => l && l.className === context.className)
    .filter((/** @type {any} */ l) => lessonMatchesTerm(l, context.term))
    .filter((/** @type {any} */ l) => Number(l.dayOfWeek) === Number(context.day))
    .filter((/** @type {any} */ l) => context.periods.includes(Number(l.period)))
    .filter((/** @type {any} */ l) => weekMatches(l.weeks, context.week))
    .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(a.period) - Number(b.period))
}

/**
 * 查课程。班级为空时跨班搜索；返回不同“课程 + 教师 + 地点”组合。
 * 同名课程若在同一班同教师同地点占多格，只保留一条；具体节次在 slots 里。
 */
/**
 * @param {any} store
 * @param {{course?:string, className?:string, term?:string}} [options]
 */
export function courseLessons(store, { course, className = '', term = '' } = {}) {
  const wanted = normalizeCourseName(course)
  if (!wanted) return []
  const pool = (/** @type {any[]} */ (store?.timetable) || []).filter((/** @type {any} */ l) => {
    if (!l || !normalizeCourseName(l.course)) return false
    if (className && l.className !== className) return false
    return lessonMatchesTerm(l, term)
  })
  let hits = pool.filter((/** @type {any} */ l) => normalizeCourseName(l.course) === wanted)
  if (!hits.length) {
    const partial = pool.filter((/** @type {any} */ l) => {
      const n = normalizeCourseName(l.course)
      return n.includes(wanted) || wanted.includes(n)
    })
    const names = new Set(partial.map((/** @type {any} */ l) => normalizeCourseName(l.course)))
    if (names.size === 1) hits = partial
  }
  const map = new Map()
  for (const l of hits) {
    const key = [l.className, normalizeCourseName(l.course), l.teacher || '', l.location || '', l.credit || ''].join('|')
    let group = map.get(key)
    if (!group) {
      group = { course: l.course, className: l.className, teacher: l.teacher || '', location: l.location || '', credit: l.credit ?? '', slots: [] }
      map.set(key, group)
    }
    group.slots.push(l)
  }
  return [...map.values()]
}

/** 从问题里找出课表里真实存在的课程名（长名优先，避免“高数”截断“高等数学”）。 */
/**
 * @param {any} store
 * @param {any} question
 */
export function courseFromQuestion(store, question, { className = '', term = '' } = {}) {
  const q = normalizeCourseName(question)
  if (!q) return ''
  const names = [...new Set((store?.timetable || [])
    .filter((/** @type {any} */ l) => l && (!className || l.className === className) && lessonMatchesTerm(l, term))
    .map((/** @type {any} */ l) => text(l.course))
    .filter(Boolean))]
    .sort((a, b) => b.length - a.length)
  return names.find(n => q.includes(normalizeCourseName(n))) || ''
}

/**
 * 学分汇总：同一门课多格只算一次。学分冲突时不猜，返回 conflicts。
 */
/**
 * @param {any} store
 * @param {{className?:string, term?:string}} [options]
 */
export function courseCredits(store, { className, term = '' } = {}) {
  if (!className) return { total: 0, courses: [], conflicts: [] }
  const byCourse = new Map()
  for (const l of (store?.timetable || [])) {
    if (!l || l.className !== className || !lessonMatchesTerm(l, term)) continue
    const key = normalizeCourseName(l.course)
    if (!key) continue
    if (!byCourse.has(key)) byCourse.set(key, { course: l.course, credits: new Set() })
    if (Number.isFinite(Number(l.credit)) && Number(l.credit) > 0) {
      byCourse.get(key).credits.add(Number(l.credit))
    }
  }
  let total = 0
  const courses = []
  const conflicts = []
  for (const item of byCourse.values()) {
    const vals = [...item.credits]
    if (vals.length === 1) {
      total += vals[0]
      courses.push({ course: item.course, credit: vals[0] })
    } else if (vals.length > 1) {
      conflicts.push({ course: item.course, credits: vals })
    }
  }
  return { total, courses, conflicts }
}

/** 给 AI/工具共用的一行课程描述。
 * @param {any} lesson
 */
export function formatLesson(lesson) {
  const period = Number(lesson?.period)
  const p = periodLabel(period) || (period ? `第${period}节` : '')
  return [p, lesson?.course, lesson?.teacher, lesson?.location, lesson?.credit ? `${lesson.credit} 学分` : '',
    lesson?.weeks && lesson.weeks !== '每周' ? lesson.weeks : ''].filter(Boolean).join(' · ')
}
