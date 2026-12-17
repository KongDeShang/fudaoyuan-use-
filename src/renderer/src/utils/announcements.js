/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班级公告 / 班务公开的状态机（B2-1 · 2026-12-17）。
 *
 * 口径来自 `docs/plans/active/2026-12-17-pc-app-gap-implementation-plan.md`：
 *   草稿 → 预览 → 待辅导员审核 → 已发布 / 已驳回（驳回必填原因）→ 已撤回
 *
 * 这里只做**纯函数**：谁能从哪个状态走到哪个状态、哪些字段跟着变。
 * 页面负责弹窗与提示，写入仍走 `stores/mutation.js` —— 状态机不直接改数组。
 */

/** 公告状态 */
export const ANNOUNCEMENT_STATUS = Object.freeze({
  DRAFT: 'draft',
  PREVIEW: 'preview',
  PENDING: 'pending',
  PUBLISHED: 'published',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn'
})

/** 状态中文名（列表、日志、状态徽标共用一份） */
export const ANNOUNCEMENT_STATUS_LABELS = Object.freeze({
  draft: '草稿',
  preview: '预览中',
  pending: '待辅导员审核',
  published: '已发布',
  rejected: '已驳回',
  withdrawn: '已撤回'
})

/** 公开范围 */
export const ANNOUNCEMENT_SCOPES = Object.freeze({
  CLASS: 'class',
  CADRE: 'cadre'
})

/** 公开范围中文名 */
export const ANNOUNCEMENT_SCOPE_LABELS = Object.freeze({
  class: '全班公开',
  cadre: '仅班委可见'
})

/** 状态机动作 */
export const ANNOUNCEMENT_ACTIONS = Object.freeze({
  PREVIEW: 'preview',
  SUBMIT: 'submit',
  PUBLISH: 'publish',
  REJECT: 'reject',
  WITHDRAW: 'withdraw',
  REOPEN: 'reopen'
})

/**
 * 每个动作允许的起点、终点与角色。
 *
 * 角色口径（B0-D2）：班干部提交后只是「待辅导员审核」，真正发布/驳回只在辅导员端。
 * 跨端结论经交接批次传递，本机不假装实时审批。
 */
const TRANSITIONS = Object.freeze({
  preview: { from: ['draft', 'rejected', 'withdrawn'], to: 'preview', roles: ['counselor', 'cadre'] },
  submit: { from: ['draft', 'preview', 'rejected', 'withdrawn'], to: 'pending', roles: ['counselor', 'cadre'] },
  // 辅导员可以直接发布草稿/预览稿，不必先走审核
  publish: { from: ['draft', 'preview', 'pending'], to: 'published', roles: ['counselor'] },
  reject: { from: ['pending'], to: 'rejected', roles: ['counselor'], reasonRequired: true },
  withdraw: { from: ['published'], to: 'withdrawn', roles: ['counselor', 'cadre'] },
  reopen: { from: ['rejected', 'withdrawn'], to: 'draft', roles: ['counselor', 'cadre'] }
})

