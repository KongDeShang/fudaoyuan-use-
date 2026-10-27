/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 班级花名册档案包。
 *
 * 这里只负责把数据变成“要写进 ZIP 的条目”，不负责弹保存框、不直接下载：
 * ZIP 容器与原子写由主进程复用 `src/main/zip.js`，避免全项目出现第二套 ZIP。
 *
 * 三条必须守住的规则：
 *   ① 照片统一走 `getStudentPhoto(student)`：刚换的新图可能还在 student.photo，
 *      ���不在独立桶里；
 *   ② 文件名先过 `safeFilename`，再处理重名；
 *   ③ 演示模式先打码且不导出照片 —— 图片本身没法用文字打码。
 */
import { toDateStr } from './dates'
import { demoModeOn, maskDeepForDemo } from './demoMask'
import { isPsychCrisis } from './psych'
import { getStudentPhoto } from './studentProfile'
import { safeFilename } from './studentExport'
import {
  ARCHIVE_RECORD_OPTIONS,
  DEFAULT_ARCHIVE_RECORD_KEYS,
  buildArchiveRecordSheets
} from './classArchiveSheets'

/** 标准花名册列。所有值都以字符串写入，避免学号被当成数字。 */
export const STANDARD_COLUMNS = [
  { key: 'studentNo', label: '学号', value: (/** @type {any} */ s) => s.studentNo },
  { key: 'name', label: '姓名', value: (/** @type {any} */ s) => s.name },
  { key: 'gender', label: '性别', value: (/** @type {any} */ s) => s.gender },
  { key: 'class', label: '班级', value: (/** @type {any} */ s) => s.class },
  { key: 'major', label: '专业', value: (/** @type {any} */ s) => s.major },
  { key: 'grade', label: '年级', value: (/** @type {any} */ s) => s.grade },
  { key: 'politicalStatus', label: '政治面貌', value: (/** @type {any} */ s) => s.politicalStatus },
  { key: 'nation', label: '民族', value: (/** @type {any} */ s) => s.nation },
  { key: 'birthday', label: '出生日期', value: (/** @type {any} */ s) => s.birthday },
  { key: 'phone', label: '手机号', value: (/** @type {any} */ s) => s.phone },
  { key: 'email', label: '邮箱', value: (/** @type {any} */ s) => s.email },
  { key: 'dormBuilding', label: '宿舍楼', value: (/** @type {any} */ s) => s.dormBuilding },
  { key: 'dormRoom', label: '宿舍号', value: (/** @type {any} */ s) => s.dormRoom },
  { key: 'status', label: '学籍状态', value: (/** @type {any} */ s) => s.status }
]

/** 只有明确勾选才进入花名册的敏感列。 */
export const SENSITIVE_COLUMNS = [
  { key: 'idCard', label: '身份证号', value: (/** @type {any} */ s) => s.idCard || s.id_card },
  { key: 'homeAddr', label: '家庭住址', value: (/** @type {any} */ s) => s.homeAddr || s.home_addr },
  { key: 'parentName', label: '家长姓名', value: (/** @type {any} */ s) => s.parentName },
  { key: 'parentPhone', label: '家长电话', value: (/** @type {any} */ s) => s.parentPhone },
  { key: 'emergencyContact', label: '紧急联系人', value: (/** @type {any} */ s) => s.emergencyContact },
  { key: 'emergencyPhone', label: '紧急联系电话', value: (/** @type {any} */ s) => s.emergencyPhone }
]

/**
 * 从演示/真实 data URL 解出可写进 ZIP 的字节。
 * @param {any} dataUrl
 */
export function parsePhotoDataUrl(dataUrl) {
  const raw = String(dataUrl || '').trim()
  if (!raw) return { ok: false, error: '没有照片数据' }
  const m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/i.exec(raw)
  if (!m) return { ok: false, error: '照片不是 data URL' }
  const mime = String(m[1] || '').toLowerCase()
  const ext = ({
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg'
  })[mime]
  if (!ext) return { ok: false, error: `不支持的图片格式：${mime || '未知'}` }

  let bytes
  try {
    if (m[2]) {
      const bin = globalThis.atob(String(m[3] || '').replace(/\s+/g, ''))
      bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    } else {
      const decoded = decodeURIComponent(String(m[3] || ''))
      bytes = new TextEncoder().encode(decoded)
    }
  } catch (_) {
    return { ok: false, error: '照片数据已损坏，无法解码' }
  }
  if (!bytes.length) return { ok: false, error: '照片内容为空' }
  if (bytes.length > 20 * 1024 * 1024) return { ok: false, error: '单张照片超过 20MB' }
  return { ok: true, bytes, ext, mime }
}

