/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 敏感字段脱敏规则的唯一来源（主进程诊断包 / 渲染层展示共用）。
 *
 * 规则口径：
 *   · 认得出字段类别的，按该类别打码（姓名留首尾、学号留头尾、手机留头 3 尾 4、身份证留前 6 后 4）
 *   · 内容类（谈话、家庭、心理、成绩等）没有"打码后还能用"的中间态，整体替换为 `[已脱敏]`
 *   · 认不出字段类别的值，过一遍兜底扫描（手机号 / 身份证号 / 长数字串）
 *
 * 主进程通过 `require('../shared/sensitiveMask.mjs')` 引用（Electron 45 / Node 24 支持同步 require ESM），
 * 渲染层通过 `@shared/sensitiveMask.mjs` 引用；不要在任一端另写第二套规则。
 */

/** 内容类字段的替代值 —— 这类字段没有"打码后还能用"的中间态 */
export const MASK = '[已脱敏]'

/**
 * 姓名：留首尾，中间打码。张三 → 张*三，欧阳修 → 欧*修，欧阳修文 → 欧**文。
 * 单字姓名整个打成 `*`。
 * @param {any} name
 */
export function maskName(name) {
  const s = String(name == null ? '' : name).trim()
  if (!s) return ''
  if (s.length === 1) return '*'
  return `${s[0]}${'*'.repeat(Math.max(1, s.length - 2))}${s[s.length - 1]}`
}

/**
 * 学号：留头 4 位 + 尾 2 位。2024010001 → 2024****01；六位及以下整个打掉。
 * @param {any} no
 */
export function maskStudentNo(no) {
  const s = String(no == null ? '' : no).trim()
  if (!s) return ''
  if (s.length <= 6) return '*'.repeat(s.length)
  return `${s.slice(0, 4)}${'*'.repeat(s.length - 6)}${s.slice(-2)}`
}

/**
 * 手机号：留头 3 位 + 尾 4 位。13812345678 → 138****5678
 * @param {any} phone
 */
export function maskPhone(phone) {
  const s = String(phone == null ? '' : phone).trim()
  if (!s) return ''
  if (s.length <= 7) return '*'.repeat(s.length)
  return `${s.slice(0, 3)}${'*'.repeat(s.length - 7)}${s.slice(-4)}`
}

/**
 * 身份证号：只留前 6 位（地址码）与后 4 位；十位及以下整个打掉。
 * @param {any} id
 */
export function maskIdCard(id) {
  const s = String(id == null ? '' : id).trim().replace(/\s+/g, '')
  if (!s) return ''
  if (s.length <= 10) return '*'.repeat(s.length)
  return `${s.slice(0, 6)}${'*'.repeat(s.length - 10)}${s.slice(-4)}`
}

// 先长后短：18 位身份证要先于 8 位长数字被匹配，否则会被学号规则切碎
const RE_ID_CARD = /\b\d{17}[\dXx]\b/g
const RE_PHONE = /\b1[3-9]\d{9}\b/g
const RE_LONG_DIGITS = /\b\d{8,}\b/g

/**
 * 兜底：一段自由文本里"看着像手机号 / 身份证号 / 学号"的部分按对应规则打码。
 * @param {any} text
 */
export function maskText(text) {
  return String(text == null ? '' : text)
    .replace(RE_ID_CARD, (m) => maskIdCard(m))
    .replace(RE_PHONE, (m) => maskPhone(m))
    .replace(RE_LONG_DIGITS, (m) => maskStudentNo(m))
}

/**
 * 按字段 key 归类。全部精确匹配，避免 `className` 被 `name` 误伤。
 * @type {Array<[string, RegExp]>}
 */
const KEY_RULES = [
  ['idcard', /^(idcard|idcardno|idnumber|idno|id_no|cardno|passport)$/i],
  ['phone', /^(phone|mobile|tel|telephone|contactphone|parentphone|guardianphone|emergencyphone)$/i],
  ['studentno', /^(studentno|stuno|sno|xh|studentid)$/i],
  ['name', /^(studentname|name|realname|parentname|guardianname|emergencycontact)$/i],
  ['content', /(notes?|remark|content|family|psych|talk|record|address|dorm|bank|score|punish|aid|subsid|situation|reason|desc)$/i]
]

