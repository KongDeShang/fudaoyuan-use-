/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 北京时间（Asia/Shanghai，UTC+8，无夏令时）格式化的唯一来源（B1-4 · 2026-12-17）。
 *
 * 口径：界面与导出物上的时间一律按北京时间显示，24 小时制，不依赖本机时区。
 * 做法是用「毫秒 + 8 小时」后取 UTC 分量，而不是 `toLocaleString` —— 后者受
 * 运行环境时区与 ICU 数据影响，同一份日志在不同机器上会显示成不同时间。
 */

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000

/**
 * 把任意时间输入收成毫秒；读不出来返回 null。
 * @param {any} value
 * @returns {number|null}
 */
function toMs(value) {
  if (value == null || value === '') return null
  if (value instanceof Date) {
    const t = value.getTime()
    return Number.isFinite(t) ? t : null
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const t = new Date(value).getTime()
  return Number.isFinite(t) ? t : null
}

/**
 * 时间输入 → 北京时间的年月日时分秒分量。
 * @param {any} value
 * @returns {{year:number, month:number, day:number, hour:number, minute:number, second:number}|null}
 */
export function beijingParts(value) {
  const ms = toMs(value)
  if (ms == null) return null
  const d = new Date(ms + BEIJING_OFFSET_MS)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds()
  }
}

/** @param {number} n */
function pad(n) {
  return String(n).padStart(2, '0')
}

/**
 * 北京时间 YYYY-MM-DD。
 * @param {any} [value=new Date()]
 * @returns {string}
 */
export function formatBeijingDate(value = new Date()) {
  const p = beijingParts(value)
  if (!p) return ''
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/**
 * 北京时间 HH:mm（seconds=true 时 HH:mm:ss）。
 * @param {any} [value=new Date()]
 * @param {{seconds?:boolean}} [options]
 * @returns {string}
 */
export function formatBeijingTime(value = new Date(), options = {}) {
  const p = beijingParts(value)
  if (!p) return ''
  const base = `${pad(p.hour)}:${pad(p.minute)}`
  return options.seconds ? `${base}:${pad(p.second)}` : base
}

/**
 * 北京时间 YYYY-MM-DD HH:mm（seconds=true 时带秒）。
 * @param {any} [value=new Date()]
 * @param {{seconds?:boolean}} [options]
 * @returns {string}
 */
export function formatBeijingDateTime(value = new Date(), options = {}) {
  const p = beijingParts(value)
  if (!p) return ''
  const date = `${p.year}-${pad(p.month)}-${pad(p.day)}`
  const time = `${pad(p.hour)}:${pad(p.minute)}${options.seconds ? `:${pad(p.second)}` : ''}`
  return `${date} ${time}`
}

/**
 * 列表里用的短格式：MM-DD HH:mm（北京时间）。
 * @param {any} value
 * @returns {string}
 */
export function formatBeijingShort(value) {
  const p = beijingParts(value)
  if (!p) return ''
  return `${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`
}

/**
 * 当前北京时间日期（YYYY-MM-DD）。
 * @param {Date} [now=new Date()]
 * @returns {string}
 */
export function beijingToday(now = new Date()) {
  return formatBeijingDate(now)
}

/**
 * 当前北京时间时分（HH:mm）。
 * @param {Date} [now=new Date()]
 * @returns {string}
 */
export function beijingNow(now = new Date()) {
  return formatBeijingTime(now)
}

/**
 * 带「北京时间」标注的完整时间戳，用于导出物/详情页。
 * @param {any} [value=new Date()]
 * @returns {string}
 */
export function formatBeijingStamp(value = new Date()) {
  const text = formatBeijingDateTime(value, { seconds: true })
  return text ? `${text}（北京时间）` : ''
}
