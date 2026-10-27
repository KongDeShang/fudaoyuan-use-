/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * AI 写入草稿（模块 6）
 *
 * 表单默认值 / 草稿：AI 写提案在**被取消**或**校验不过**时，把已提取的内容
 * 暂存为草稿，用户说「我的草稿 / 继续草稿」就能接着填，不用把原话重打一遍。
 *
 * 设计约束：
 *   · 草稿只存**已提取到的参数**（plan.params），不存整段原话 —— 续填时
 *     缺什么由 writeTools 的 required 列表现判，说「继续 XX 草稿」就重提。
 *   · 上限 50 条（与 logs 的 500 条同理，防止无限堆积）；最新在前。
 *   · 存进 store.drafts（appStore 已登记的三层持久化集合），纯函数可测。
 */

import { uid } from '../utils/dates'

export const MAX_DRAFTS = 50

/**
 * 存一条草稿。
 * @param {Object} store appStore（须有 drafts 数组与 markDirty）
 * @param {Object} plan  { tool, params } —— 被取消/未通过的写提案
 * @param {string} [reason] 存草稿的原因（用户取消 / 还差字段）
 * @returns {Object|null} 草稿记录；store 不支持时返回 null
 */
/** @param {any} store @param {any} plan */
export function saveWriteDraft (store, plan, reason = '') {
  if (!plan || !plan.tool) return null
  const list = store.drafts
  if (!Array.isArray(list)) return null
  const draft = {
    id: uid('draft'),
    createdAt: new Date().toISOString(),
    tool: plan.tool,
    params: { ...(plan.params || {}) },
    reason: reason || ''
  }
  list.unshift(draft)
  if (list.length > MAX_DRAFTS) list.length = MAX_DRAFTS
  if (typeof store.markDirty === 'function') store.markDirty('drafts')
  return draft
}

/** 全部草稿（最新在前） */
export function listWriteDrafts (/** @type {any} */ store) {
  return Array.isArray(store.drafts) ? store.drafts.slice() : []
}

/** 删除一条草稿 */
export function deleteWriteDraft (/** @type {any} */ store, /** @type {any} */ id) {
  const list = Array.isArray(store.drafts) ? store.drafts : null
  if (!list) return { ok: false, reason: 'store 没有 drafts 集合' }
  const idx = list.findIndex((/** @type {any} */ d) => d.id === id)
  if (idx < 0) return { ok: false, reason: '这条草稿不存在' }
  list.splice(idx, 1)
  if (typeof store.markDirty === 'function') store.markDirty('drafts')
  return { ok: true }
}

/** 清空草稿（一键清除示例数据时用，demo 清理清单已含 'drafts'） */
export function clearWriteDrafts (/** @type {any} */ store) {
  const list = Array.isArray(store.drafts) ? store.drafts : null
  if (!list) return 0
  const n = list.length
  list.splice(0, list.length)
  if (typeof store.markDirty === 'function') store.markDirty('drafts')
  return n
}
