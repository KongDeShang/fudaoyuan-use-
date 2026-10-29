/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * Excel 原始表格解析的纯函数核（G-9）。
 *
 * SheetJS 的 `XLSX.read` 是同步的、在几十 MB 的大文件上会卡住主线程 ——
 * 所以把「读 buffer → 还原日期 → 摊平成 { headers, rows, lines }」这段
 * 逻辑单独抽出来：主线程（fallback / 单测）和 Web Worker 共用同一份实现，
 * 不会出现两处各写一遍、规则漂移。
 */

/** 单元格值归一成字符串：日期单元格（cellDates 还原出的 Date）统一成 YYYY-MM-DD。 */
/** @param {any} v */
export function xlsxCellValue(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const y = v.getFullYear()
    const m = String(v.getMonth() + 1).padStart(2, '0')
    const d = String(v.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  return v ?? ''
}

/**
 * Excel 文件 → 原始表格（第一个工作表）。
 *
 * @param {any} XLSX SheetJS 模块（命名空间，带 read / utils / SheetNames）
 * @param {ArrayBuffer} buffer 文件内容
 * @returns {{headers: string[], rows: any[][], lines: number[]}}
 */
export function xlsxBufferToTable(XLSX, buffer) {
  // cellDates：把日期单元格还原成 Date，否则读出来是序列号（2006-01-15 → 38732），
  // 而 normalizeStudent 原样入库 → 学生生日/入学日期变成五位数。
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  const data = XLSX.utils.sheet_to_json(sheet, { header: 1 })
  if (data.length < 2) return { headers: [], rows: [], lines: [] }

  const headers = data[0].map((/** @type {any} */ h) => String(h ?? ''))
  const rows = []
  const lines = []
  for (let i = 1; i < data.length; i++) {
    rows.push((data[i] || []).map(xlsxCellValue))
    lines.push(i + 1) // 表格里的第几行（表头是第 1 行）
  }
  return { headers, rows, lines }
}
