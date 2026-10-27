/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { attEndDate, attReason, attStartDate, attType } from './attendanceFields'
import { DEMO_MASK, demoModeOn, maskNameForDemo, maskStudentNoForDemo } from './demoMask'
import { psychLevelLabel } from './psych'

export const MAX_RECORD_ROWS = 10000

export const ARCHIVE_RECORD_OPTIONS = [
  { key: 'scores', label: '成绩记录', file: '成绩记录.xlsx' },
  { key: 'attendance', label: '考勤与离校', file: '考勤与离校.xlsx' },
  { key: 'honor', label: '荣誉奖励', file: '荣誉奖励.xlsx' },
  { key: 'talks', label: '谈话记录', file: '谈话记录.xlsx' },
  { key: 'discipline', label: '处分记录', file: '处分记录.xlsx' },
  { key: 'finance', label: '资助记录', file: '资助记录.xlsx' },
  { key: 'psych', label: '心理关怀', file: '心理关怀.xlsx' }
]

export const DEFAULT_ARCHIVE_RECORD_KEYS = ARCHIVE_RECORD_OPTIONS
  .map(option => option.key)

const OPTION_BY_KEY = new Map(ARCHIVE_RECORD_OPTIONS.map(option => [option.key, option]))
const HEADERS = ['归属', '学号', '姓名']

/** @param {any} value */
function text(value) {
  return String(value == null ? '' : value).trim()
}