/**
 * 重点关注口径：focus 有记录，或 psych 为危机。与班级卡片/统计保持一致。
 * @param {any} store
 */
export function buildFocusKeySet(store) {
  const ids = new Set()
  const names = new Set()
  for (const f of store?.focus || []) {
    if (f?.studentId) ids.add(String(f.studentId))
    if (f?.studentName) names.add(String(f.studentName))
  }
  for (const p of store?.psych || []) {
    if (!isPsychCrisis(p)) continue
    if (p?.studentId) ids.add(String(p.studentId))
    if (p?.studentName) names.add(String(p.studentName))
  }
  return { ids, names }
}

/**
 * @param {any} student
 * @param {any} focusKeys
 */
function isFocusStudent(student, focusKeys) {
  return !!(student && (
    (student.id && focusKeys.ids.has(String(student.id))) ||
    (student.name && focusKeys.names.has(String(student.name)))
  ))
}

/**
 * @param {any} used
 * @param {any} base
 * @param {any} ext
 */
function uniqueEntryName(used, base, ext) {
  let name = `${base}.${ext}`
  let i = 2
  while (used.has(name)) name = `${base}-${i++}.${ext}`
  used.add(name)
  return name
}

/**
 * 收集照片。返回按学生 id 索引的状态，供花名册“有/无/坏照片”列使用。
 *
 * @param {any[]} students
 * @param {{getPhoto?:Function, demoMode?:boolean, onProgress?:(percent:number, stage:string)=>void}} [opts]
 */
export function collectArchivePhotos(students, {
  getPhoto = getStudentPhoto,
  demoMode = false,
  onProgress = () => {}
} = {}) {
  /** @type {any[]} */
  const entries = []
  const statusById = new Map()
  /** @type {any[]} */
  const safeNames = []
  /** @type {any[]} */
  const badNames = []
  const used = new Set()
  const list = Array.isArray(students) ? students : []

  list.forEach((s, i) => {
    if (!s) return
    if (demoMode) {
      statusById.set(s.id, '演示模式不导出')
      return
    }

    let dataUrl
    try {
      dataUrl = getPhoto(s) || ''
    } catch (error) {
      statusById.set(s.id, '坏照片')
      badNames.push(s.name || s.studentNo || s.id || '未知学生')
      return
    }
    if (!dataUrl) {
      statusById.set(s.id, '无')
      return
    }
    const parsed = parsePhotoDataUrl(dataUrl)
    if (!parsed.ok) {
      statusById.set(s.id, '坏照片')
      badNames.push(s.name || s.studentNo || s.id || '未知学生')
      return
    }

    const noId = String(s.studentNo || '').trim()
    const base = safeFilename(
      `${noId || `student-${s.id || i + 1}`}-${s.name || '学生'}`,
      `student-${s.id || i + 1}`
    )
    const entryName = `照片/${uniqueEntryName(used, base, parsed.ext)}`
    entries.push({ name: entryName, data: parsed.bytes })
    statusById.set(s.id, '有')
    safeNames.push(s.name || s.studentNo || s.id || '未知学生')
    onProgress(5 + Math.round(((i + 1) / Math.max(1, list.length)) * 45), '读取学生照片')
  })

  return { entries, statusById, safeNames, badNames }
}

/** @param {any} v */
function cellText(v) {
  return String(v == null ? '' : v)
}

/**
 * @param {any[]} students
 * @param {{includeSensitive:any, focusKeys:any, photoStatus:any}} opts
 */
function rosterRows(students, {
  includeSensitive,
  focusKeys,
  photoStatus
}) {
  const cols = includeSensitive
    ? [...STANDARD_COLUMNS, ...SENSITIVE_COLUMNS]
    : STANDARD_COLUMNS
  const rows = [cols.map(c => c.label).concat(['重点关注', '照片', '备注'])]
  for (const student of students) {
    const base = cols.map(c => cellText(c.value(student)))
    rows.push([
      ...base,
      isFocusStudent(student, focusKeys) ? '是' : '否',
      photoStatus.get(student.id) || '无',
      cellText(student.notes)
    ])
  }
  return rows
}

/**
 * @param {{className:any, students:any[], settings:any, classInfo:any, photoStatus:any,
 *   focusKeys:any, includeSensitive:any, demoMode:any, now:any, appVersion:any}} o
 */
