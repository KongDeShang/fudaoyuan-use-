/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 批量选择的公共小工具。
 *
 * 批量新增选的是学生 id，批量修改选的是记录 id；两条路径的业务语义不同，
 * 但“id 去重、忽略空值、从选项里反查显示名”是同一件事。收在这里后，
 * BatchBar / RecordTable 不再各自写一份很像但不完全一样的选择逻辑。
 */

/** @param {any[]} ids */
export function uniqueBatchIds(ids) {
  const seen = new Set()
  const out = []
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/** @param {Array<Record<string, any>>} options */
export function batchOptionIds(options, idKey = 'id') {
  return uniqueBatchIds((options || []).map(o => o && o[idKey]))
}

/**
 * @param {Array<Record<string, any>>} options
 * @param {any[]} ids
 * @param {{idKey?: string, nameKey?: string}} [o]
 */
export function batchSelectedNames(options, ids, { idKey = 'id', nameKey = 'name' } = {}) {
  const selected = new Set(uniqueBatchIds(ids))
  return (options || [])
    .filter(o => o && selected.has(o[idKey]))
    .map(o => o[nameKey])
    .filter(name => name && String(name).trim())
}
