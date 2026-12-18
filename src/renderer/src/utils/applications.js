/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { beijingWallString, normalizeDueAt } from './taskCollect'

/**
 * 学生申请审批的状态机（B2-3 · 2026-12-17）。
 *
 * 口径来自 `docs/plans/active/2026-12-17-pc-app-gap-implementation-plan.md`：
 *   提交（类型、原因、附件）→ 班干部初审（通过/驳回，驳回必填原因）
 *   → 辅导员终审（通过/驳回，必填原因）→ 完成；终审前可撤回。
 *
 * 这里只做**纯函数**：谁能从哪个状态走到哪个状态、时间线怎么拼、顺延截止怎么判。
 * 页面负责弹窗与提示，写入仍走 `stores/mutation.js` —— 状态机不直接改数组。
 *
 * 跨端口径（B0-D2）：班干部端初审后停在「待辅导员终审」，经交接批次上交；
 * 辅导员端看到后终审。本机不假装实时审批，也不自动通过。
 */

/** 申请类型（覆盖请假、证明、调宿等常见班务；其余走「其他」） */
export const APPLICATION_TYPES = Object.freeze({
  LEAVE: 'leave',
  CERTIFICATE: 'certificate',
  DORM: 'dorm',
  ACTIVITY: 'activity',
  OTHER: 'other'
})

export const APPLICATION_TYPE_LABELS = Object.freeze({
  leave: '请假（离校）',
  certificate: '证明开具',
  dorm: '宿舍调整',
  activity: '活动报名与场地',
  other: '其他'
})

/** @type {string[]} 合法类型值（校验与兜底共用，避免两处各写一份） */
const APPLICATION_TYPE_VALUES = Object.values(APPLICATION_TYPES)

/** 申请状态 */
export const APPLICATION_STATUS = Object.freeze({
  SUBMITTED: 'submitted',
  CADRE_APPROVED: 'cadre_approved',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn'
})

export const APPLICATION_STATUS_LABELS = Object.freeze({
  submitted: '待班干部初审',
  cadre_approved: '待辅导员终审',
  approved: '已通过',
  rejected: '已驳回',
  withdrawn: '已撤回'
})

/** 状态机动作 */
export const APPLICATION_ACTIONS = Object.freeze({
  CADRE_APPROVE: 'cadreApprove',
  CADRE_REJECT: 'cadreReject',
  COUNSELOR_APPROVE: 'counselorApprove',
  COUNSELOR_REJECT: 'counselorReject',
  WITHDRAW: 'withdraw'
})

export const APPLICATION_ACTION_LABELS = Object.freeze({
  cadreApprove: '初审通过',
  cadreReject: '初审驳回',
  counselorApprove: '终审通过',
  counselorReject: '终审驳回',
  withdraw: '撤回申请'
})

/**
 * 每个动作允许的起点、终点与角色。
 *
 * 两处刻意放宽，都是为了避免「本机只有一端」时把流程卡死：
 *   · 辅导员可以直接代初审（辅导员端没有班干部会话）；
 *   · 撤回对学生只开放本人的申请，由页面与写闸门双重限定。
 */
const TRANSITIONS = Object.freeze({
  cadreApprove: {
    from: [APPLICATION_STATUS.SUBMITTED],
    to: APPLICATION_STATUS.CADRE_APPROVED,
    roles: ['cadre', 'counselor']
  },
  cadreReject: {
    from: [APPLICATION_STATUS.SUBMITTED],
    to: APPLICATION_STATUS.REJECTED,
    roles: ['cadre', 'counselor'],
    reasonRequired: true
  },
  counselorApprove: {
    from: [APPLICATION_STATUS.CADRE_APPROVED],
    to: APPLICATION_STATUS.APPROVED,
    roles: ['counselor']
  },
  counselorReject: {
    from: [APPLICATION_STATUS.CADRE_APPROVED],
    to: APPLICATION_STATUS.REJECTED,
    roles: ['counselor'],
    reasonRequired: true
  },
  withdraw: {
    from: [APPLICATION_STATUS.SUBMITTED, APPLICATION_STATUS.CADRE_APPROVED],
    to: APPLICATION_STATUS.WITHDRAWN,
    roles: ['student', 'cadre', 'counselor']
  }
})