function statsRows({ className, students, settings, classInfo, photoStatus, focusKeys, includeSensitive, demoMode, now, appVersion }) {
  const photos = [...photoStatus.values()]
  const withPhoto = photos.filter(v => v === '有').length
  const badPhoto = photos.filter(v => v === '坏照片').length
  const noPhoto = Math.max(0, students.length - withPhoto - badPhoto)
  return [
    ['项目', '值'],
    ['班级', className],
    ['当前学期', settings?.semesterLabel || ''],
    ['班主任', classInfo?.headTeacher || ''],
    ['学生人数', String(students.length)],
    ['男生', String(students.filter(s => s.gender === '男').length)],
    ['女生', String(students.filter(s => s.gender === '女').length)],
    ['重点关注', String(students.filter(s => isFocusStudent(s, focusKeys)).length)],
    ['有照片', String(withPhoto)],
    ['无照片', String(noPhoto)],
    ['坏照片', String(badPhoto)],
    ['导出时间', now.toLocaleString('zh-CN')],
    ['导出人', settings?.userName || ''],
    ['应用版本', appVersion || ''],
    ['包含敏感字段', includeSensitive ? '是' : '否'],
    ['演示模式', demoMode ? '是（照片不导出）' : '否'],
    ['数据来源', '辅导员工作平台本机学生档案']
  ]
}

/**
 * @param {{className:any, students:any[], photoResult:any, includeSensitive:any,
 *   demoMode:any, now:any, appVersion:any, settings:any, recordResult:any}} o
 */
function buildManifest({
  className, students, photoResult, includeSensitive, demoMode, now, appVersion, settings, recordResult
}) {
  const safe = photoResult.safeNames
  const bad = photoResult.badNames
  const lines = [
    '班级花名册档案包',
    `应用版本：${appVersion || '未知'}`,
    `导出时间：${now.toLocaleString('zh-CN')}`,
    `班级：${className}（${students.length} 人）`,
    `当前学期：${settings?.semesterLabel || '未设置'}`,
    `敏感字段：${includeSensitive ? '已包含' : '未包含'}`,
    ''
  ]
  if (demoMode) {
    lines.push('演示模式：花名册字段已打码，照片不导出。')
    lines.push('')
  } else {
    lines.push(`照片：${safe.length} 张已放入“照片”目录。`)
    if (!safe.length) lines.push('本班当前没有可用照片。')
    const noPhoto = students
      .filter(s => (photoResult.statusById.get(s.id) || '无') === '无')
      .map(s => s.name || s.studentNo || s.id || '未知学生')
    if (noPhoto.length) lines.push(`无照片（未导出）：${noPhoto.join('、')}`)
    if (bad.length) lines.push(`坏照片（未导出）：${bad.join('、')}`)
    lines.push('')
  }
  lines.push('照片文件名规则：学号-姓名.扩展名；没有学号时使用 student-学生ID。')
  lines.push('花名册中的“照片”列说明该学生是否成功放入照片文件。')
  lines.push('')
  lines.push('记录集合：')
  const optionByKey = new Map(ARCHIVE_RECORD_OPTIONS.map(option => [option.key, option]))
  const included = recordResult?.includedKeys || []
  if (included.length) {
    for (const key of included) {
      const option = optionByKey.get(key)
      const row = recordResult.stats.records[key]
      const truncated = row?.truncated ? `，已截断 ${row.truncated} 行` : ''
      lines.push(`- ${option?.label || key}：${row?.rows || 0} 行${truncated}`)
    }
  } else {
    lines.push('- 未选择记录集合')
  }
  if (recordResult?.notSelectedKeys?.length) {
    const names = recordResult.notSelectedKeys.map((/** @type {any} */ key) => optionByKey.get(key)?.label || key)
    lines.push(`未选择的记录：${names.join('、')}`)
  }
  if (recordResult?.stats) {
    const s = recordResult.stats
    if (s.unmatched) lines.push(`未匹配学生：${s.unmatched} 条（记录标明本班，但花名册中找不到对应学生；已列在各表末尾）`)
    if (s.ambiguous) lines.push(`同名歧义：${s.ambiguous} 条未导出，避免把记录归到错误学生`)
    if (s.excludedOtherClass) lines.push(`其他班记录：${s.excludedOtherClass} 条未导出`)
    if (s.excludedUnattributed) lines.push(`无法确认班级：${s.excludedUnattributed} 条未导出`)
  }
  lines.push('')
  lines.push('本文件含学生个人信息，请按学校数据管理规定保管。')
  return lines.join('\r\n')
}

/**
 * @param {any} module
 * @param {any[]} rows
 * @param {any} stats
 */
