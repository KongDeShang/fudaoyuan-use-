/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 下载某张表的导入模板 / 待摸排名单。
 *
 * 单独一个小模块，是因为"下载模板"的入口有三处（设置页的总入口、成绩页的按钮、
 * 导入对话框里"还没准备好？先下模板"），而生成 CSV 的那段只有一份
 * （dataSheets.buildTemplate，由声明推出来）。名单那条同理：页头的按钮与
 * 导入对话框里的按钮出的必须是**同一份文件**（两处各算一份，迟早"导出的名单"
 * 和"要导入的名单"不是同一个东西）。
 *
 * 两者的分工：
 *   · **模板**（`downloadSheetTemplate`）—— 这张表有哪些列（表头 + 一行示例）。
 *     空表，谁都能用。
 *   · **名单**（`downloadSheetRoster`）—— 这一期**谁**还没交：学生是现算的
 *     （见 dataSheets 里声明的 `roster.payload`），日期预填成这一期的第一天。
 *     它是一份已经填好抬头、发下去就能填的回收表，不是空模板。
 */
import { buildRoster, buildTemplate } from './dataSheets'
import { downloadFile } from './studentExport'

export function downloadSheetTemplate(sheet, { includeSensitive = false } = {}) {
  if (!sheet) return false
  downloadFile(`${sheet.label}导入模板.csv`, buildTemplate(sheet, includeSensitive), 'text/csv')
  return true
}

/**
 * 下载「待摸排名单」（只有声明了 `roster` 的表有）。
 *
 * 名单里该有谁、日期预填成哪天，全由声明的 `roster.payload(store, values)` 给 ——
 * 页面只把"眼下这一期"传进来。为什么不让页面自己算名单：页头数的「待摸排 N 人」
 * 与这份名单必须是同一批人，各算一份的话，说好的 40 人、导出来 41 行。
 *
 * @param {Object} sheet 声明（没有 `roster` 的表返回 false）
 * @param {Object} store 数据仓库（名单要读 students / psych / settings）
 * @param {Object} [values] 本次选的范围值（心理用 `{ period: '2026-10' }`）
 * @returns {boolean} 是否真的下载了
 */
export function downloadSheetRoster(sheet, store, values = {}) {
  if (!sheet?.roster) return false
  const { students = [], dateValue = '' } = sheet.roster.payload?.(store, values) || {}
  const name = `${sheet.label}${sheet.roster.name || '名单'}.csv`
  downloadFile(name, buildRoster(sheet, students, { dateValue }), 'text/csv')
  return true
}
