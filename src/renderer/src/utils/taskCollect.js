/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { beijingParts, formatBeijingDateTime } from '@shared/beijingTime.mjs'
import { splitTokens } from './nameList'

/**
 * 任务收集（B2-2 · 2026-12-17）。
 *
 * 口径来自 `docs/plans/active/2026-12-17-pc-app-gap-implementation-plan.md`：
 *   · 班干部/辅导员创建收集任务（标题、说明、必填项、截止时间、附件要求、面向对象）；
 *   · 学生在班干部端提交；同一任务同一学号已有有效提交时提示重复，引导「撤回修改」；
 *   · 修改保留历史版本（记录自身的 history + mutation revision），可撤回；
 *   · 汇总给出已交 / 未交 / 迟交名单，催办只生成本地名单（复制/导出，无推送）。
 *
 * 这里只做**纯函数**：截止判定、名单口径、重复判定、补丁形状。
 * 页面负责弹窗与提示，写入仍走 `stores/mutation.js`。
 */

/** 面向对象 */
export const TASK_AUDIENCE = Object.freeze({
  CLASS: 'class',
  SELECTED: 'selected'
})

export const TASK_AUDIENCE_LABELS = Object.freeze({
  class: '全班',
  selected: '指定学生'
})

/** 提交状态（撤回后保留记录，便于再次提交时沿用同一行） */
export const TASK_SUBMISSION_STATUS = Object.freeze({
  SUBMITTED: 'submitted',
  WITHDRAWN: 'withdrawn'
})

export const TASK_SUBMISSION_STATUS_LABELS = Object.freeze({
  submitted: '已提交',
  withdrawn: '已撤回'
})

/** 汇总行状态（missing 不是提交记录的状态，只出现在名单统计里） */
export const TASK_ROSTER_STATUS_LABELS = Object.freeze({
  submitted: '已交',
  late: '迟交',
  missing: '未交'
})

/** @param {number} n */
function pad2(n) {
  return String(n).padStart(2, '0')
}

/**
 * 某个时间点折算成北京时间的「YYYY-MM-DDTHH:mm」。
 *
 * 截止时间存的就是这个形状（不带时区），所以比较时也把「现在」折算成同一形状，
 * 不依赖本机时区。读不出来返回空串。
 * @param {any} [value=new Date()]
 * @returns {string}
 */
export function beijingWallString(value = new Date()) {
  const p = beijingParts(value)
  if (!p) return ''
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`
}

/**
 * 把「日期 + 时分」收成截止时间字符串；不合法返回空串。
 * @param {any} date
 * @param {any} [time]
 * @returns {string}
 */
export function normalizeDueAt(date, time) {
  const d = String(date || '').trim()
  const t = String(time || '').trim() || '23:59'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return ''
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return ''
  return `${d}T${t}`
}

/**
 * 截止时间拆回表单用的日期与时分。
 * @param {any} dueAt
 * @returns {{date:string, time:string}}
 */
export function splitDueAt(dueAt) {
  const text = String(dueAt || '')
  const [date = '', time = ''] = text.split('T')
  return { date, time: time || '23:59' }
}

/**
 * 截止时间的展示文案（统一标「北京时间」）。
 * @param {any} dueAt
 * @returns {string}
 */
export function dueAtText(dueAt) {
  const text = String(dueAt || '').trim()
  if (!text) return '未设截止时间'
  return `${text.replace('T', ' ')}（北京时间）`
}

/**
 * 这个任务现在是否已截止。
 * @param {any} task
 * @param {any} [now]
 * @returns {boolean}
 */
export function isTaskClosed(task, now = new Date()) {
  const due = String(task && task.dueAt || '').trim()
  if (!due) return false
  return beijingWallString(now) >= due
}

/**
 * 任务状态（只用于列表徽标，和「已交/未交」不是一回事）。
 * @param {any} task
 * @param {any} [now]
 * @returns {'open'|'closed'}
 */
export function taskStateOf(task, now = new Date()) {
  return isTaskClosed(task, now) ? 'closed' : 'open'
}

/** @param {string} state */
export function taskStateLabel(state) {
  return state === 'closed' ? '已截止' : '进行中'
}

/** @param {string} state */
export function taskStateVariant(state) {
  return state === 'closed' ? 'default' : 'success'
}

/**
 * 任务面向哪些学生（按花名册顺序，姓名/学号都为空的行跳过）。
 * @param {any} task
 * @param {any[]} students
 * @returns {Array<Record<string, any>>}
 */
export function audienceStudents(task, students) {
  const list = (Array.isArray(students) ? students : []).filter(s => s && s.name)
  const className = String(task && task.className || '').trim()
  const scoped = className ? list.filter(s => String(s.class || '') === className) : list
  if (String(task && task.audience || TASK_AUDIENCE.CLASS) !== TASK_AUDIENCE.SELECTED) return scoped
  const names = new Set((task && Array.isArray(task.audienceNames) ? task.audienceNames : []).map(String))
  return scoped.filter(s => names.has(String(s.name)))
}

/**
 * 这个任务是否面向某个学生。
 * @param {any} task
 * @param {any} student
 * @param {any[]} [students]
 * @returns {boolean}
 */
export function isAssignedToStudent(task, student, students = []) {
  if (!task || !student || !student.name) return false
  return audienceStudents(task, students.length ? students : [student])
    .some(s => String(s.studentNo || '') === String(student.studentNo || '') ||
      String(s.name) === String(student.name))
}

/**
 * 某任务下某学号的**最新**提交（含已撤回）。
 * 用来判断"再次提交时是新建还是沿用原来那一行"。
 * @param {any[]} submissions
 * @param {string} collectionId
 * @param {string} studentNo
 * @returns {any|null}
 */
export function findSubmission(submissions, collectionId, studentNo) {
  const list = (Array.isArray(submissions) ? submissions : [])
    .filter(s => s && String(s.collectionId || '') === String(collectionId || '') &&
      String(s.studentNo || '') === String(studentNo || ''))
  if (!list.length) return null
  return list.slice().sort((a, b) => String(b.updatedAt || b.submittedAt || '')
    .localeCompare(String(a.updatedAt || a.submittedAt || '')))[0]
}

/**
 * 某任务下某学号的**有效**提交（已撤回不算）。
 * 重复提交提示、汇总统计都按这一份口径。
 * @param {any[]} submissions
 * @param {string} collectionId
 * @param {string} studentNo
 * @returns {any|null}
 */
export function findActiveSubmission(submissions, collectionId, studentNo) {
  const latest = findSubmission(submissions, collectionId, studentNo)
  if (!latest) return null
  return String(latest.status || TASK_SUBMISSION_STATUS.SUBMITTED) === TASK_SUBMISSION_STATUS.WITHDRAWN
    ? null
    : latest
}

/**
 * 北京时间到秒的墙钟串（只用于迟交比较；展示仍用分钟）。
 * @param {any} value
 * @returns {string}
 */
function beijingWallSeconds(value) {
  const p = beijingParts(value)
  if (!p) return ''
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`
}

