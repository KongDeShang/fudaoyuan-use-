/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`

/**
 * 上传材料原样导入（材料不套模板）。
 *
 * 这里只回答三件事：
 *   1. 上传文件里实际有哪些工作表 / 字段 / 行；
 *   2. 原样存成一个材料快照（字段名、列顺序、行内容都不改）；
 *   3. 同一份内容是否已经导入过。
 *
 * **不读取 DATA_SHEETS、不匹配同义词、不补默认字段、不挑主键。**
 * 材料导入与"导入到某个业务栏目"是两条路：后者需要业务字段，前者只需要文件本身。
 */

import { decodeBytes, parseCsvTable } from './importer'
import { xlsxBufferToMatrices } from './xlsxTable'

/** @param {any} v */
function blankCell(v) {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
}

/** 把矩阵里的一格变成字段名：不 trim，避免改掉上传文件里的原始表头。 */
/** @param {any} v */
function headerText(v) {
  return v === null || v === undefined ? '' : String(v)
}

/**
 * 从矩阵里找默认表头行：前 20 行里第一行"至少有两格内容"的行；找不到就用第一行有内容的行。
 * 只用于给用户一个起点 —— 预览里可以改表头行，且上方内容会作为前言原样保留。
 * @param {any[][]} matrix
 * @returns {number}
 */
export function detectHeaderRow(matrix) {
  const rows = Array.isArray(matrix) ? matrix : []
  const firstContent = rows.findIndex(row => (row || []).some(v => !blankCell(v)))
  if (firstContent < 0) return 0
  for (let i = firstContent; i < Math.min(rows.length, 20); i++) {
    const count = (rows[i] || []).filter(v => !blankCell(v)).length
    if (count >= 2) return i
  }
  return firstContent
}

/**
 * 按用户选定的表头行，把原始矩阵拆成字段与原样行。
 *
 * @param {{matrix?: any[][], lines?: number[], headerRow?: number}} input
 * @returns {{
 *   columns: string[],
 *   rows: Array<{line:number, values:any[]}>,
 *   preambleRows: Array<{line:number, values:any[]}>,
 *   blankRows: number,
 *   headerLine: number
 * }}
 */
export function buildMaterialSheet(input = {}) {
  const matrix = Array.isArray(input.matrix) ? input.matrix : []
  const lines = Array.isArray(input.lines) ? input.lines : matrix.map((_, i) => i + 1)
  if (!matrix.length) {
    return { columns: [], rows: [], preambleRows: [], blankRows: 0, headerLine: 1 }
  }
  const headerIndex = Math.min(
    Math.max(Number.isInteger(input.headerRow) ? Number(input.headerRow) : detectHeaderRow(matrix), 0),
    matrix.length - 1
  )
  const header = matrix[headerIndex] || []
  // 表头短于数据行时不替它编名字：后面缺的列名保留为空字符串。
  let width = header.length
  for (let i = headerIndex + 1; i < matrix.length; i++) {
    width = Math.max(width, (matrix[i] || []).length)
  }
  for (let i = 0; i < headerIndex; i++) width = Math.max(width, (matrix[i] || []).length)

  const columns = Array.from({ length: width }, (_, i) => headerText(header[i]))
  /** @type {Array<{line:number, values:any[]}>} */
  const rows = []
  /** @type {Array<{line:number, values:any[]}>} */
  const preambleRows = []
  let blankRows = 0

  for (let i = 0; i < matrix.length; i++) {
    if (i === headerIndex) continue
    const source = matrix[i] || []
    const values = Array.from({ length: width }, (_, j) => source[j] ?? '')
    const hasContent = source.some(v => !blankCell(v))
    if (!hasContent) {
      if (i > headerIndex) blankRows += 1
      continue
    }
    const item = { line: lines[i] ?? i + 1, values }
    if (i < headerIndex) preambleRows.push(item)
    else rows.push(item)
  }

  return {
    columns,
    rows,
    preambleRows,
    blankRows,
    headerLine: lines[headerIndex] ?? headerIndex + 1
  }
}

/** 一份材料快照用于去重与展示的稳定内容。 */
/** @param {any} record */
function materialContentKey(record) {
  const content = record && record.content && typeof record.content === 'object' ? record.content : {}
  return JSON.stringify({
    fileName: String(record?.fileName || ''),
    sheetName: String(record?.sheetName || ''),
    columns: Array.isArray(content.columns) ? content.columns : [],
    rows: Array.isArray(content.rows) ? content.rows.map((/** @type {any} */ r) => r.values) : [],
    preambleRows: Array.isArray(content.preambleRows)
      ? content.preambleRows.map((/** @type {any} */ r) => r.values)
      : []
  })
}

/**
 * 只是一份轻量指纹；真正判重仍由 materialContentMatches 逐字段比较，避免哈希碰撞误伤。
 * @param {any} record
 */
export function materialFingerprint(record) {
  const text = materialContentKey(record)
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${(hash >>> 0).toString(16)}-${text.length}`
}

