// @ts-check

import { recordDiagnosticEvent } from './diagnostics/client'

/**
 * 敏感档案的只读审计（B4-2）。
 *
 * 不记录原文内容，只记录「谁在什么时候、看了哪个学生的哪几类敏感档案」，
 * 经主进程统一脱敏后落进诊断日志（随诊断包可审查）。读取不改数据，所以不进
 * mutation 审计，单独立一条「读」痕迹。
 */

const SENSITIVE_LABELS = { psych: '心理摸排', talks: '谈心谈话', discipline: '记过处分' }

/**
 * @param {string} studentName
 * @param {string[]} domains 敏感域（psych / talks / discipline）
 */
export function recordSensitiveRead(studentName, domains = []) {
  const labels = (Array.isArray(domains) ? domains : [])
    .map(d => SENSITIVE_LABELS[/** @type {keyof typeof SENSITIVE_LABELS} */ (d)] || '')
    .filter(Boolean)
  if (!labels.length) return
  const name = String(studentName || '').trim().slice(0, 32)
  recordDiagnosticEvent({
    feature: 'sensitive-read',
    level: 'info',
    operation: 'profile-view',
    message: `查看学生「${name || '未填姓名'}」的${labels.join('、')}`
  })
}
