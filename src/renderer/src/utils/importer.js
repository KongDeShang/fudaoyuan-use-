/**
 * Excel/CSV 导入工具
 * 参考辅导员平台 importer.js
 * 支持列名同义词匹配 + 括号提取 + 包含匹配
 *
 * 用法（2026-09）：
 *   - generateTemplate  —— 设置页"下载导入模板"
 *   - importFromFile / matchColumn / parseCsv / parseExcel
 *                       —— 学生页"导入"按钮（Students.vue runImport）
 *   - exportStudentsCsv —— 仍无调用方（学生页的"导出"走的是 JSON）
 *
 * 曾经这里只有 generateTemplate 被用到，解析那半边没有调用方；但当时学生页其实
 * 另有一套手写的 CSV 解析（`split('\n')` + `split(',')`，还把表头原名当字段名），
 * 而 normalizeStudent 只认英文键 —— 用应用自己下发的中文表头模板导入，每一条都
 * 变成空白学生。现已改为统一走这里的 importFromFile。
 */

/**
 * 列名同义词映射（40+ 字段）
 */
const SYNONYMS = {
  // 基本信息
  studentNo: ['学号', '编号', '学号编号', '学生编号', '学生学号', 'no', 'id', 'student_no', 'student_number'],
  name: ['姓名', '学生姓名', '名字', '全名', 'name', 'full_name'],
  gender: ['性别', 'sex', 'gender'],
  birthday: ['出生日期', '生日', '出生年月', '出生年月日', 'birthday', 'birth_date'],
  nation: ['民族', '民族类别', 'ethnicity', 'nation'],
  idCard: ['身份证号', '身份证', '证件号码', '证件号', 'id_card', 'idcard'],
  phone: ['手机号', '电话', '联系电话', '手机', '移动电话', 'phone', 'tel', 'mobile'],
  email: ['邮箱', '电子邮箱', '电子邮件', 'email'],
  qq: ['QQ', 'qq号', 'QQ号'],

  // 学籍信息
  class: ['班级', '班', '所在班级', '班级名称', 'class', 'class_name'],
  major: ['专业', '专业名称', '所在专业', 'major', 'major_name'],
  department: ['院系', '学院', '系', '所在学院', '学院名称', 'department', 'dept', 'college', 'college_name'],
  grade: ['年级', '入学年份', '入学年级', 'grade', 'enroll_year'],
  level: ['培养层次', '学生类别', '层次', 'level', 'student_type'],
  eduYears: ['学制', '修业年限', 'edu_years'],
  enrollDate: ['入学日期', '入学时间', '注册日期', 'enroll_date', 'enrollment_date'],
  graduationDate: ['毕业日期', '毕业时间', 'graduation_date'],
  status: ['状态', '在籍状态', '学籍状态', 'status', 'enrollment_status'],
  counselorName: ['辅导员', '辅导员姓名', 'counselor', 'counselor_name'],

  // 地址信息
  // 「户籍」原先挂在 hometown 上。它字面上指户口所在地，而 normalizeStudent
  // 里恰好有 hukouLocation 这个位置 —— 同一个词挂在两个字段上会让 matchColumn
  // 靠长度打平的规则变得不确定，所以把它移过来，生源地保留另外三个同义词。
  hometown: ['生源地', '籍贯', '家乡', 'hometown', 'origin', 'birthplace'],
  homeAddr: ['家庭住址', '家庭地址', '通讯地址', '地址', 'home_addr', 'address'],

  // 户籍信息
  hukouLocation: ['户口所在地', '户籍所在地', '户籍地址', '户口地址', '户籍', 'hukou_location', 'household_location', 'hukou'],
  hukouType: ['户口性质', '户籍性质', '户口类型', '户籍类型', 'hukou_type', 'household_type'],

  // 宿舍信息
  dormBuilding: ['宿舍楼', '楼栋', '宿舍楼号', 'dorm_building'],
  dormRoom: ['宿舍号', '寝室', '寝室号', '宿舍', 'dorm', 'dorm_room'],

  // 家庭信息
  parentName: ['家长姓名', '父亲姓名', '母亲姓名', '家长', 'parent_name'],
  parentPhone: ['家长电话', '家长手机号', '家长联系电话', 'parent_phone'],
  emergencyContact: ['紧急联系人', '应急联系人', 'emergency_contact'],
  emergencyPhone: ['紧急联系电话', '紧急电话', 'emergency_phone'],

  // 政治面貌
  politicalStatus: ['政治面貌', '政治', 'politics', 'political_status'],
  joinDate: ['入党日期', '入团日期', 'join_date'],

  // 学业信息
  academicScore: ['学业成绩', '成绩', '绩点', 'GPA', 'gpa', 'academic_score'],
  credits: ['学分', '已修学分', 'credits'],
  classRank: ['班级排名', '排名', 'class_rank'],

  // 其他。
  // notes 是 exportStudentsCsv 一定会导出的那一列（表头就是"备注"），
  // 导入侧以前没有任何字段认它，于是"导出 → 导入"会静默丢掉所有备注。
  notes: ['备注', '备注说明', '说明', 'notes', 'remark']
}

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
 * 匹配列名到字段
 * @param {string} header - 原始列名
 * @returns {string|null} 匹配到的字段名
 *
 * 两条规则，顺序不能反：
 *   1. 完全相等优先 —— 命中即返回；
 *   2. 否则取「最长的被包含同义词」—— 同义词越长越具体。
 *
 * **为什么必须按长度比，而不是按 SYNONYMS 的书写顺序命中第一个**（这里是修过的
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
export function matchColumn(header) {
  const h = String(header ?? '').trim().toLowerCase()
  if (!h) return null

  // 括号提取：'学生姓名（必填）' 取出 '必填' 去比对，同时 h 本身也照常参与匹配
  const bracketMatch = h.match(/[（(](.+?)[）)]/)
  const extracted = bracketMatch ? bracketMatch[1].trim() : h

  let best = null
  let bestLen = 0

  for (const [field, synonyms] of Object.entries(SYNONYMS)) {
    for (const raw of synonyms) {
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
 * 按行切分 CSV，但引号里的换行不算行尾。
 *
 * 以前是 text.split(/\r?\n/)，一行里但凡有引号包着的换行就被切成两行，
 * 后半截还会被当成一条新记录。而 exportStudentsCsv 恰恰会给含换行的单元格
 * 加引号 —— 所以"导出 → 导入"不是恒等变换，备注里写两行就串行。
 *
 * 这里只负责定位行边界，不去解引号转义（"" 的还原交给 parseCsvLine）：
 * 遇到引号就翻转 inQuotes，所以成对的 "" 翻转两次、状态不变，正好。
 */
function splitCsvRows(text) {
  const rows = []
  let row = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') {
      inQuotes = !inQuotes
      row += ch
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++ // CRLF 只算一次换行
      rows.push(row)
      row = ''
    } else {
      row += ch
    }
  }
  rows.push(row)
  return rows
}

/**
 * 解析 CSV 文本
 * @param {string} text - CSV 文本
 * @returns {Object[]} 行数组
 */
export function parseCsv(text) {
  const lines = splitCsvRows(String(text ?? '')).filter(l => l.trim())
  if (lines.length < 2) return []

  const headers = parseCsvLine(lines[0])
  const rows = []

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i])
    const row = {}
    headers.forEach((h, idx) => {
      const field = matchColumn(h)
      if (field) row[field] = values[idx] || ''
    })
    if (Object.keys(row).length > 0) rows.push(row)
  }

  return rows
}

