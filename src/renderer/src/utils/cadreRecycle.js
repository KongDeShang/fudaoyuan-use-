/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 班干部回收清单（B3-1）：把停用 / 删除 / 任期到期的账号列成可交给班级的 CSV。
 *
 * 只包含账号身份与状态事实（学号、姓名、班级、职务、状态、停用/删除时间），
 * 不含任何密码哈希或凭据字段 —— 清单是给辅导员和班级核对用的，不是凭据载体。
 */

const text = (/** @type {any} */ v) => String(v == null ? '' : v).trim()

/** CSV 单元格转义：逗号、引号、换行都包起来，引号翻倍。 */
function cell(/** @type {any} */ value) {
  const raw = text(value)
  if (!/[",\r\n]/.test(raw)) return raw
  return `"${raw.replace(/"/g, '""')}"`
}

/**
 * 状态中文口径与账号表一致（不引入组件依赖，纯函数可单测）。
 * @param {any} row
 */
export function recycleStatusLabel(row) {
  if (row?.status === 'removed') return '已删除'
  if (row?.status === 'revoked') return '已停用'
  return text(row?.status) || '在任'
}

/**
 * 生成回收清单 CSV 文本（UTF-8 BOM 头，Excel 直接打开不乱码）。
 * @param {any[]} rows
 * @param {{className?:string, exportedAt?:string}} [meta]
 */
export function buildRecycleCsv(rows, meta = {}) {
  const list = Array.isArray(rows) ? rows.filter(Boolean) : []
  const head = ['学号', '姓名', '班级', '职务', '状态', '停用/删除时间', '说明']
  const lines = [head.map(cell).join(',')]
  for (const row of list) {
    lines.push([
      row.studentNo,
      row.name,
      row.className || meta.className || '',
      row.position,
      recycleStatusLabel(row),
      row.removedAt || row.revokedAt || '',
      row.termEnd ? `任期截止 ${row.termEnd}` : ''
    ].map(cell).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

/** 文件名：班级 + 日期。 */
/** @param {string} className @param {string} [dateStr] */
export function recycleListFileName(className, dateStr) {
  const safeClass = text(className).replace(/[\\/:*?"<>|\s]+/g, '_') || '全部班级'
  const day = text(dateStr) || new Date().toISOString().slice(0, 10)
  return `班干部回收清单-${safeClass}-${day}.csv`
}