/**
 * 这次提交算不算迟交（按首次提交时间与截止时间比）。
 * @param {any} task
 * @param {any} submission
 * @returns {boolean}
 */
export function isLateSubmission(task, submission) {
  const due = String(task && task.dueAt || '').trim()
  const submittedAt = String(submission && submission.submittedAt || '').trim()
  if (!due || !submittedAt) return false
  const submitted = beijingWallSeconds(submittedAt)
  if (!submitted) return false
  // dueAt 是分钟精度：补上 :00 后严格大于才算迟交（恰好卡点不算）。
  return submitted > `${due}:00`
}

/**
 * 解析「必填项」输入（「、」「,」分隔），去重后返回字段名数组。
 * @param {any} value
 * @returns {string[]}
 */
export function parseRequiredFields(value) {
  const seen = new Set()
  const out = []
  for (const token of splitTokens(value)) {
    if (seen.has(token)) continue
    seen.add(token)
    out.push(token)
  }
  return out
}

/**
 * 提交前的必填校验。返回的 errors 直接逐条展示，不做"静默失败"。
 * @param {any} task
 * @param {{values?:Record<string, any>, attachmentName?:any}} form
 * @returns {{ok:boolean, errors:string[]}}
 */
export function validateSubmissionForm(task, form = {}) {
  const errors = []
  const values = form.values && typeof form.values === 'object' ? form.values : {}
  for (const key of (task && Array.isArray(task.requiredFields) ? task.requiredFields : [])) {
    if (!String(values[key] == null ? '' : values[key]).trim()) errors.push(`请填写「${key}」`)
  }
  if (task && task.attachmentRequired && !String(form.attachmentName || '').trim()) {
    errors.push('请填写附件文件名或存放位置，便于班委核对')
  }
  return { ok: errors.length === 0, errors }
}

/**
 * 新建提交记录的字段形状。
 * @param {{task:any, student:any, id:string, form:any, actor?:string, now?:any}} input
 */
export function buildSubmissionRecord({ task, student, id, form, actor = '', now = new Date() }) {
  const at = new Date(now).toISOString()
  const record = {
    id,
    collectionId: String(task && task.id || ''),
    studentNo: String(student && student.studentNo || ''),
    studentName: String(student && student.name || ''),
    className: String(student && student.class || ''),
    values: { ...(form && form.values || {}) },
    content: String(form && form.content || '').trim(),
    attachmentName: String(form && form.attachmentName || '').trim(),
    status: TASK_SUBMISSION_STATUS.SUBMITTED,
    submittedAt: at,
    updatedAt: at,
    submittedBy: String(actor || ''),
    history: []
  }
  return { ...record, late: isLateSubmission(task, record) }
}

