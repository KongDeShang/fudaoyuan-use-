/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * Excel/CSV 导入工具
 * 支持列名同义词匹配 + 括号提取 + 包含匹配
 *
 * 用法（2026-10）：
 *   - readTable / mapTable / mapRows / matchIn
 *                                   —— 通用导入对话框（components/import/ImportDialog.vue）
 *                                      用的就是这几个；成绩导入也走同一条路
 *   - importFromFile / matchColumn / parseCsv / parseExcel
 *                                   —— 学生名单那条**老**入口的签名与输出，现在只剩
 *                                      tests/importer.test.js 在守（见下面那段注释）
 *   - generateTemplate / exportStudentsCsv
 *                                   —— 已改由 utils/dataSheets.js 的声明驱动
 *                                      （表头硬编码一份就够，见那边的文件头注释）。
 *                                      生产代码不再直接调它们，留着是因为
 *                                      tests/importer.test.js 拿它们当"应用下发给
 *                                      用户的那份表"的回归基线。
 *
 * 曾经这里只有 generateTemplate 被用到，解析那半边没有调用方；但当时学生页其实
 * 另有一套手写的 CSV 解析（`split('\n')` + `split(',')`，还把表头原名当字段名），
 * 而 normalizeStudent 只认英文键 —— 用应用自己下发的中文表头模板导入，每一条都
 * 变成空白学生。现已改为统一走这里的 importFromFile / readTable。
 *
 * ── 2026-10 的第二次整理：把"表"与"哪张表"分开 ──
 * 原先这里的每一步都写死了学生名单：SYNONYMS 是学生字段、mapColumn 认的是学生，
 * 于是成绩/课表/心理想导入就得把这一整套再抄一遍。现在分两层：
 *   · **表无关的核**（本文件）：读文件 → `{ headers, rows }`（readTable），
 *     表头 → 字段（matchIn/mapTable）。
 *   · **表本身**（utils/dataSheets.js）：这张表认哪些列、怎么认人、模板长什么样。
 * 学生名单那套对外签名与输出**逐字未变**（tests/importer.test.js 是守门），
 * 它现在只是"用学生声明调一次核"。
 */
import { SYNONYMS, DATA_SHEETS, buildTemplate, buildExport } from './dataSheets'
import { customFieldsOf } from './studentCustomFields'

/**
 * ASCII 同义词参与"包含匹配"的最小长度。
 *
 * 'no'、'id' 这类两字母同义词一旦允许包含匹配，'notes'（备注）和 'idontknow'
 * 都会被判成 studentNo —— 因为 studentNo 是 SYNONYMS 的第一个键，
 * 而 'notes'.includes('no') 恰好为真。它们仍然参与"完全相等"，
 * 所以表头正好写 'no' / 'id' 时照旧认。
 */
const MIN_ASCII_CONTAIN = 3

/**
 * 匹配列名的通用实现：拿一份"字段 → 同义词"的表，认一个表头。
 *
 * @param {Object<string, string[]>} synonyms - 同义词表
 * @param {string} header - 原始列名
 * @returns {string|null} 匹配到的字段名
 *
 * 两条规则，顺序不能反：
 *   1. 完全相等优先 —— 命中即返回；
 *   2. 否则取「最长的被包含同义词」—— 同义词越长越具体。
 *
 * **为什么必须按长度比，而不是按书写顺序命中第一个**（这里是修过的
 * 一个数据错位缺陷）：按书写顺序时，短同义词总能抢走长同义词的列。
 * phone（'电话'）排在 parentPhone（'家长电话'）前面，于是「家长电话」被当成
 * 学生本人手机号；name（'姓名'）排在 parentName（'家长姓名'）前面，于是
 * 「家长姓名」**覆盖掉学生的姓名**。而这两个列名正是 generateTemplate(true)
 * 自己生成的表头 —— 也就是说"下载模板 → 填好 → 导入"这条最正常的路径就会
 * 把姓名和手机号写错，且全程静默、没有任何提示。
 *
 * 同义词表里还混着大小写（'QQ'、'GPA'），必须和表头一样先归一化：
 * 以前只对表头调了 toLowerCase，表头写 'QQ' 会返回 null。
 */
export function matchIn(synonyms, header) {
  const h = String(header ?? '').trim().toLowerCase()
  if (!h) return null

  // 括号提取：'学生姓名（必填）' 取出 '必填' 去比对，同时 h 本身也照常参与匹配
  const bracketMatch = h.match(/[（(](.+?)[）)]/)
  const extracted = bracketMatch ? bracketMatch[1].trim() : h

  let best = null
  let bestLen = 0

  for (const [field, list] of Object.entries(synonyms || {})) {
    for (const raw of list) {
      const s = String(raw).toLowerCase()
      if (!s) continue

      if (s === extracted || s === h) return field

      // 归一化后再判断纯 ASCII，顺带把小写化带来的长度变化算进去
      if (/^[\x20-\x7e]+$/.test(s) && s.length < MIN_ASCII_CONTAIN) continue

      if ((extracted.includes(s) || h.includes(s)) && s.length > bestLen) {
        bestLen = s.length
        best = field
      }
    }
  }
  return best
}