/** 两份材料是否真的是同一文件名、同一工作表、同一字段和同一内容。 */
/** @param {any} a @param {any} b */
export function materialContentMatches(a, b) {
  return !!a && !!b && materialContentKey(a) === materialContentKey(b)
}

/**
 * 生成要落库的材料快照。所有原始字段名与值都在 `content` 下；
 * 外层只放文件名、工作表名、指纹等检索信息，避免和用户自己的字段重名。
 * @param {{fileName:string, fileType:string, sheetName:string, view:any, importedAt?:string, importedBy?:string, id?:string}} input
 */
export function buildMaterialRecord(input) {
  const view = input.view || {}
  /** @type {Record<string, any>} */
  const record = {
    fileName: String(input.fileName || ''),
    fileType: String(input.fileType || ''),
    sheetName: String(input.sheetName || ''),
    title: input.sheetName && input.sheetName !== input.fileName
      ? `${input.fileName} · ${input.sheetName}`
      : String(input.fileName || input.sheetName || '上传材料'),
    rowCount: Array.isArray(view.rows) ? view.rows.length : 0,
    columnCount: Array.isArray(view.columns) ? view.columns.length : 0,
    importedAt: input.importedAt || new Date().toISOString(),
    importedBy: String(input.importedBy || ''),
    content: {
      columns: Array.isArray(view.columns) ? view.columns : [],
      rows: Array.isArray(view.rows) ? view.rows : [],
      preambleRows: Array.isArray(view.preambleRows) ? view.preambleRows : [],
      blankRows: Number(view.blankRows) || 0,
      headerLine: Number(view.headerLine) || 1
    }
  }
  record.fingerprint = materialFingerprint(record)
  if (input.id) record.id = String(input.id)
  return record
}

/** 读取文本：真实 File 走字节嗅探；测试替身退回 text()。 */
/** @param {any} file */
async function readText(file) {
  if (typeof file.arrayBuffer === 'function') {
    return decodeBytes(new Uint8Array(await file.arrayBuffer()))
  }
  return file.text()
}

/**
 * JSON → 原样表格。对象数组按键的首次出现顺序合并列；对象根按一行处理；
 * 数组的数组按矩阵处理并允许选表头行。没有业务字段名，也不把 `students` 当作特殊入口。
 * @param {any} data
 * @returns {{matrix:any[][], lines:number[], allowHeaderSelect:boolean}|null}
 */