/** @param {any} record */
function pick(record, /** @type {any[]} */ ...keys) {
  for (const key of keys) {
    const value = record?.[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return ''
}

/** @param {any} record */
function dateOf(record, /** @type {any[]} */ ...keys) {
  return text(pick(record, ...keys)).slice(0, 10)
}

/** @param {any} value */
function yesNo(value) {
  return value === true ? '是' : (value === false ? '否' : '')
}

/** @param {any} record */
function explicitClassName(record) {
  return text(pick(record, 'className', 'class_name', 'studentClass', 'class'))
}

/** @param {any} record */
function baseIdentity(record) {
  return {
    id: text(pick(record, 'studentId', 'student_id')),
    studentNo: text(pick(record, 'studentNo', 'student_no')),
    name: text(pick(record, 'studentName', 'student_name'))
  }
}

/**
 * @param {any} store
 * @param {any} className
 */
function makeOwnerResolver(store, className) {
  const byId = new Map()
  const byNo = new Map()
  const byName = new Map()
  for (const student of store?.students || []) {
    if (!student) continue
    if (student.id) byId.set(String(student.id), student)
    if (student.studentNo) byNo.set(String(student.studentNo), student)
    const name = text(student.name)
    if (!name) continue
    if (!byName.has(name)) byName.set(name, [])
    byName.get(name).push(student)
  }

  return function resolve(/** @type {any} */ record) {
    const identity = baseIdentity(record)
    if (identity.id && byId.has(identity.id)) {
      const student = byId.get(identity.id)
      return student.class === className
        ? { status: 'matched', student }
        : { status: 'other-class', student }
    }
    if (identity.studentNo && byNo.has(identity.studentNo)) {
      const student = byNo.get(identity.studentNo)
      return student.class === className
        ? { status: 'matched', student }
        : { status: 'other-class', student }
    }

    const candidates = identity.name ? (byName.get(identity.name) || []) : []
    if (candidates.length === 1) {
      const student = candidates[0]
      return student.class === className
        ? { status: 'matched', student }
        : { status: 'other-class', student }
    }
    if (candidates.length > 1) {
      const sameClass = candidates.filter((/** @type {any} */ student) => student.class === className)
      if (explicitClassName(record) === className && sameClass.length === 1) {
        return { status: 'matched', student: sameClass[0] }
      }
      return { status: 'ambiguous' }
    }

    if (explicitClassName(record) === className) {
      return { status: 'unmatched', student: null }
    }
    return { status: 'unattributed' }
  }
}

/**
 * @param {any} owner
 * @param {any} record
 * @param {any} demoMode
 */
function identityCells(owner, record, demoMode) {
  const status = owner.status === 'matched' ? '已匹配' : '未匹配学生'
  const no = owner.student?.studentNo || baseIdentity(record).studentNo || ''
  const name = owner.student?.name || baseIdentity(record).name || ''
  return [
    status,
    demoMode ? maskStudentNoForDemo(no) : no,
    demoMode ? maskNameForDemo(name) : name
  ]
}

/**
 * @param {any} value
 * @param {any} demoMode
 */
function privateText(value, demoMode) {
  if (value === '' || value == null) return ''
  return demoMode ? DEMO_MASK : text(value)
}

/** @type {Record<string, (record: any, owner: any, demoMode: any) => any[]>} */
const SOURCE_ROWS = {
  scores(record, owner, demoMode) {
    return [
      ...identityCells(owner, record, demoMode),
      text(pick(record, 'term', 'semester')),
      text(pick(record, 'subject', 'course', 'courseName')),
      text(pick(record, 'examName', 'exam')),
      text(pick(record, 'usualScore')),
      text(pick(record, 'finalScore')),
      text(record.score),
      text(pick(record, 'fullScore', 'full_score')) || '100',
      text(pick(record, 'credit', 'credits')),
      dateOf(record, 'date', 'examDate')
    ]
  },
  talks(record, owner, demoMode) {
    return [
      ...identityCells(owner, record, demoMode),
      dateOf(record, 'date'),
      text(pick(record, 'way', 'type')),
      text(record.topic),
      privateText(pick(record, 'content', 'summary'), demoMode),
      privateText(pick(record, 'assessment'), demoMode),
      privateText(pick(record, 'measures'), demoMode),
      yesNo(record.followUp),
      dateOf(record, 'followUpDate')
    ]
  },
  attendance(record, owner, demoMode) {
    return [
      ...identityCells(owner, record, demoMode),
      '考勤',
      attType(record),
      attStartDate(record),
      attEndDate(record),
      text(pick(record, 'course')),
      privateText(attReason(record), demoMode)
    ]
  },
  leave(record, owner, demoMode) {
    return [
      ...identityCells(owner, record, demoMode),
      '离校',
      text(record.status),
      dateOf(record, 'leaveDate', 'startDate', 'date'),
      dateOf(record, 'returnDate', 'endDate'),
      text(record.destination),
      privateText(pick(record, 'reason', 'notes'), demoMode)
    ]
  },
  honor(record, owner, demoMode) {
    return [
      ...identityCells(owner, record, demoMode),
      dateOf(record, 'date'),
      text(pick(record, 'term', 'semester')),
      text(pick(record, 'title', 'name')),
      text(pick(record, 'type', 'category')),
      text(record.level),
      text(record.issuer),
      privateText(record.notes, demoMode)
    ]
  },
  discipline(record, owner, demoMode) {
    return [
      ...identityCells(owner, record, demoMode),
      dateOf(record, 'date'),
      text(record.type),
      text(record.reportStatus),
      privateText(record.reason, demoMode),
      privateText(record.description, demoMode),
      privateText(record.measures, demoMode),
      text(record.status)
    ]
  },
  finance(record, owner, demoMode) {
    return [
      ...identityCells(owner, record, demoMode),
      dateOf(record, 'date'),
      text(pick(record, 'term', 'semester')),
      text(record.type),
      text(record.level),
      text(record.basis),
      text(record.amount),
      text(record.status),
      privateText(record.reason, demoMode),
      privateText(record.notes, demoMode)
    ]
  },
  psych(record, owner, demoMode) {
    return [
      ...identityCells(owner, record, demoMode),
      dateOf(record, 'date'),
      text(record.scale),
      text(record.score),
      psychLevelLabel(record),
      privateText(record.assessment, demoMode),
      privateText(record.intervention, demoMode),
      yesNo(record.relieved),
      privateText(record.notes, demoMode)
    ]
  }
}

const SHEET_DEFINITIONS = {
  scores: {
    headers: [...HEADERS, '学期', '课程', '考试', '平时分', '期末分', '总评', '满分', '学分', '日期'],
    sources: [{ collection: 'scores', row: SOURCE_ROWS.scores }]
  },
  attendance: {
    headers: [...HEADERS, '记录类别', '类型/状态', '开始日期', '结束日期', '课程/去向', '说明'],
    sources: [
      { collection: 'attendance', row: SOURCE_ROWS.attendance },
      { collection: 'leave', row: SOURCE_ROWS.leave }
    ]
  },
  honor: {
    headers: [...HEADERS, '日期', '学期', '奖项', '类型', '级别', '颁发单位', '备注'],
    sources: [{ collection: 'honor', row: SOURCE_ROWS.honor }]
  },
  talks: {
    headers: [...HEADERS, '日期', '方式', '主题', '内容', '研判', '措施', '需回访', '回访日期'],
    sources: [{ collection: 'talks', row: SOURCE_ROWS.talks }]
  },
  discipline: {
    headers: [...HEADERS, '日期', '处分类型', '改过报告', '原因', '描述', '教育措施', '状态'],
    sources: [{ collection: 'discipline', row: SOURCE_ROWS.discipline }]
  },
  finance: {
    headers: [...HEADERS, '日期', '学期', '资助类型', '等级', '认定依据', '金额', '状态', '原因', '备注'],
    sources: [{ collection: 'finance', row: SOURCE_ROWS.finance }]
  },
  psych: {
    headers: [...HEADERS, '日期', '量表', '得分', '风险等级', '评估', '干预措施', '已缓解', '备注'],
    sources: [{ collection: 'psych', row: SOURCE_ROWS.psych }]
  }
}

/**
 * @param {any} a
 * @param {any} b
 */
function rowSort(a, b) {
  if (a.status !== b.status) return a.status === 'matched' ? -1 : 1
  const no = String(a.studentNo || '').localeCompare(String(b.studentNo || ''), 'zh-CN', { numeric: true })
  if (no) return no
  return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN')
}

/**
 * @param {any} XLSX
 * @param {any} sheetName
 * @param {any} rows
 */
function writeRecordWorkbook(XLSX, sheetName, rows) {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(rows)
  for (const key of Object.keys(ws)) {
    if (key.startsWith('!')) continue
    const cell = ws[key]
    if (!cell || cell.v == null) continue
    // 全部存成文本：学号不丢前导零，用户内容也不得被 Excel 当成公式执行。
    cell.t = 's'
    cell.v = String(cell.v)
    delete cell.f
  }
  ws['!cols'] = rows[0].map((/** @type {any} */ label) => ({ wch: Math.max(9, String(label).length * 2 + 2) }))
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }))
}