/**
 * 匹配列名到学生字段（历史入口，等价于 matchIn(SYNONYMS, header)）。
 * @param {string} header - 原始列名
 * @returns {string|null} 匹配到的字段名
 */
export function matchColumn(header) {
  return matchIn(SYNONYMS, header)
}

/**
 * 按行切分 CSV，但引号里的换行不算行尾。
 *
 * 以前是 text.split(/\r?\n/)，一行里但凡有引号包着的换行就被切成两行，
 * 后半截还会被当成一条新记录。而 exportStudentsCsv 恰恰会给含换行的单元格
 * 加引号 —— 所以"导出 → 导入"不是恒等变换，备注里写两行就串行。
 *
 * 这里只负责定位行边界，不去解引号转义（"" 的还原交给 parseCsvLine）：
 * 遇到引号就翻转 inQuotes，所以成对的 "" 翻转两次、状态不变，正好。
 */
/** @param {any} text */
function splitCsvRows(text) {
  const rows = []
  let row = ''
  let inQuotes = false
  // 引号**只在字段开头**才算引号 —— 与下面的 parseCsvLine 必须是同一条规则。
  // 少了这个判断，一句 `5'6",矮` 里的引号就会被当成"字段开始"，从此整段文本都在
  // "引号内"，换行不再断行：实测把下一行也吞进了同一个单元格（数据串行）。
  let atFieldStart = true

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (atFieldStart && ch === '"') {
      inQuotes = true
      atFieldStart = false
      row += ch
    } else if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          row += '""' // 成对引号原样带上，还原交给 parseCsvLine
          i++
        } else {
          inQuotes = false
          row += ch
        }
      } else {
        row += ch
      }
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++ // CRLF 只算一次换行
      rows.push(row)
      row = ''
      atFieldStart = true
    } else {
      // 逗号之后是新字段（可带引号）；空格/制表符不改变"字段开头"这个判断
      if (ch === ',') atFieldStart = true
      else if (ch !== ' ' && ch !== '\t') atFieldStart = false
      row += ch
    }
  }
  rows.push(row)
  return rows
}

/**
 * 解析 CSV 行（处理引号）
 */
/** @param {any} line */
function parseCsvLine(line) {
  const result = []
  let current = ''
  let inQuotes = false
  let atFieldStart = true

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (atFieldStart && ch === '"') {
      // 字段开头的引号：进入引号态（这个引号本身不进内容）
      inQuotes = true
      atFieldStart = false
    } else if (inQuotes && ch === '"') {
      if (line[i + 1] === '"') {
        current += '"' // "" → 一个字面量引号
        i++
      } else {
        inQuotes = false // 收尾引号
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
      atFieldStart = true
    } else {
      // **未加引号的字段里，引号是普通字符** —— 不翻转状态、也不吞掉。
      // 旧实现见引号就翻转，于是 `他说"马上交"` 里的引号被吃掉，
      // 而 `5'6"` 更糟：它把后面的逗号与换行都变成了"引号内"。
      current += ch
      atFieldStart = false
    }
  }
  result.push(current.trim())
  return result
}

/**
 * CSV 文本 → 原始表格 `{ headers, rows, lines }`（一行一格，没做任何列名映射）。
 *
 * 分成这一步是为了导入对话框：它要**先把原始表头摆给用户看**（"这一列我们认为是
 * 手机号，不对？你自己改"），而不是先映射完再反推原始列名 —— 反推不出来。
 *
 * `lines[i]` 是 rows[i] 在**原文件里的行号**（表头是第 1 行）。空行被跳过了，
 * 所以行号不能按数组下标算 —— 而"第 3 行那个学号错了"正是用户要照着回文件改的
 * 那句话，报一个错位的行号比不报还糟。
 */
/** @param {any} text */
export function parseCsvTable(text) {
  /** @type {any[]} */
  const kept = []
  splitCsvRows(String(text ?? '')).forEach((line, i) => {
    if (line.trim()) kept.push({ text: line, no: i + 1 })
  })
  if (kept.length < 2) return { headers: [], rows: [], lines: [] }

  const headers = parseCsvLine(kept[0].text)
  const rows = []
  const lines = []
  for (let i = 1; i < kept.length; i++) {
    rows.push(parseCsvLine(kept[i].text))
    lines.push(kept[i].no)
  }
  return { headers, rows, lines }
}

