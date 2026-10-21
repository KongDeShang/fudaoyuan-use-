/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 用户亲手确认过的列名叫法（批次 A · 记忆同义词）。
 *
 * 内置同义词（dataSheets.js）覆盖的是"常见叫法"；教务系统偶尔冒出个新叫法
 * （比如「学籍号」），第一次得靠用户手动对到「学号」。这里把这句"以后都这么认"
 * 记下来：存进 `settings.importAliases`（随用户偏好一起备份），下次同一张表
 * 自动命中，不再让用户回 Excel 改表头。
 *
 * 优先级刻意做成**用户精确命中优先、内置同义词兜底**：用户亲手确认过的东西
 * 不能被内置的"最长被包含同义词"抢走（那正是当年「家长电话被当成手机号」的坑）。
 */
import { sheetAliases } from './dataSheets'
import { matchIn } from './importer'
import { normalizeHeader, suggestFields } from './importMapping'

const norm = (/** @type {any} */ v) => String(v == null ? '' : v).trim().toLowerCase()

/**
 * 某张表用户已记住的别名：`{ [field]: string[] }`。结构不对 / 没有就返回空对象。
 * @param {unknown} settings
 * @param {string} collection
 */
export function userAliasesOf(settings, collection) {
  const all = settings && typeof settings === 'object'
    ? /** @type {Record<string, any>} */ (settings).importAliases
    : null
  const byField = all && typeof all === 'object' ? all[collection] : null
  if (!byField || typeof byField !== 'object') return {}
  const out = {}
  for (const [field, list] of Object.entries(byField)) {
    if (Array.isArray(list) && list.length) (/** @type {Record<string, any>} */ (out))[field] = list.map(String)
  }
  return out
}

/**
 * 记住一条叫法。返回**新 settings**（不可变），调用方负责写回 store 并标脏。
 * 已存在（忽略大小写）就不重复记。
 * @param {Record<string, any>} settings
 * @param {string} collection
 * @param {string} field
 * @param {string} header
 */
export function rememberAlias(settings, collection, field, header) {
  const fieldKey = String(field || '').trim()
  const headerVal = String(header || '').trim()
  if (!fieldKey || !headerVal) return settings
  const all = { ...((settings && settings.importAliases) || {}) }
  const byField = { ...(all[collection] || {}) }
  const list = [...(byField[fieldKey] || [])]
  if (!list.some(x => norm(x) === norm(headerVal))) list.push(headerVal)
  byField[fieldKey] = list
  return { ...(settings || {}), importAliases: { ...all, [collection]: byField } }
}

/**
 * 清掉某张表全部已记住的叫法。
 * @param {Record<string, any>} settings
 * @param {string} collection
 */
export function clearAliases(settings, collection) {
  if (!settings || !settings.importAliases) return settings
  const all = { ...settings.importAliases }
  delete all[collection]
  return { ...settings, importAliases: all }
}

/**
 * 匹配一个表头：用户别名精确命中优先，否则回落内置 matchIn。
 * @param {any} sheet DATA_SHEETS 里的一张声明
 * @param {Record<string, any>} settings
 * @param {string} header
 * @returns {string|null}
 */
export function matchImportHeader(sheet, settings, header) {
  const h = norm(header)
  if (h) {
    const user = userAliasesOf(settings, sheet && sheet.collection)
    for (const [field, list] of Object.entries(user)) {
      for (const raw of list) {
        if (norm(raw) === h) return field
      }
    }
  }
  return matchIn(sheetAliases(sheet), header)
}

/**
 * 匹配一列并说明**是怎么认出来的**。
 *
 * 导入对话框要在用户确认前把“原表头 → 目标字段”的依据摆清楚：
 *   exact      —— 精确命中内置列名/同义词
 *   remembered —— 命中用户上次亲手确认过的叫法
 *   contains   —— 按内置同义词做了包含匹配
 *   suggested  —— 没认出来，但有一个足够可信的候选（仍需用户确认）
 *   unmatched  —— 完全不认识
 *
 * 猜测永远不自动落到 `field` 上；它只放在 `suggestion` 里，由用户点选。
 *
 * @param {any} sheet
 * @param {Record<string, any>} settings
 * @param {string} header
 * @param {{exclude?: string[]}} [options]
 * @returns {{field:string, method:'exact'|'remembered'|'contains'|'suggested'|'unmatched', suggestion:null|{field:string,label:string,score:number}}}
 */
export function matchImportHeaderDetailed(sheet, settings, header, { exclude = [] } = {}) {
  const h = norm(header)
  if (!h) return { field: '', method: 'unmatched', suggestion: null }

  const user = userAliasesOf(settings, sheet && sheet.collection)
  for (const [field, list] of Object.entries(user)) {
    if (list.some((/** @type {any} */ raw) => norm(raw) === h)) {
      return { field, method: 'remembered', suggestion: null }
    }
  }

  const aliases = sheetAliases(sheet)
  const exact = Object.entries(aliases).find(([, list]) =>
    (list || []).some((/** @type {any} */ raw) => normalizeHeader(raw) === normalizeHeader(header))
  )
  if (exact) return { field: exact[0], method: 'exact', suggestion: null }

  const contained = matchIn(aliases, header)
  if (contained) return { field: contained, method: 'contains', suggestion: null }

  const suggestion = suggestFields(header, {
    synonyms: aliases,
    exclude,
    limit: 1
  })[0] || null
  return {
    field: '',
    method: suggestion ? 'suggested' : 'unmatched',
    suggestion
  }
}
