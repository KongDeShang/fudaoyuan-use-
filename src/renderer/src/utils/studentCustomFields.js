/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check


/**
 * 学生自定义字段（批次 B · 全文本第一版）。
 *
 * 导入的名单里出现一个我们认不出的列（比如「特长」「家庭月收入」）时，用户当场
 * 批准把它收成**自定义字段**：这里只记「这一列叫什么、存在哪个 key 上」。
 * 值本身落在 `student.customFields[key]`（normalizeStudent 早就有"未知键收进
 * customFields"的兜底，这里不另造一套存储）。
 *
 * 为什么是**定义表**而不是就地塞一个 key：
 *   · 中文名与 key 分开 —— key 是机器用的（csv 列映射、customFields 存储），
 *     中文名是给人看的（学生编辑表单、导出表头）；
 *   · 只有进了定义表，学生编辑表单才知道要多渲染一个输入框（Students.vue 的
 *     formFields），导出才知道要多带一列。
 *
 * 本文件只做**纯函数**：读、加、去重。写回 settings 与 markDirty 由调用方做。
 * 数字/日期类型、记录域、AI、画像展示一律挂起 —— 这是"全文本"那一版。
 */
import { uid } from './dates'

/**
 * 取自定义字段定义。settings 结构不对 / 没有就返回空数组。
 * @param {unknown} settings
 * @returns {{key: string, label: string}[]}
 */
export function customFieldsOf(settings) {
  const list = settings && typeof settings === 'object'
    ? /** @type {Record<string, any>} */ (settings).studentCustomFields
    : null
  if (!Array.isArray(list)) return []
  const out = []
  for (const f of list) {
    if (!f || typeof f !== 'object') continue
    const key = String(f.key || '').trim()
    const label = String(f.label || '').trim()
    if (key && label) out.push({ key, label })
  }
  return out
}

/**
 * 新增（或按中文名复用）一个自定义字段。返回**新 settings** 与这条定义。
 * 同名已有就复用，不重复建 —— 否则「特长」导两次会得到两个长得一样的字段。
 *
 * @param {Record<string, any>} settings
 * @param {string} label
 * @returns {{ settings: Record<string, any>, field: {key: string, label: string}|null }}
 */
export function addCustomField(settings, label) {
  const clean = String(label || '').trim()
  if (!clean) return { settings: settings || {}, field: null }

  const existing = customFieldsOf(settings)
  const hit = existing.find(f => f.label === clean)
  if (hit) return { settings: settings || {}, field: hit }

  const field = { key: uid('cf'), label: clean }
  return {
    settings: { ...(settings || {}), studentCustomFields: [...existing, field] },
    field
  }
}