/**
 * 按一份**已经定好的**"第 n 列是哪个字段"清单，把表格切成行。
 *
 * 与 mapTable 分开，是因为导入对话框允许用户手改列映射：那时字段不是猜出来的，
 * 是用户选出来的。切行这件事只能有一份实现 —— 两份的下场是"预览里数出来 300 行、
 * 真导进去 297 行"。
 *
 * @param {(string|null)[]} fields - 与 table.headers 一一对应；null = 这一列不导入
 * @param {{rows: any[][], lines?: number[]}} table
 * @returns {{rows: Object[], lines: number[]}}
 *   rows 只保留至少有一列的行（一列都没有的行走不进业务层，那不是"多了几条空记录"）
 */
export function mapRows(fields, table) {
  /** @type {any[]} */
  const rows = []
  /** @type {any[]} */
  const lines = []
  ;(table.rows || []).forEach((values, i) => {
    /** @type {Record<string, any>} */
    const row = {}
    fields.forEach((field, idx) => {
      if (!field) return
      const v = values[idx] ?? ''
      // 两列映到**同一个字段**时（「姓名」与「学生姓名」同现很常见），
      // 旧写法是无条件赋值：后一列为空就把前面那列的值**抹成空**，而对话框里
      // 两列都显示成"姓名"，用户完全看不出是哪一步丢的。
      // 规则：先到先得，但**空值不覆盖已有内容**。
      const cur = row[field]
      if (cur === undefined || String(cur).trim() === '') row[field] = v
    })
    // 真·空行（**所有被映射的列都是空白**）走不进业务层。
    //
    // 这里原先写的是 `Object.keys(row).length > 0` —— 而只要有一列被映射，
    // 那个对象就必然有键，于是"空行"照样进得来，一路可能变成一条空白记录。
    // 深度测试用一条用例把这个"注释承诺了、实现没做"的差距逼了出来
    // （文件头那句"以前会变成空白学生"说的正是这一类）。
    const hasContent = fields.some(f => f && String(row[f] ?? '').trim() !== '')
    if (hasContent) {
      rows.push(row)
      lines.push(table.lines?.[i] ?? i + 2)
    }
  })
  return { rows, lines }
}

/**
 * 把原始表格映射成"字段 → 值"的行。
 *
 * @param {Object<string, string[]>} aliases - 字段 → 同义词
 * @param {{headers: string[], rows: any[][]}} table - readTable 的产物
 * @returns {{rows: Object[], fields: (string|null)[], matched: Object, unmatched: string[],
 *   lines: number[]}} lines 是每行在原文件里的行号（报错时要照着回文件改）
 *   fields/matched/unmatched 供对话框显示"这一列认成了什么 / 哪几列没认出来"。
 */
export function mapTable(aliases, table) {
  const headers = table.headers || []
  const fields = headers.map(h => matchIn(aliases, h))
  const { rows, lines } = mapRows(fields, table)

  const matched = {}
  /** @type {any[]} */
  const unmatched = []
  fields.forEach((field, idx) => {
    if (!field) { unmatched.push(String(headers[idx] ?? '')); return }
    if (!(field in matched)) (/** @type {Record<string, string>} */ (matched))[field] = String(headers[idx] ?? '')
  })

  return { rows, fields, matched, unmatched, lines }
}

/**
 * 解析 CSV 文本
 * @param {string} text - CSV 文本
 * @returns {Object[]} 行数组
 */
export function parseCsv(text) {
  return mapTable(SYNONYMS, parseCsvTable(text)).rows
}

/**
 * 单元格值归一成字符串：日期单元格（cellDates 还原出的 Date）统一成 YYYY-MM-DD，
 * 其余原样返回（空则空串）。日期用本地字段拼 —— 本应用面向国内（UTC+8），
 * SheetJS 还原的日期在本地时区下日期位正确。
 */
/** @param {any} v */
function cellValue(v) {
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
 * @param {ArrayBuffer} buffer - 文件内容
 * @returns {Promise<{headers: string[], rows: any[][], lines: number[]}>}
 */
export async function parseExcelTable(buffer) {
  try {
    const XLSX = await import('xlsx')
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
      rows.push((data[i] || []).map(cellValue))
      lines.push(i + 1) // 表格里的第几行（表头是第 1 行）
    }
    return { headers, rows, lines }
  } catch (_) {
    return { headers: [], rows: [], lines: [] }
  }
}

/**
 * 解析 Excel 文件（需要 xlsx 库）
 * @param {ArrayBuffer} buffer - 文件内容
 * @returns {Promise<Object[]>} async 函数必须写 `Promise<…>`（少写报 TS1064）
 */