function makeWorkbook(module, rows, stats) {
  const XLSX = module?.utils ? module : module?.default
  if (!XLSX?.utils) throw new Error('表格组件没有加载成功')
  const wb = XLSX.utils.book_new()
  const roster = XLSX.utils.aoa_to_sheet(rows)
  // 所有单元格都按文本写入：学号、身份证号、电话都不能走数字格式。
  for (const key of Object.keys(roster)) {
    if (key.startsWith('!')) continue
    const cell = roster[key]
    if (!cell || cell.v == null) continue
    cell.t = 's'
    cell.v = String(cell.v)
    delete cell.f
  }
  roster['!cols'] = rows[0].map((/** @type {any} */ label) => ({ wch: Math.max(10, String(label).length * 2 + 2) }))
  XLSX.utils.book_append_sheet(wb, roster, '花名册')

  const statSheet = XLSX.utils.aoa_to_sheet(stats)
  statSheet['!cols'] = [{ wch: 18 }, { wch: 42 }]
  XLSX.utils.book_append_sheet(wb, statSheet, '班级统计')
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
}

/**
 * 生成完整的 ZIP 条目（不负责保存）。
 *
 * @param {{
 *   store: any,
 *   className: string,
 *   includeSensitive?: boolean,
 *   recordKeys?: string[],
 *   maxRecordRows?: number,
 *   appVersion?: string,
 *   now?: Date,
 *   loadXlsx?: () => Promise<any>,
 *   getPhoto?: (student: object) => string,
 *   onProgress?: (percent: number, stage: string) => void
 * }} input
 */
export async function buildClassArchive({
  store,
  className,
  includeSensitive = false,
  recordKeys = DEFAULT_ARCHIVE_RECORD_KEYS,
  maxRecordRows,
  appVersion = '',
  now = new Date(),
  loadXlsx = () => import('xlsx'),
  getPhoto = getStudentPhoto,
  onProgress = () => {}
}) {
  const name = String(className || '').trim()
  if (!name) return { ok: false, error: '请选择班级' }
  const students = (store?.students || [])
    .filter((/** @type {any} */ s) => s && s.class === name)
    .sort((/** @type {any} */ a, /** @type {any} */ b) => String(a.studentNo || '').localeCompare(String(b.studentNo || ''), 'zh-CN', { numeric: true }))
  if (!students.length) return { ok: false, error: '该班暂无学生' }

  const demoMode = demoModeOn(store?.settings)
  const focusKeys = buildFocusKeySet(store)
  const photoResult = collectArchivePhotos(students, { getPhoto, demoMode, onProgress })
  onProgress(58, '生成花名册')

  const maskedStudents = demoMode ? maskDeepForDemo(students) : students
  const classInfo = store?.settings?.classInfo?.[name] || {}
  const stats = statsRows({
    className: name,
    students,
    settings: store?.settings,
    classInfo,
    photoStatus: photoResult.statusById,
    focusKeys,
    includeSensitive,
    demoMode,
    now,
    appVersion
  })
  const rows = rosterRows(maskedStudents, {
    includeSensitive,
    focusKeys,
    photoStatus: photoResult.statusById
  })

  const XLSX = await loadXlsx()
  const xlsxBytes = makeWorkbook(XLSX, rows, stats)
  const recordResult = await buildArchiveRecordSheets({
    store,
    className: name,
    recordKeys,
    maxRows: maxRecordRows,
    XLSX,
    demoMode,
    onProgress
  })
  onProgress(85, '生成说明文件')

  const manifest = buildManifest({
    className: name,
    students,
    photoResult,
    includeSensitive,
    demoMode,
    now,
    appVersion,
    settings: store?.settings,
    recordResult
  })
  const entries = [
    { name: '花名册.xlsx', data: new Uint8Array(xlsxBytes) },
    ...recordResult.entries,
    ...photoResult.entries,
    { name: '说明.txt', data: `\uFEFF${manifest}` }
  ]
  onProgress(88, '准备打包')

  return {
    ok: true,
    fileName: `班级花名册-${safeFilename(name, 'class')}-${toDateStr(now)}.zip`,
    entries,
    summary: {
      students: students.length,
      photos: photoResult.entries.length,
      badPhotos: photoResult.badNames.length,
      demoMode,
      includeSensitive,
      records: recordResult.stats.records,
      recordIssues: {
        unmatched: recordResult.stats.unmatched,
        ambiguous: recordResult.stats.ambiguous,
        excludedOtherClass: recordResult.stats.excludedOtherClass,
        excludedUnattributed: recordResult.stats.excludedUnattributed,
        truncated: recordResult.stats.truncated
      }
    }
  }
}