/**
 * 这个动作在当前状态、当前身份下能不能做。
 * @param {string} status
 * @param {string} action
 * @param {string} role
 * @returns {boolean}
 */
export function canTransition(status, action, role) {
  const rule = TRANSITIONS[action]
  if (!rule) return false
  if (!rule.from.includes(String(status || ''))) return false
  return rule.roles.includes(String(role || ''))
}

/** @param {string} type */
export function applicationTypeLabel(type) {
  return APPLICATION_TYPE_LABELS[type] || APPLICATION_TYPE_LABELS.other
}

/** @param {string} status */
export function applicationStatusLabel(status) {
  return APPLICATION_STATUS_LABELS[status] || String(status || '')
}

/**
 * 状态机上的一个节点叫什么。
 *
 * 辅导员代初审与班干部初审是同一个动作，但日志与时间线里要让人分得清，
 * 所以这里按动作 + 角色给两种说法。
 * @param {{action?:string, role?:string}} step
 * @returns {string}
 */
export function stepLabelOf(step) {
  const action = String(step && step.action || '')
  const role = String(step && step.role || '')
  if (action === APPLICATION_ACTIONS.CADRE_APPROVE && role === 'counselor') return '代初审通过'
  if (action === APPLICATION_ACTIONS.CADRE_REJECT && role === 'counselor') return '代初审驳回'
  return APPLICATION_ACTION_LABELS[action] || action
}

/**
 * 执行一次状态转换，返回要写回的补丁与要记的时间线节点。
 *
 * 不修改传入的记录；调用方拿到 `patch` / `step` 后走 mutation（可整批写入）。
 * 驳回缺原因时明确失败，页面据此提示，而不是写一个原因空着的驳回。
 *
 * @param {any} record
 * @param {string} action
 * @param {{role?:string, actor?:string, reason?:string, at?:string}} [options]
 * @returns {{ok:boolean, reason?:string, patch?:Record<string, any>, step?:Record<string, any>, message?:string}}
 */
export function applyApplicationTransition(record, action, options = {}) {
  const current = String(record?.status || APPLICATION_STATUS.SUBMITTED)
  const role = String(options.role || '')
  const rule = TRANSITIONS[action]
  if (!rule) return { ok: false, reason: '未知操作' }
  if (!rule.from.includes(current)) {
    return {
      ok: false,
      reason: `「${applicationStatusLabel(current)}」不能${APPLICATION_ACTION_LABELS[action] || action}`
    }
  }
  if (!rule.roles.includes(role)) {
    if (role === 'cadre' && action === APPLICATION_ACTIONS.COUNSELOR_APPROVE) {
      return { ok: false, reason: '终审需要辅导员处理（经交接批次上交后由辅导员终审）' }
    }
    if (role === 'cadre' && action === APPLICATION_ACTIONS.COUNSELOR_REJECT) {
      return { ok: false, reason: '终审需要辅导员处理（经交接批次上交后由辅导员终审）' }
    }
    return { ok: false, reason: '当前身份没有这个操作权限' }
  }
  const reason = String(options.reason || '').trim()
  if (rule.reasonRequired && !reason) {
    return { ok: false, reason: '驳回必须填写原因' }
  }
  const at = String(options.at || new Date().toISOString())
  const actor = String(options.actor || '')
  /** @type {Record<string, any>} */
  const patch = { status: rule.to, updatedAt: at }

  if (action === APPLICATION_ACTIONS.CADRE_APPROVE) {
    patch.cadreReviewedAt = at
    patch.cadreReviewedBy = actor
  }
  if (action === APPLICATION_ACTIONS.CADRE_REJECT) {
    patch.rejectedAt = at
    patch.rejectedBy = actor
    patch.rejectReason = reason
    patch.rejectedStage = 'cadre'
  }
  if (action === APPLICATION_ACTIONS.COUNSELOR_APPROVE) {
    patch.approvedAt = at
    patch.approvedBy = actor
    patch.completedAt = at
    patch.rejectReason = ''
    patch.rejectedStage = ''
  }
  if (action === APPLICATION_ACTIONS.COUNSELOR_REJECT) {
    patch.rejectedAt = at
    patch.rejectedBy = actor
    patch.rejectReason = reason
    patch.rejectedStage = 'counselor'
  }
  if (action === APPLICATION_ACTIONS.WITHDRAW) {
    patch.withdrawnAt = at
    patch.withdrawnBy = actor
    // studentNo 跟着补丁走：班干部端写闸门按它校验「只能撤回本人的申请」。
    patch.studentNo = String(record?.studentNo || '')
  }

  const step = buildStepRecord(record, action, { role, actor, reason, at })
  return {
    ok: true,
    patch,
    step,
    message: `已${stepLabelOf({ action, role })}：${applicationStatusLabel(current)} → ${applicationStatusLabel(rule.to)}`
  }
}