/** 动作中文名（按钮与日志文案共用） */
export const ANNOUNCEMENT_ACTION_LABELS = Object.freeze({
  preview: '提交预览',
  submit: '提交审核',
  publish: '发布',
  reject: '驳回',
  withdraw: '撤回',
  reopen: '恢复为草稿'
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

/**
 * 执行一次状态转换，返回要写回的补丁。
 *
 * 不修改传入的记录；调用方拿到 `patch` 后走 mutation。驳回缺原因时明确失败，
 * 页面据此提示，而不是写一个「原因：」空着的驳回。
 *
 * @param {any} record
 * @param {string} action
 * @param {{role?:string, actor?:string, reason?:string, at?:string}} [options]
 * @returns {{ok:boolean, reason?:string, patch?:Record<string, any>, message?:string}}
 */
export function applyAnnouncementTransition(record, action, options = {}) {
  const current = String(record?.status || ANNOUNCEMENT_STATUS.DRAFT)
  const role = String(options.role || '')
  const rule = TRANSITIONS[action]
  if (!rule) return { ok: false, reason: '未知操作' }
  if (!rule.from.includes(current)) {
    return {
      ok: false,
      reason: `「${ANNOUNCEMENT_STATUS_LABELS[current] || current}」不能${ANNOUNCEMENT_ACTION_LABELS[action] || action}`
    }
  }
  if (!rule.roles.includes(role)) {
    return { ok: false, reason: role === 'cadre' ? '这一步需要辅导员处理（经交接批次上交后由辅导员审核）' : '当前身份没有这个操作权限' }
  }
  const reason = String(options.reason || '').trim()
  if (rule.reasonRequired && !reason) {
    return { ok: false, reason: '驳回必须填写原因' }
  }
  const at = String(options.at || new Date().toISOString())
  const actor = String(options.actor || '')
  /** @type {Record<string, any>} */
  const patch = { status: rule.to, updatedAt: at }
  if (action === ANNOUNCEMENT_ACTIONS.SUBMIT) {
    patch.submittedAt = at
    patch.submittedBy = actor
  }
  if (action === ANNOUNCEMENT_ACTIONS.PUBLISH) {
    patch.publishedAt = at
    patch.publishedBy = actor
    patch.rejectReason = ''
  }
  if (action === ANNOUNCEMENT_ACTIONS.REJECT) {
    patch.rejectedAt = at
    patch.rejectedBy = actor
    patch.rejectReason = reason
  }
  if (action === ANNOUNCEMENT_ACTIONS.WITHDRAW) {
    patch.withdrawnAt = at
    patch.withdrawnBy = actor
  }
  if (action === ANNOUNCEMENT_ACTIONS.REOPEN) {
    patch.reopenAt = at
  }
  return {
    ok: true,
    patch,
    message: `已${ANNOUNCEMENT_ACTION_LABELS[action]}：${ANNOUNCEMENT_STATUS_LABELS[current]} → ${ANNOUNCEMENT_STATUS_LABELS[rule.to]}`
  }
}

/**
 * 当前身份能看到哪些公告。
 *
 * 学生 / 未登录：只有「已发布 + 全班公开」；
 * 班干部与辅导员：本班全部（草稿、待审核也要能看到自己的工作）。
 * 跨班隔离由调用方按当前工作区过滤，这里只管状态与范围。
 *
 * @param {any} record
 * @param {string} role
 * @returns {boolean}
 */
export function isAnnouncementVisibleTo(record, role) {
  if (!record) return false
  if (role === 'student' || role === 'anonymous') {
    return record.status === ANNOUNCEMENT_STATUS.PUBLISHED &&
      (record.scope || ANNOUNCEMENT_SCOPES.CLASS) === ANNOUNCEMENT_SCOPES.CLASS
  }
  return true
}

/**
 * 草稿/预览/驳回/撤回还能改；待审核与已发布锁定（要改先撤回）。
 * @param {any} record
 * @returns {boolean}
 */
export function canEditAnnouncement(record) {
  const status = String(record?.status || ANNOUNCEMENT_STATUS.DRAFT)
  /** @type {string[]} */
  const editable = [
    ANNOUNCEMENT_STATUS.DRAFT,
    ANNOUNCEMENT_STATUS.PREVIEW,
    ANNOUNCEMENT_STATUS.REJECTED,
    ANNOUNCEMENT_STATUS.WITHDRAWN
  ]
  return editable.includes(status)
}

/**
 * 状态 → StatusBadge 的 variant（视觉口径只有这一份）。
 * @param {string} status
 * @returns {string}
 */
export function announcementStatusVariant(status) {
  if (status === ANNOUNCEMENT_STATUS.PUBLISHED) return 'success'
  if (status === ANNOUNCEMENT_STATUS.REJECTED) return 'danger'
  if (status === ANNOUNCEMENT_STATUS.PENDING) return 'warning'
  if (status === ANNOUNCEMENT_STATUS.PREVIEW) return 'info'
  return 'info'
}

/**
 * 一条公告的「叫什么」：标题优先，没标题退回 id。
 * @param {any} record
 * @returns {string}
 */
export function announcementTitleOf(record) {
  return String(record?.title || record?.id || '未命名公告')
}