function jsonToMatrix(data) {
  if (Array.isArray(data)) {
    if (!data.length) return null
    if (data.every(item => Array.isArray(item))) {
      return {
        matrix: data.map(row => row.slice()),
        lines: data.map((_, i) => i + 1),
        allowHeaderSelect: true
      }
    }
    if (data.every(item => !item || typeof item !== 'object' || Array.isArray(item))) {
      return {
        matrix: [[''], ...data.map(v => [v])],
        lines: [1, ...data.map((_, i) => i + 2)],
        allowHeaderSelect: false
      }
    }
    /** @type {string[]} */
    const columns = []
    const seen = new Set()
    for (const item of data) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        for (const key of Object.keys(item)) {
          if (!seen.has(key)) { seen.add(key); columns.push(key) }
        }
      }
    }
    const rows = data.map(item => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return columns.map(key => item[key] ?? '')
      }
      return [item, ...columns.slice(1).map(() => '')]
    })
    return {
      matrix: [columns, ...rows],
      lines: [1, ...data.map((_, i) => i + 2)],
      allowHeaderSelect: false
    }
  }
  if (data && typeof data === 'object') {
    const columns = Object.keys(data)
    if (!columns.length) return null
    return {
      matrix: [columns, columns.map(key => data[key])],
      lines: [1, 2],
      allowHeaderSelect: false
    }
  }
  return { matrix: [[''], [data]], lines: [1, 2], allowHeaderSelect: false }
}

/**
 * 读取上传文件 → 全部工作表的原始矩阵。CSV 是一张表；Excel 读取每个非空工作表；
 * JSON 保留对象根/对象数组的实际键与值。
 *
 * @param {any} file
 * @returns {Promise<{fileName:string, fileType:string, sheets:Array<{fileName:string,fileType:string,sheetName:string,matrix:any[][],lines:number[],headerRow:number,allowHeaderSelect:boolean}>}>}
 */
export async function readMaterialFile(file) {
  const fileName = String(file?.name || '上传材料')
  const fileType = fileName.split('.').pop()?.toLowerCase() || ''
  /** @type {Array<{fileName:string,fileType:string,sheetName:string,matrix:any[][],lines:number[],headerRow:number,allowHeaderSelect:boolean}>} */
  const sheets = []

  if (fileType === 'csv') {
    const table = parseCsvTable(await readText(file), { trim: false, allowHeaderOnly: true })
    if (table.headers.length || table.rows.length) {
      sheets.push({
        fileName,
        fileType,
        sheetName: fileName,
        matrix: [table.headers, ...table.rows],
        lines: [1, ...table.lines],
        headerRow: 0,
        allowHeaderSelect: true
      })
    }
  } else if (fileType === 'xlsx' || fileType === 'xls') {
    const XLSX = await import('xlsx')
    const parsed = xlsxBufferToMatrices(XLSX, await file.arrayBuffer())
    for (const table of parsed) {
      sheets.push({
        fileName,
        fileType,
        sheetName: table.sheetName,
        matrix: table.matrix,
        lines: table.lines,
        headerRow: detectHeaderRow(table.matrix),
        allowHeaderSelect: true
      })
    }
  } else if (fileType === 'json') {
    let data
    try {
      data = JSON.parse(await readText(file))
    } catch (err) {
      throw new Error('这个文件不是合法的 JSON（可能损坏了，或者不是有效的材料文件）', { cause: err })
    }
    const table = jsonToMatrix(data)
    if (table) {
      sheets.push({
        fileName,
        fileType,
        sheetName: fileName,
        matrix: table.matrix,
        lines: table.lines,
        headerRow: 0,
        allowHeaderSelect: table.allowHeaderSelect
      })
    }
  } else {
    throw new Error('不支持的材料格式，请使用 CSV、Excel（.xlsx / .xls）或 JSON 文件')
  }

  if (!sheets.length) throw new Error('文件里没有读出任何字段或内容')
  return { fileName, fileType, sheets }
}

/** 单元格 → 可读文本（嵌套 JSON 也完整显示，不写成 [object Object]）。 */
/** @param {any} value */
export function materialCellText(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    try { return JSON.stringify(value) } catch (_) { return String(value) }
  }
  return String(value)
}