/**
 * 一次转换对应的时间线节点（写进 `applicationSteps` 集合）。
 *
 * `studentNo` 冗余在节点上，是为了让写闸门能判断「这条节点是不是本人撤回」。
 * @param {any} record
 * @param {string} action
 * @param {{role?:string, actor?:string, reason?:string, at?:string, id?:string}} [options]
 * @returns {Record<string, any>}
 */
export function buildStepRecord(record, action, options = {}) {
  const rule = TRANSITIONS[action]
  const at = String(options.at || new Date().toISOString())
  return {
    id: String(options.id || ''),
    applicationId: String(record?.id || ''),
    studentNo: String(record?.studentNo || ''),
    action: String(action || ''),
    from: String(record?.status || ''),
    to: String(rule ? rule.to : ''),
    role: String(options.role || ''),
    actor: String(options.actor || ''),
    reason: String(options.reason || '').trim(),
    label: stepLabelOf({ action, role: options.role }),
    at
  }
}

/**
 * 按申请 id 取时间线节点（按时间升序）。
 * @param {any[]} steps
 * @param {string} applicationId
 * @returns {Array<Record<string, any>>}
 */
export function applicationStepsOf(steps, applicationId) {
  return (Array.isArray(steps) ? steps : [])
    .filter(step => step && String(step.applicationId || '') === String(applicationId || ''))
    .slice()
    .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
}

/**
 * 完整时间线：提交节点由记录自身合成，其余来自 `applicationSteps`。
 * @param {any} application
 * @param {any[]} steps
 * @returns {Array<{at:string, label:string, actor:string, reason:string, action:string, role:string}>}
 */
export function applicationTimeline(application, steps) {
  if (!application) return []
  /** @type {Array<{at:string, label:string, actor:string, reason:string, action:string, role:string}>} */
  const nodes = []
  if (application.submittedAt) {
    nodes.push({
      at: String(application.submittedAt),
      action: 'submit',
      role: 'student',
      label: '提交申请',
      actor: String(application.submittedBy || application.studentName || ''),
      reason: ''
    })
  }
  for (const step of applicationStepsOf(steps, application.id)) {
    nodes.push({
      at: String(step.at || ''),
      action: String(step.action || ''),
      role: String(step.role || ''),
      label: String(step.label || stepLabelOf(step)),
      actor: String(step.actor || ''),
      reason: String(step.reason || '')
    })
  }
  return nodes.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
}

/**
 * 当前身份能创建/审核到什么程度（页面按钮的唯一口径）。
 * @param {string} role
 */
export function applicationPermissions(role) {
  const r = String(role || '')
  return {
    canCreate: ['counselor', 'cadre', 'student'].includes(r),
    canReviewCadre: r === 'cadre' || r === 'counselor',
    canReviewFinal: r === 'counselor',
    canWithdraw: ['counselor', 'cadre', 'student'].includes(r)
  }
}

/**
 * 学生只能看到本人的申请；班干部与辅导员看本班全部。
 * @param {any} record
 * @param {string} role
 * @param {string} studentNo
 * @returns {boolean}
 */
export function isApplicationVisibleTo(record, role, studentNo) {
  if (!record) return false
  if (role === 'student' || role === 'anonymous') {
    return !!studentNo && String(record.studentNo || '') === String(studentNo)
  }
  return true
}

/**
 * 终审前可以撤回（提交 / 待辅导员终审）；已通过、已驳回、已撤回都不行。
 * @param {any} record
 * @returns {boolean}
 */
export function canWithdrawApplication(record) {
  const status = String(record?.status || '')
  return status === APPLICATION_STATUS.SUBMITTED || status === APPLICATION_STATUS.CADRE_APPROVED
}