/**
 * 解析 CSV 行（处理引号）
 */
function parseCsvLine(line) {
  const result = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

/**
 * 单元格值归一成字符串：日期单元格（cellDates 还原出的 Date）统一成 YYYY-MM-DD，
 * 其余原样返回（空则空串）。日期用本地字段拼 —— 本应用面向国内（UTC+8），
 * SheetJS 还原的日期在本地时区下日期位正确。
 */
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
 * 解析 Excel 文件（需要 xlsx 库）
 * @param {ArrayBuffer} buffer - 文件内容
 * @returns {Object[]}
 */
export async function parseExcel(buffer) {
  try {
    const XLSX = await import('xlsx')
    // cellDates：把日期单元格还原成 Date，否则读出来是序列号（2006-01-15 → 38732），
    // 而 normalizeStudent 原样入库 → 学生生日/入学日期变成五位数。
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1 })
    if (data.length < 2) return []

    const headers = data[0]
    const rows = []
    for (let i = 1; i < data.length; i++) {
      const row = {}
      headers.forEach((h, idx) => {
        const field = matchColumn(String(h || ''))
        if (field) row[field] = cellValue(data[i][idx])
      })
      if (Object.keys(row).length > 0) rows.push(row)
    }
    return rows
  } catch (_) {
    return []
  }
}