/**
 * 修改已有提交（含「撤回后重新提交」）的补丁。
 *
 * 历史版本挂在记录自己的 `history` 上（最多 20 条），revision 由 mutation 推进；
 * 首次提交时间保留，迟交判定不会因为后来改了一次就变。
 * @param {any} existing
 * @param {{task?:any, form?:any, actor?:string, now?:any}} [options]
 */
export function buildSubmissionUpdate(existing, { task = null, form = {}, actor = '', now = new Date() } = {}) {
  const at = new Date(now).toISOString()
  const wasWithdrawn = String(existing && existing.status || '') === TASK_SUBMISSION_STATUS.WITHDRAWN
  const history = Array.isArray(existing && existing.history) ? existing.history.slice() : []
  history.push({
    at,
    actor: String(actor || ''),
    values: { ...(existing && existing.values || {}) },
    content: String(existing && existing.content || ''),
    attachmentName: String(existing && existing.attachmentName || ''),
    status: String(existing && existing.status || TASK_SUBMISSION_STATUS.SUBMITTED)
  })
  const patch = {
    // studentNo 跟着补丁走：班干部端写闸门按它校验「只能改本人提交」。
    studentNo: String(existing && existing.studentNo || ''),
    values: { ...(form && form.values || {}) },
    content: String(form && form.content || '').trim(),
    attachmentName: String(form && form.attachmentName || '').trim(),
    status: TASK_SUBMISSION_STATUS.SUBMITTED,
    submittedAt: wasWithdrawn ? at : String(existing && existing.submittedAt || at),
    updatedAt: at,
    history: history.slice(-20)
  }
  const lateProbe = { ...existing, ...patch }
  return { ...patch, late: isLateSubmission(task, lateProbe) }
}

/**
 * 撤回提交的补丁（保留记录与历史，重新提交时沿用同一行）。
 * @param {any} existing
 * @param {{now?:any}} [options]
 */
export function buildWithdrawPatch(existing, { now = new Date() } = {}) {
  const at = new Date(now).toISOString()
  return {
    studentNo: String(existing && existing.studentNo || ''),
    status: TASK_SUBMISSION_STATUS.WITHDRAWN,
    withdrawnAt: at,
    updatedAt: at
  }
}

/**
 * 汇总一个任务的名单：已交 / 迟交 / 未交。
 *
 * 「未交」= 面向名单里没有有效提交的人（已撤回视为未交）。
 * @param {any} task
 * @param {any[]} submissions
 * @param {any[]} students
 * @param {any} [now]
 */
export function summarizeTask(task, submissions, students, now = new Date()) {
  const rows = audienceStudents(task, students).map(student => {
    const submission = findActiveSubmission(submissions, task && task.id, student.studentNo)
    const late = submission ? isLateSubmission(task, submission) : false
    /** @type {'submitted'|'late'|'missing'} */
    const status = !submission ? 'missing' : (late ? 'late' : 'submitted')
    return {
      name: String(student.name || ''),
      studentNo: String(student.studentNo || ''),
      className: String(student.class || ''),
      submissionId: submission ? String(submission.id || '') : '',
      submittedAt: submission ? String(submission.submittedAt || '') : '',
      status,
      late
    }
  })
  rows.sort((a, b) => String(a.studentNo || a.name).localeCompare(String(b.studentNo || b.name)))
  const submitted = rows.filter(r => r.status !== 'missing')
  const late = rows.filter(r => r.status === 'late')
  const missing = rows.filter(r => r.status === 'missing')
  void now
  return {
    rows,
    submitted,
    late,
    missing,
    counts: {
      audience: rows.length,
      submitted: submitted.length,
      late: late.length,
      missing: missing.length
    }
  }
}

/**
 * 「催办」用的纯文本名单：只列未交的人的姓名与学号。
 * @param {Array<Record<string, any>>} rows
 * @param {any} [task]
 * @returns {string}
 */
export function missingRosterText(rows, task = null) {
  const list = Array.isArray(rows) ? rows : []
  const head = task && task.title ? `任务：${task.title}` : '未交名单'
  if (!list.length) return `${head}\n全部已交。`
  const lines = list.map((row, index) => `${index + 1}. ${row.name || '未填姓名'}${row.studentNo ? `（${row.studentNo}）` : ''}`)
  return `${head}\n共 ${list.length} 人未交：\n${lines.join('\n')}`
}

/**
 * 提交时间的展示（北京时间，不显示秒）。
 * @param {any} value
 * @returns {string}
 */
export function submissionTimeText(value) {
  const text = formatBeijingDateTime(value, { seconds: false })
  return text ? `${text}（北京时间）` : ''
}
