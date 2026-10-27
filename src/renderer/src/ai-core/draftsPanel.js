/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 写入草稿面板（模块 6）
 *
 * 回答「我的草稿 / 还有哪些草稿」：列出被取消或未通过的 AI 写提案，
 * 每条注明是什么操作、缺哪个字段 —— 用户据此说「继续 XX 草稿」续填。
 *
 * 设计约束：
 *   · 只读 store.drafts（appStore 已登记的三层持久化集合），不改写。
 *   · 工具标题从 WRITE_TOOLS 取（一处定义，不重复抄中文）。
 *   · 缺什么字段用工具自己的 required 列表现判，不猜。
 */

import { WRITE_TOOLS } from '../utils/ai/writeTools'

/** @param {any} toolId */
function toolTitle (toolId) {
  const t = (/** @type {any} */ (WRITE_TOOLS))[toolId]
  return t ? t.title : (toolId || '未知操作')
}

/**
 * 组装草稿列表草稿。
 * @param {Object} store
 * @param {Object} opts 可选；支持最近条数
 */
/** @param {any} store @param {any} opts */
export function buildDrafts (store, opts) {
  const drafts = Array.isArray(store.drafts) ? store.drafts.slice() : []
  if (!drafts.length) {
    return { lines: ['还没有写入草稿 —— 确认卡被取消或字段没填全时，内容会自动存到这里'], refs: [], isEmpty: true, narratable: false }
  }
  const limit = (opts && opts.limit) || drafts.length
  const lines = ['写入草稿 · 本机数据算出']
  lines.push(`共 ${drafts.length} 条草稿（最新在前）：`)
  drafts.slice(0, limit).forEach((/** @type {any} */ d, /** @type {any} */ i) => {
    // createdAt 是 ISO（UTC），转成本地时间再展示
    const local = d.createdAt ? new Date(d.createdAt) : null
    const time = local && !isNaN(local.getTime())
      ? `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')} ${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}`
      : ''
    const tool = (/** @type {any} */ (WRITE_TOOLS))[d.tool]
    const missing = tool && Array.isArray(tool.required)
      ? tool.required.filter((/** @type {any} */ k) => !d.params || d.params[k] === undefined || d.params[k] === null || String(d.params[k]).trim() === '')
      : []
    const missText = missing.length ? `（还差 ${missing.map((/** @type {any} */ k) => (tool.fields.find((/** @type {any} */ f) => f.key === k) || {}).label || k).join('、')}）` : '（字段已齐，可直接确认）'
    const summary = tool && tool.summary ? tool.summary(d.params || {}) : ''
    lines.push(`${i + 1}. ${time} ${toolTitle(d.tool)}${summary ? ` ${summary}` : ''} ${missText}`)
  })
  lines.push('说「继续草稿」可逐条接着填；草稿保存在本机。')
  return { lines, refs: [], narratable: true }
}