export async function parseExcel(buffer) {
  return mapTable(SYNONYMS, await parseExcelTable(buffer)).rows
}

/**
 * 按 BOM / 试解码猜文本编码，再解成字符串。
 *
 * `file.text()` 是**强制 UTF-8**：教务/学工系统导出的 CSV 大多是 GBK，
 * 用它读出来中文表头全是 U+FFFD 替换字符 → 一个字段都匹配不上 → 报「没有
 * 读出数据」，而文件本身完全正常，用户无从下手。这里按 BOM 优先，其余先按
 * UTF-8 试解、见到替换字符就回退 GB18030（兼容 GBK/GB2312）。
 */
/** @param {any} bytes */
export function decodeBytes(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || [])
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b)
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b)
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b)
  const utf8 = new TextDecoder('utf-8').decode(b)
  if (utf8.includes('�')) {
    try { return new TextDecoder('gb18030').decode(b) } catch (_) { return utf8 }
  }
  return utf8
}

/** 读文件为文本：真实 File 走字节嗅探，测试替身/旧调用方没有 arrayBuffer 时退回 text() */
/** @param {any} file */
async function readText(file) {
  if (typeof file.arrayBuffer === 'function') {
    return decodeBytes(new Uint8Array(await file.arrayBuffer()))
  }
  return file.text()
}

/**
 * 从文件读出原始表格。
 *
 * CSV / Excel 走表格；**JSON 是"已经是记录数组"**（导出留底的那种），
 * 没有表头可映射，所以放进 `objects` 而不是 `rows` —— 调用方据此分流。
 *
 * @param {File} file
 * @returns {Promise<{headers: string[], rows: any[][], objects?: Object[]}>}
 */
export async function readTable(file) {
  const ext = String(file.name || '').split('.').pop()?.toLowerCase() || ''
  if (ext === 'csv') return parseCsvTable(await readText(file))
  if (ext === 'xlsx' || ext === 'xls') return parseExcelTable(await file.arrayBuffer())
  if (ext === 'json') {
    let data
    try {
      data = JSON.parse(await readText(file))
    } catch (err) {
      // 说人话：V8 抛的是英文原文 + 一段源片段（`Unexpected token ',', ..."dents": […`），
      // 而导入对话框是 `ElMessage.error(err.message)` **直接显示**的 —— 用户看到的就是那句英文。
      // 细节留给控制台，界面上一句能懂的话。
      console.warn('[导入] JSON 解析失败：', (err && err.message) || err)
      // 挂上 cause：原始错误别丢（eslint 的 preserve-caught-error 也要求这一点）
      throw new Error('这个文件不是合法的 JSON（可能损坏了，或者不是本应用导出的那份留底）', { cause: err })
    }
    const list = Array.isArray(data) ? data : data.students || data.data || []
    return { headers: [], rows: [], objects: list }
  }
  throw new Error('不支持的文件格式，请使用 CSV、Excel 或 JSON 文件')
}

/**
 * 从文件导入（学生名单那条路，键已映射成 studentNo / name 这类字段名）
 * @param {File} file - 文件对象
 * @returns {Promise<Object[]>}
 */
export async function importFromFile(file) {
  const table = await readTable(file)
  if (table.objects) return table.objects
  return mapTable(SYNONYMS, table).rows
}

/**
 * 生成导入模板 CSV（学生名单）
 * @param {boolean} includeSensitive - 是否包含敏感字段
 * @returns {string} CSV 文本
 */
export function generateTemplate(includeSensitive = false) {
  return buildTemplate(DATA_SHEETS.students, includeSensitive)
}

/**
 * 导出学生数据为 CSV
 * @param {any[]} students - 学生数组
 * @param {boolean} includeSensitive - 是否包含敏感字段
 * @returns {string} CSV 文本
 */
export function exportStudentsCsv(students, includeSensitive = false, settings = null) {
  // 批次 B：用户批过的自定义字段要跟着导出 —— 否则「导出 → 再导入」会把它们丢掉，
  // 而列名（中文名）再由 importAliases 记住的叫法自动认回来。
  const cf = customFieldsOf(settings)
  const extraColumns = cf.map(f => ({ key: f.key, label: f.label }))
  // buildExport 按 r[key] 读值，而自定义字段存在 r.customFields[key]：
  // 导出前把它平铺到顶层（只在内存里铺一层，不动 store 上的学生对象）。
  const flattened = cf.length
    ? (students || []).map(s => ({
        ...s,
        ...Object.fromEntries(cf.map(f => [f.key, (s && s.customFields && s.customFields[f.key]) || '']))
      }))
    : students
  return buildExport(DATA_SHEETS.students, flattened, includeSensitive, extraColumns)
}
