/**
 * Excel/CSV 导入工具
 * 参考辅导员平台 importer.js
 * 支持列名同义词匹配 + 括号提取 + 包含匹配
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
  hometown: ['生源地', '籍贯', '家乡', '户籍', 'hometown', 'origin', 'birthplace'],
  homeAddr: ['家庭住址', '家庭地址', '通讯地址', '地址', 'home_addr', 'address'],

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
  classRank: ['班级排名', '排名', 'class_rank']
}

/**
 * 匹配列名到字段
 * @param {string} header - 原始列名
 * @returns {string|null} 匹配到的字段名
 */
export function matchColumn(header) {
  const h = header.trim().toLowerCase()
  // 括号提取
  const bracketMatch = h.match(/[（(](.+?)[）)]/)
  const extracted = bracketMatch ? bracketMatch[1] : h

  for (const [field, synonyms] of Object.entries(SYNONYMS)) {
    if (synonyms.some(s => s === extracted || s === h)) return field
    if (synonyms.some(s => extracted.includes(s) || h.includes(s))) return field
  }
  return null
}

/**
 * 解析 CSV 文本
 * @param {string} text - CSV 文本
 * @returns {Object[]} 行数组
 */
export function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim())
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
 * 解析 Excel 文件（需要 xlsx 库）
 * @param {ArrayBuffer} buffer - 文件内容
 * @returns {Object[]}
 */
export async function parseExcel(buffer) {
  try {
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(buffer, { type: 'array' })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1 })
    if (data.length < 2) return []

    const headers = data[0]
    const rows = []
    for (let i = 1; i < data.length; i++) {
      const row = {}
      headers.forEach((h, idx) => {
        const field = matchColumn(String(h || ''))
        if (field) row[field] = data[i][idx] ?? ''
      })
      if (Object.keys(row).length > 0) rows.push(row)
    }
    return rows
  } catch (_) {
    return []
  }
}

/**
 * 从文件导入
 * @param {File} file - 文件对象
 * @returns {Object[]}
 */
export async function importFromFile(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'csv') {
    const text = await file.text()
    return parseCsv(text)
  }
  if (ext === 'xlsx' || ext === 'xls') {
    const buffer = await file.arrayBuffer()
    return parseExcel(buffer)
  }
  if (ext === 'json') {
    const text = await file.text()
    const data = JSON.parse(text)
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
    { key: 'status', label: '学籍状态' }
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