/**
 * 提交前的校验。返回的 errors 直接逐条展示，不做"静默失败"。
 * @param {{type?:any, reason?:any, dueDate?:any, dueTime?:any, proxyName?:any}} form
 * @returns {{ok:boolean, errors:string[]}}
 */
export function validateApplicationForm(form = {}) {
  const errors = []
  const type = String(form.type || '')
  if (!APPLICATION_TYPE_VALUES.includes(type)) errors.push('请选择申请类型')
  if (!String(form.reason || '').trim()) errors.push('请填写申请原因')
  const dueDate = String(form.dueDate || '').trim()
  const dueTime = String(form.dueTime || '').trim()
  if (!dueDate && dueTime) {
    errors.push('填写了顺延时间，请同时选择顺延截止日期')
  }
  if (dueDate) {
    const due = normalizeDueAt(dueDate, dueTime || '23:59')
    if (!due) {
      errors.push('顺延截止时间格式为 HH:mm，例如 18:00')
    } else if (due < beijingWallString(new Date())) {
      errors.push('顺延截止时间已经过去，请选择之后的时间')
    }
  }
  if (String(form.proxyName || '').trim().length > 20) {
    errors.push('代理人姓名请控制在 20 个字以内')
  }
  return { ok: errors.length === 0, errors }
}

/**
 * 新建申请的字段形状。
 * @param {{id:string, form:any, student:any, actor?:string, now?:any}} input
 */
export function buildApplicationRecord({ id, form, student, actor = '', now = new Date() }) {
  const at = new Date(now).toISOString()
  const type = APPLICATION_TYPE_VALUES.includes(String(form?.type || ''))
    ? String(form.type)
    : APPLICATION_TYPES.OTHER
  return {
    id: String(id || ''),
    type,
    reason: String(form?.reason || '').trim(),
    attachmentName: String(form?.attachmentName || '').trim(),
    proxyName: String(form?.proxyName || '').trim(),
    dueAt: normalizeDueAt(form?.dueDate, form?.dueTime || '23:59'),
    studentNo: String(student?.studentNo || ''),
    studentName: String(student?.name || ''),
    className: String(student?.class || ''),
    status: APPLICATION_STATUS.SUBMITTED,
    submittedAt: at,
    submittedBy: String(actor || ''),
    createdAt: at,
    updatedAt: at
  }
}

/**
 * 顺延截止时间是否已过（只对还在流程里的申请有意义）。
 * @param {any} record
 * @param {any} [now]
 * @returns {boolean}
 */
export function isApplicationOverdue(record, now = new Date()) {
  const due = String(record?.dueAt || '').trim()
  if (!due) return false
  const status = String(record?.status || '')
  if (status !== APPLICATION_STATUS.SUBMITTED && status !== APPLICATION_STATUS.CADRE_APPROVED) return false
  return beijingWallString(now) >= due
}

/**
 * 到期提示文案（**只提示，不自动通过**）。
 * @param {any} record
 * @param {any} [now]
 * @returns {string}
 */
export function overdueHint(record, now = new Date()) {
  if (!isApplicationOverdue(record, now)) return ''
  const due = String(record?.dueAt || '').replace('T', ' ')
  return `已超过顺延截止时间 ${due}（北京时间），仍需人工处理，系统不会自动通过`
}

/** @param {string} status */
export function applicationStatusVariant(status) {
  if (status === APPLICATION_STATUS.APPROVED) return 'success'
  if (status === APPLICATION_STATUS.REJECTED) return 'danger'
  if (status === APPLICATION_STATUS.SUBMITTED) return 'warning'
  if (status === APPLICATION_STATUS.CADRE_APPROVED) return 'info'
  return 'default'
}

/**
 * 一条申请「叫什么」：学生 + 类型；缺学生退回 id。
 * @param {any} record
 * @returns {string}
 */
export function applicationTitleOf(record) {
  const who = String(record?.studentName || '').trim()
  const type = applicationTypeLabel(record?.type)
  if (who) return `${who} · ${type}`
  return `${String(record?.id || '未命名申请')} · ${type}`
}

/**
 * 提交时间的展示（北京时间，不显示秒）。
 * @param {any} value
 * @returns {string}
 */
export function applicationTimeText(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return ''
  const wall = beijingWallString(date)
  return wall ? `${wall.replace('T', ' ')}（北京时间）` : ''
}
