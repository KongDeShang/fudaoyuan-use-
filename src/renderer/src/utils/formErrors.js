/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 表单校验失败的错误摘要（UX 计划 · 批次 E）。
 *
 * 把 Element Plus `form.validate()` 拒绝返回的 `{ prop: [{ message }] }`
 * 摊平成可直接展示的 `{ key, label, message }[]`：label 优先取字段声明，
 * 取不到退回 prop 名，保证摘要里永远有可读文字。
 *
 * @param {any} err validate() 拒绝返回的 fields 对象
 * @param {any[]} fields 表单字段声明（带 label）
 * @returns {Array<{key:string, label:string, message:string}>}
 */
export function summarizeFormErrors(err, fields) {
  const list = []
  for (const [key, msgs] of Object.entries(err || {})) {
    const field = (Array.isArray(fields) ? fields : []).find((/** @type {any} */ f) => f && f.key === key)
    const label = (field && field.label) || key
    const arr = Array.isArray(msgs) ? msgs : [{ message: String(msgs) }]
    for (const m of arr) {
      if (m && m.message) list.push({ key, label, message: String(m.message) })
    }
  }
  return list
}