/**
 * 生成档案包里的记录表。只有能可靠归属到本班的记录会进入表格；
 * “未匹配学生”只接收明确标注本班、但花名册里查不到的记录。
 * @param {{store:any, className:string, recordKeys?:string[],
 *   maxRows?:number, XLSX:any, demoMode?:boolean|null,
 *   onProgress?:(percent:number, stage:string)=>void}} input
 */
export async function buildArchiveRecordSheets({
  store,
  className,
  recordKeys = DEFAULT_ARCHIVE_RECORD_KEYS,
  maxRows = MAX_RECORD_ROWS,
  XLSX,
  demoMode = null,
  onProgress = () => {}
}) {
  if (!XLSX?.utils) throw new Error('表格组件没有加载成功')
  const masked = demoMode == null ? demoModeOn(store?.settings) : !!demoMode
  const target = text(className)
  const requested = [...new Set((Array.isArray(recordKeys) ? recordKeys : []).map(String))]
  const includedKeys = requested.filter(key => OPTION_BY_KEY.has(key))
  const notSelectedKeys = ARCHIVE_RECORD_OPTIONS
    .map(option => option.key)
    .filter(key => !requested.includes(key))
  const resolveOwner = makeOwnerResolver(store, target)
  const stats = /** @type {{records: Record<string, any>, excludedOtherClass: number, excludedUnattributed: number, ambiguous: number, unmatched: number, truncated: number}} */ ({
    records: {},
    excludedOtherClass: 0,
    excludedUnattributed: 0,
    ambiguous: 0,
    unmatched: 0,
    truncated: 0
  })
  const entries = []

  for (let optionIndex = 0; optionIndex < includedKeys.length; optionIndex++) {
    const key = includedKeys[optionIndex]
    const option = OPTION_BY_KEY.get(key)
    const definition = (/** @type {Record<string, any>} */ (SHEET_DEFINITIONS))[key]
    if (!option || !definition) continue
    const dataRows = []
    for (const source of definition.sources) {
      for (const record of store?.[source.collection] || []) {
        const owner = resolveOwner(record)
        if (owner.status === 'other-class') { stats.excludedOtherClass++; continue }
        if (owner.status === 'unattributed') { stats.excludedUnattributed++; continue }
        if (owner.status === 'ambiguous') { stats.ambiguous++; continue }
        if (owner.status === 'unmatched') stats.unmatched++
        dataRows.push({
          status: owner.status,
          studentNo: owner.student?.studentNo || baseIdentity(record).studentNo || '',
          name: owner.student?.name || baseIdentity(record).name || '',
          cells: source.row(record, owner, masked)
        })
      }
    }
    dataRows.sort(rowSort)
    const limited = dataRows.slice(0, Math.max(0, Number(maxRows) || MAX_RECORD_ROWS))
    const truncated = Math.max(0, dataRows.length - limited.length)
    stats.truncated += truncated
    stats.records[key] = {
      rows: limited.length,
      total: dataRows.length,
      truncated,
      matched: limited.filter(row => row.status === 'matched').length,
      unmatched: limited.filter(row => row.status === 'unmatched').length
    }
    entries.push({
      name: `记录/${option.file}`,
      data: writeRecordWorkbook(XLSX, option.label, [
        definition.headers,
        ...limited.map(row => row.cells)
      ])
    })
    onProgress(60 + Math.round(((optionIndex + 1) / Math.max(1, includedKeys.length)) * 22), `生成${option.label}`)
    // 让出一次事件循环，低端机器生成 7 张万行表时进度条仍能重绘。
    await new Promise(resolve => setTimeout(resolve, 0))
  }

  return {
    entries,
    includedKeys,
    notSelectedKeys,
    stats
  }
}