/**
 * 按 BOM / 试解码猜文本编码，再解成字符串。
 *
 * `file.text()` 是**强制 UTF-8**：教务/学工系统导出的 CSV 大多是 GBK，
 * 用它读出来中文表头全是 U+FFFD 替换字符 → 一个字段都匹配不上 → 报「没有
 * 读出数据」，而文件本身完全正常，用户无从下手。这里按 BOM 优先，其余先按
 * UTF-8 试解、见到替换字符就回退 GB18030（兼容 GBK/GB2312）。
 */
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
async function readText(file) {
  if (typeof file.arrayBuffer === 'function') {
    return decodeBytes(new Uint8Array(await file.arrayBuffer()))
  }
  return file.text()
}

/**
 * 从文件导入
 * @param {File} file - 文件对象
 * @returns {Object[]}
 */
export async function importFromFile(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'csv') {
    return parseCsv(await readText(file))
  }
  if (ext === 'xlsx' || ext === 'xls') {
    const buffer = await file.arrayBuffer()
    return parseExcel(buffer)
  }
  if (ext === 'json') {
    const data = JSON.parse(await readText(file))
    return Array.isArray(data) ? data : data.students || data.data || []
  }
  throw new Error('不支持的文件格式，请使用 CSV、Excel 或 JSON 文件')
}

/**
 * 生成导入模板 CSV
 * @param {boolean} includeSensitive - 是否包含敏感字段
 * @returns {string} CSV 文本
 */
export function generateTemplate(includeSensitive = false) {
  const basicFields = [
    { key: 'studentNo', label: '学号' },
    { key: 'name', label: '姓名' },
    { key: 'gender', label: '性别' },
    { key: 'class', label: '班级' },
    { key: 'major', label: '专业' },
    { key: 'department', label: '院系' },
    { key: 'phone', label: '手机号' },
    { key: 'status', label: '学籍状态' },
    { key: 'hukouLocation', label: '户口所在地' },
    { key: 'hukouType', label: '户口性质' }
  ]
  const sensitiveFields = [
    { key: 'idCard', label: '身份证号【敏感】' },
    { key: 'homeAddr', label: '家庭住址【敏感】' },
    { key: 'parentPhone', label: '家长电话【敏感】' }
  ]
  const fields = includeSensitive ? [...basicFields, ...sensitiveFields] : basicFields
  const header = fields.map(f => f.label).join(',')
  const example = fields.map(f => {
    if (f.key === 'studentNo') return '2024001'
    if (f.key === 'name') return '张三'
    if (f.key === 'gender') return '男'
    if (f.key === 'class') return '计算机1班'
    if (f.key === 'major') return '计算机科学与技术'
    if (f.key === 'department') return '信息学院'
    if (f.key === 'phone') return '13800138000'
    if (f.key === 'status') return '在读'
    if (f.key === 'hukouLocation') return '河北省石家庄市长安区'
    if (f.key === 'hukouType') return '居民户口'
    if (f.key === 'idCard') return '130102200001010011'
    if (f.key === 'homeAddr') return '河北省石家庄市'
    if (f.key === 'parentPhone') return '13900139000'
    return ''
  }).join(',')
  return '﻿' + header + '\n' + example
}

/**
 * 导出学生数据为 CSV
 * @param {Object[]} students - 学生数组
 * @param {boolean} includeSensitive - 是否包含敏感字段
 * @returns {string} CSV 文本
 */
export function exportStudentsCsv(students, includeSensitive = false) {
  const fields = [
    { key: 'studentNo', label: '学号' },
    { key: 'name', label: '姓名' },
    { key: 'gender', label: '性别' },
    { key: 'class', label: '班级' },
    { key: 'major', label: '专业' },
    { key: 'department', label: '院系' },
    { key: 'phone', label: '手机号' },
    { key: 'email', label: '邮箱' },
    { key: 'status', label: '学籍状态' },
    { key: 'hometown', label: '生源地' },
    { key: 'hukouLocation', label: '户口所在地' },
    { key: 'hukouType', label: '户口性质' },
    { key: 'dormRoom', label: '宿舍' },
    { key: 'notes', label: '备注' }
  ]
  if (includeSensitive) {
    fields.push(
      { key: 'idCard', label: '身份证号' },
      { key: 'homeAddr', label: '家庭住址' },
      { key: 'parentName', label: '家长姓名' },
      { key: 'parentPhone', label: '家长电话' },
      { key: 'emergencyContact', label: '紧急联系人' },
      { key: 'emergencyPhone', label: '紧急联系电话' }
    )
  }
  const header = fields.map(f => f.label).join(',')
  const rows = students.map(s =>
    fields.map(f => {
      const v = String(s[f.key] || '').replace(/"/g, '""')
      return v.includes(',') || v.includes('"') || v.includes('\n') ? `"${v}"` : v
    }).join(',')
  )
  return '﻿' + header + '\n' + rows.join('\n')
}