/**
 * 按中文标签归类（日志 diff 与表单字段标签共用）。
 * @type {Array<[string, RegExp]>}
 */
const LABEL_RULES = [
  ['idcard', /身份证|证件号|护照/],
  ['phone', /电话|手机|联系方式|联系电话/],
  ['studentno', /学号|编号/],
  ['name', /姓名|联系人/],
  ['content', /内容|备注|说明|情况|记录|地址|住址|宿舍|成绩|分数|处分|心理|家庭|银行卡|困难|资助|描述|原因/]
]

/**
 * 字段 → 'idcard' | 'phone' | 'studentno' | 'name' | 'content' | ''
 * @param {any} field
 * @param {any} label
 */
export function classifyField(field, label) {
  const key = String(field == null ? '' : field)
  const lbl = String(label == null ? '' : label)
  for (const [kind, re] of KEY_RULES) if (re.test(key)) return kind
  for (const [kind, re] of LABEL_RULES) if (re.test(lbl)) return kind
  return ''
}

/**
 * 一个字段值 → 可以写进导出文件的形式（默认不原样放行，过兜底扫描）。
 * @param {any} value
 * @param {{field?:string, label?:string}} [opts]
 * @returns {any}
 */
export function desensitizeValue(value, { field = '', label = '' } = {}) {
  if (value == null) return value
  if (typeof value === 'object') {
    if (Array.isArray(value)) return value.map((v) => desensitizeValue(v, { field, label }))
    /** @type {Record<string, any>} */
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = desensitizeValue(v, { field: k })
    return out
  }
  const s = String(value)
  switch (classifyField(field, label)) {
    case 'idcard': return maskIdCard(s)
    case 'phone': return maskPhone(s)
    case 'studentno': return maskStudentNo(s)
    case 'name': return maskName(s)
    case 'content': return s ? MASK : s
    default: return typeof value === 'number' || typeof value === 'boolean' ? value : maskText(s)
  }
}

/**
 * 导出时只保留这些日志键（白名单：新字段默认不导出）。
 */
const EXPORTED_LOG_KEYS = ['id', 'timestamp', 'actor', 'module', 'action', 'target', 'count', 'source']

/**
 * 一条操作日志 → 可以写进导出文件的副本（不改原对象）
 * @param {any} entry
 */
export function desensitizeLog(entry) {
  if (!entry || typeof entry !== 'object') return null
  /** @type {Record<string, any>} */
  const out = {}
  for (const k of EXPORTED_LOG_KEYS) {
    if (entry[k] !== undefined) out[k] = entry[k]
  }

  const rawTarget = String(entry.target == null ? '' : entry.target)
  const safeTarget = entry.person ? maskName(rawTarget) : maskText(rawTarget)
  if (out.target !== undefined) out.target = safeTarget
  if (entry.detail !== undefined) {
    let d = String(entry.detail)
    if (entry.person && rawTarget) d = d.split(rawTarget).join(safeTarget)
    out.detail = maskText(d)
  }

  /** @type {Record<string, any>} */
  const labels = {}
  if (Array.isArray(entry.diff)) {
    for (const d of entry.diff) if (d && d.field) labels[d.field] = d.label
    out.diff = entry.diff.map((/** @type {any} */ d) => {
      if (!d || typeof d !== 'object') return { field: '', label: '', old: MASK, new: MASK }
      const opts = { field: d.field, label: d.label }
      return { field: d.field, label: d.label, old: desensitizeValue(d.old, opts), new: desensitizeValue(d.new, opts) }
    })
  }
  for (const side of ['before', 'after']) {
    const src = entry[side]
    if (!src || typeof src !== 'object') continue
    /** @type {Record<string, any>} */
    const dst = {}
    for (const [k, v] of Object.entries(src)) dst[k] = desensitizeValue(v, { field: k, label: labels[k] })
    out[side] = dst
  }
  return out
}

/**
 * 一批日志 → 可以导出的副本（坏条目直接丢掉，不进包也不报错）
 * @param {any} logs
 */
export function desensitizeLogs(logs) {
  if (!Array.isArray(logs)) return []
  return logs.map(desensitizeLog).filter(Boolean)
}
