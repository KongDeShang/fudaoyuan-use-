/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 数据质量中心。
 *
 * 与 `ai/dataHealth.js` 的分工：
 *   · dataHealth 回答「缺什么」，是 AI 问答与通知中心用的报告；
 *   · 本文件回答「哪里可能出错、影响谁、能不能安全修」，给数据质量页用。
 *
 * 首版只做**确定性检查**与**非破坏性修复**：
 *   · 重复学生、字段缺失、班级名写法、格式异常、无主记录、重名、自定义字段冲突；
 *   · 能安全修的是「补关联」「统一班级名写法」「规范民族/年级写法」；
 *   · 合并学生、删除记录、覆盖字段一律不在首版自动执行，只展示并定位。
 */

import { auditStudentRelations, backfillStudentIds } from './studentDataHealth'
import { customFieldsOf } from './studentCustomFields'
import { normalizeNation, normalizeGrade, isStandardNation, isStandardGrade } from './normalize/dict'
import { courseWeightErrors } from './courseModel'
import { cadreWorkspaceClassName } from './workspaceContext'

/** @typedef {'high'|'medium'|'low'} QualitySeverity */
/** @typedef {{ label:string, detail?:string, route?:string, query?:Record<string,string> }} QualityExample */
/** @typedef {{ from:string, to:string }} ClassRename */
/** @typedef {{ key:string, label:string, category:string, severity:QualitySeverity, count:number, unit:string, impact:string, detail:string, examples:QualityExample[], fixKey?:string, fixes?:ClassRename[], manual?:boolean }} QualityIssue */
/** @typedef {{ ok:boolean, changed:number, changes:Array<Record<string, any>>, reason?:string }} QualityFixResult */

/** @type {Record<string, string>} */
const COLLECTION_LABELS = {
  talks: '谈心谈话',
  attendance: '考勤',
  focus: '重点学生',
  psych: '心理摸排',
  warnhelp: '学业预警',
  pcontact: '家长联系',
  discipline: '记过处分',
  honor: '评优榜样',
  finance: '家庭困难',
  compAwards: '竞赛获奖',
  compWorks: '科创成果',
  party: '党团发展',
  org: '班团组织',
  graduate: '毕业去向',
  safety: '安全事件',
  leave: '假期动向',
  stay: '校外住宿',
  courses: '课程',
  scores: '成绩',
  zongce: '综测'
}

/** @type {Record<string, string>} */
const COLLECTION_ROUTES = {
  talks: '/talks',
  attendance: '/attendance',
  focus: '/focus',
  psych: '/psych',
  warnhelp: '/warnhelp',
  pcontact: '/pcontact',
  discipline: '/discipline',
  honor: '/honor',
  finance: '/finance',
  compAwards: '/comp',
  compWorks: '/comp',
  party: '/party',
  org: '/org',
  graduate: '/graduate',
  safety: '/safety',
  leave: '/leave',
  stay: '/stay',
  courses: '/scores',
  scores: '/scores',
  zongce: '/scores'
}

/** 记录集合 → 人类可读名称（日志与修复清单共用）。 */
/** @param {any} key */
export function collectionLabel(key) {
  return COLLECTION_LABELS[key] || String(key || '')
}

export const SEVERITY_LABELS = {
  high: '高',
  medium: '中',
  low: '低'
}

/** @type {Record<string, number>} */
const CN_DIGITS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/** @param {any} text */
function cnNumber(text) {
  if (CN_DIGITS[text]) return CN_DIGITS[text]
  if (text.length === 2 && text[0] === '十' && CN_DIGITS[text[1]]) return 10 + CN_DIGITS[text[1]]
  if (text.length === 2 && text[1] === '十' && CN_DIGITS[text[0]]) return CN_DIGITS[text[0]] * 10
  if (text.length === 3 && text[1] === '十' && CN_DIGITS[text[0]] && CN_DIGITS[text[2]]) {
    return CN_DIGITS[text[0]] * 10 + CN_DIGITS[text[2]]
  }
  return 0
}

/**
 * 班级名的**展示归一**：只处理无歧义差异（空格、全角数字、中文班号、括号）。
 * 不猜专业简称，也不改「未分班」。
 */
/** @param {any} raw */
export function normalizeClassName(raw) {
  let text = String(raw ?? '').trim()
  if (!text) return ''
  text = text.replace(/[\s\u3000]+/g, '')
  text = text.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
  text = text.replace(/[（(]/g, '(').replace(/[）)]/g, ')')
  text = text.replace(/第?([一二三四五六七八九十]+)班$/, (_, cn) => {
    const n = cnNumber(cn)
    return n ? `${n}班` : `${cn}班`
  })
  return text
}

/** @param {any} student */
function studentExample(student) {
  return {
    label: `${student?.name || '未填姓名'}（${student?.class || '未分班'}）`,
    detail: student?.studentNo ? `学号 ${student.studentNo}` : '无学号',
    route: '/students',
    query: student?.id ? { profile: String(student.id) } : {}
  }
}

/**
 * @param {any} collection
 * @param {any} record
 */
function recordExample(collection, record) {
  return {
    label: `${COLLECTION_LABELS[collection] || collection} · ${record?.name || record?.studentName || '未填姓名'}`,
    detail: record?.id ? `记录 ${record.id}` : '',
    route: COLLECTION_ROUTES[collection] || '/students',
    query: {
      ...(record?.name ? { student: String(record.name) } : {}),
      ...(record?.id ? { focus: String(record.id) } : {})
    }
  }
}

/**
 * @param {any} key
 * @param {any} label
 * @param {any} severity
 * @param {any} students
 * @param {any} detail
 */
function missingIssue(key, label, severity, students, detail) {
  return {
    key,
    label,
    category: '字段缺失',
    severity,
    count: students.length,
    unit: '人',
    impact: `${students.length} 名学生`,
    detail,
    examples: students.slice(0, 3).map(studentExample),
    manual: true
  }
}

/**
 * @param {any} list
 * @param {any} keyOf
 */
function groupBy(list, keyOf) {
  const map = new Map()
  for (const item of list || []) {
    const key = keyOf(item)
    if (!key) continue
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(item)
  }
  return map
}

/** 把一组重复学生变成一条可定位的问题。 */
/**
 * @param {any} key
 * @param {any} label
 * @param {any} groups
 * @param {any} detail
 */
function duplicateIssue(key, label, groups, detail) {
  const examples = []
  let affected = 0
  for (const [groupKey, list] of groups) {
    affected += list.length
    examples.push({
      label: `${label}：${groupKey}`,
      detail: list.map((/** @type {any} */ s) => `${s.name || '未填姓名'}（${s.class || '未分班'}）`).join('、'),
      route: '/students',
      query: list[0]?.id ? { profile: String(list[0].id) } : {}
    })
  }
  return {
    key,
    label,
    category: '重复与串档',
    severity: 'high',
    count: groups.size,
    unit: '组',
    impact: `${affected} 名学生`,
    detail,
    examples: examples.slice(0, 3),
    manual: true
  }
}

/**
 * 全量质量检查。
 * @param {Record<string, any>} store
 * @returns {{ issues: QualityIssue[], summary: { total:number, high:number, medium:number, low:number, affected:number } }}
 */
export function analyzeDataQuality(store) {
  const src = store || {}
  const students = /** @type {any[]} */ (Array.isArray(src.students) ? src.students : [])
  /** @type {any[]} */
  const issues = []

  // 1) 重复学生
  const byNo = groupBy(students, (/** @type {any} */ s) => String(s?.studentNo || '').trim())
  const dupNo = new Map([...byNo].filter(([, list]) => list.length > 1))
  if (dupNo.size) {
    issues.push(duplicateIssue(
      'duplicate-student-no',
      '学号重复',
      dupNo,
      '同一个学号对应多名学生。成绩、考勤、谈话等记录会按学号认人，重复会让记录落到错误的人名下。'
    ))
  }
  const byNameClass = groupBy(students, (/** @type {any} */ s) => {
    const name = String(s?.name || '').trim()
    const cls = String(s?.class || '').trim()
    return name ? `${name} · ${cls || '未分班'}` : ''
  })
  const dupNameClass = new Map([...byNameClass].filter(([, list]) => list.length > 1))
  if (dupNameClass.size) {
    issues.push(duplicateIssue(
      'duplicate-name-class',
      '同名同班重复',
      dupNameClass,
      '姓名与班级完全相同。可能是重复导入，也可能是同名同班的两名学生，首版只展示、不自动合并。'
    ))
  }

  // 2) 关键字段缺失
  /** @type {Array<[string,string,QualitySeverity,(s:any)=>boolean,string]>} */
  const missingDefs = [
    ['missing-student-no', '学号未填写', 'high', s => !String(s?.studentNo || '').trim(), '学号是跨模块认人的主键，缺失会导致成绩、考勤无法稳定关联。'],
    ['missing-class', '班级未填写', 'medium', s => !String(s?.class || '').trim(), '没有班级的学生不会出现在班级卡片和各班统计里。'],
    ['missing-phone', '手机号未填写', 'low', s => !String(s?.phone || '').trim(), '手机号用于日常联系，缺失不影响统计，但会影响沟通。'],
    ['missing-emergency', '紧急联系人电话未填写', 'medium', s => !String(s?.emergencyPhone || '').trim(), '紧急情况需要能联系到家属。'],
    ['missing-family', '家庭情况未收集', 'medium', s => !s?.family || !s.family.count, '家庭情况是困难认定、谈心谈话和风险判断的重要背景。']
  ]
  for (const [key, label, severity, test, detail] of missingDefs) {
    const bad = students.filter(test)
    if (bad.length) issues.push(missingIssue(key, label, /** @type {QualitySeverity} */ (severity), bad, detail))
  }

  // 3) 民族 / 年级写法
  const badNation = students.filter(s => s?.nation && !isStandardNation(s.nation))
  if (badNation.length) {
    issues.push({
      ...missingIssue('nonstandard-nation', '民族写法不在字典内', 'low', badNation, '能归一成标准写法的值，会在这里被统一；认不出来的值保持原样。'),
      category: '写法规范',
      fixKey: 'normalize-nation',
      manual: false
    })
  }
  const badGrade = students.filter(s => s?.grade && !isStandardGrade(s.grade))
  if (badGrade.length) {
    issues.push({
      ...missingIssue('nonstandard-grade', '年级写法不规范', 'low', badGrade, '例如把「2024」写成「2024级」；无法判断的值不会被改写。'),
      category: '写法规范',
      fixKey: 'normalize-grade',
      manual: false
    })
  }

  // 4) 班级名写法不一致（只处理空格、全角数字、中文班号）
  const workspaceClass = cadreWorkspaceClassName(src.settings)
  if (workspaceClass) {
    const outside = students.filter(s => String(s?.class || '').trim() !== workspaceClass)
    if (outside.length) {
      issues.push({
        key: 'cadre-outside-workspace-student',
        label: '工作区外学生',
        category: '单班范围',
        severity: 'high',
        count: outside.length,
        unit: '人',
        impact: '不会被当前班列表与统计读取',
        detail: `本机绑定的是「${workspaceClass}」。以下学生的班级与之不同；系统只隔离展示，不会自动改写历史数据。`,
        examples: outside.slice(0, 5).map(s => ({
          label: String(s?.name || '未命名学生'),
          detail: String(s?.class || '未分班'),
          route: '/students',
          query: s?.id ? { profile: String(s.id) } : {}
        })),
        manual: true
      })
    }
  }

  const classGroups = groupBy(students, (/** @type {any} */ s) => normalizeClassName(s?.class))
  const classVariants = []
  for (const [canonicalKey, list] of classGroups) {
    const rawCount = new Map()
    for (const s of list) {
      const raw = String(s?.class || '').trim()
      if (raw) rawCount.set(raw, (rawCount.get(raw) || 0) + 1)
    }
    if (rawCount.size <= 1) continue
    const canonical = [...rawCount.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))[0][0]
    const fixes = [...rawCount.keys()].filter(name => name !== canonical).map(from => ({ from, to: canonical }))
    classVariants.push({
      key: `class-variant-${canonicalKey}`,
      label: '班级名写法不一致',
      category: '写法规范',
      severity: 'medium',
      count: fixes.reduce((n, f) => n + (rawCount.get(f.from) || 0), 0),
      unit: '人',
      impact: `${fixes.length} 种写法`,
      detail: `建议统一为「${canonical}」。只合并去空格、全角数字、中文班号这类无歧义差异。`,
      examples: fixes.map(f => {
        const first = list.find((/** @type {any} */ s) => String(s?.class || '').trim() === f.from)
        return {
          label: `${f.from} → ${f.to}`,
          detail: `${rawCount.get(f.from)} 人`,
          route: '/students',
          query: first?.id ? { profile: String(first.id) } : {}
        }
      }).slice(0, 3),
      fixKey: 'normalize-class',
      fixes,
      manual: false
    })
  }
  issues.push(...classVariants)

  // 5) 格式异常
  const badPhone = students.filter(s => s?.phone && !/^1\d{10}$/.test(String(s.phone).trim()))
  if (badPhone.length) issues.push({
    ...missingIssue('bad-phone', '手机号格式异常', 'medium', badPhone, '手机号应为 11 位、以 1 开头。首版只展示，不改号。'),
    category: '格式异常'
  })
  const badIdCard = students.filter(s => s?.idCard && !/^\d{17}[\dXx]$/.test(String(s.idCard).trim()))
  if (badIdCard.length) issues.push({
    ...missingIssue('bad-idcard', '身份证号格式异常', 'medium', badIdCard, '身份证号应为 18 位（末位可为 X）。首版只展示，不改号。'),
    category: '格式异常'
  })
  const badDate = students.filter(s => {
    const values = [s?.birthday, s?.enrollDate].filter(Boolean)
    return values.some(v => !/^\d{4}-\d{2}-\d{2}$/.test(String(v).trim()))
  })
  if (badDate.length) issues.push({
    ...missingIssue('bad-date', '日期格式异常', 'low', badDate, '出生日期、入学日期建议使用 YYYY-MM-DD。首版只展示，不改日期。'),
    category: '格式异常'
  })

  // 6) 无主记录
  const audit = auditStudentRelations(src)
  const orphanGroups = groupBy(audit.orphans, (/** @type {any} */ r) => r.collection)
  for (const [collection, list] of orphanGroups) {
    issues.push({
      key: `orphan-${collection}`,
      label: `${COLLECTION_LABELS[collection] || collection}无主记录`,
      category: '关联缺失',
      severity: 'medium',
      count: list.length,
      unit: '条',
      impact: `${list.length} 条记录`,
      detail: 'studentId 失效或缺失，姓名也无法唯一命中。可先按姓名安全回填；重名记录会跳过。',
      examples: list.slice(0, 3).map((/** @type {any} */ r) => recordExample(collection, r)),
      fixKey: 'backfill-relations',
      manual: false
    })
  }

  // 6b) 有姓名、但还没有 studentId 的安全回填项。
  // 这类记录不算无主（姓名还能唯一命中），但少一个硬关联键；
  // 单独列出来，回填后成绩/考勤等按 id 的链路会更稳。
  const nameCount = new Map()
  for (const s of [...students, ...(Array.isArray(src.alumni) ? src.alumni : [])]) {
    const name = String(s?.name || '').trim()
    if (name) nameCount.set(name, (nameCount.get(name) || 0) + 1)
  }
  for (const [collection, label] of Object.entries(COLLECTION_LABELS)) {
    const list = Array.isArray(src[collection]) ? src[collection] : []
    const candidates = list.filter((/** @type {any} */ rec) => {
      const id = rec?.studentId ?? rec?.student_id
      const name = String(rec?.studentName ?? rec?.student_name ?? '').trim()
      return !String(id || '').trim() && name && nameCount.get(name) === 1
    })
    if (!candidates.length) continue
    issues.push({
      key: `missing-id-${collection}`,
      label: `${label}缺少学生关联 id`,
      category: '关联缺失',
      severity: 'low',
      count: candidates.length,
      unit: '条',
      impact: `${candidates.length} 条记录`,
      detail: '姓名能唯一命中，可安全回填 studentId。回填后会跟随学生改名，不再依赖姓名匹配。',
      examples: candidates.slice(0, 3).map(rec => recordExample(collection, {
        id: rec.id,
        name: rec.studentName ?? rec.student_name
      })),
      fixKey: 'backfill-relations',
      manual: false
    })
  }

  // 7) 重名风险
  if (audit.ambiguousNames.length) {
    issues.push({
      key: 'ambiguous-names',
      label: '重名学生',
      category: '重复与串档',
      severity: 'medium',
      count: audit.ambiguousNames.length,
      unit: '组',
      impact: `${audit.ambiguousNames.reduce((n, it) => n + it.count, 0)} 名学生`,
      detail: '同名学生会让只写姓名的记录串档。建议在记录里补学号，或核对后区分档案。',
      examples: audit.ambiguousNames.slice(0, 3).map(it => ({
        label: it.name,
        detail: `${it.count} 名学生同名`,
        route: '/students'
      })),
      manual: true
    })
  }

  // 8) 自定义字段冲突：首版只展示与定位，不自动迁移定义
  const defs = /** @type {any[]} */ (customFieldsOf(src.settings))
  const byLabel = groupBy(defs, (/** @type {any} */ f) => f.label)
  const dupLabels = new Map([...byLabel].filter(([, list]) => list.length > 1))
  if (dupLabels.size) {
    issues.push({
      key: 'custom-field-label-conflict',
      label: '自定义字段重名',
      category: '自定义字段',
      severity: 'medium',
      count: dupLabels.size,
      unit: '组',
      impact: `${dupLabels.size} 组定义`,
      detail: '同一个中文名对应多个 key，导入与导出可能落到不同字段。首版只展示，不自动迁移字段定义。',
      examples: [...dupLabels].slice(0, 3).map(([label, list]) => ({
        label,
        detail: list.map((/** @type {any} */ f) => f.key).join('、')
      })),
      manual: true
    })
  }
  const definedKeys = new Set(defs.map(f => f.key))
  const unregistered = new Map()
  for (const s of students) {
    for (const key of Object.keys(s?.customFields || {})) {
      if (!definedKeys.has(key)) unregistered.set(key, (unregistered.get(key) || 0) + 1)
    }
  }
  if (unregistered.size) {
    issues.push({
      key: 'custom-field-unregistered',
      label: '未登记的自定义字段',
      category: '自定义字段',
      severity: 'low',
      count: unregistered.size,
      unit: '个',
      impact: `${unregistered.size} 个字段`,
      detail: '学生身上有值，但设置里没有对应定义。首版只展示，不自动新增定义。',
      examples: [...unregistered].slice(0, 3).map(([key, count]) => ({ label: key, detail: `${count} 名学生有值` })),
      manual: true
    })
  }

  // 9) 课程主数据：缺失、重复、权重异常与成绩关联
  const courses = /** @type {any[]} */ (Array.isArray(src.courses) ? src.courses : [])
  const scoreRows = /** @type {any[]} */ (Array.isArray(src.scores) ? src.scores : [])
  const courseById = new Map(courses.map(c => [c.id, c]))

  const courseMissingTerm = courses.filter(c => !String(c?.term || '').trim())
  if (courseMissingTerm.length) {
    issues.push({
      key: 'course-missing-term',
      label: '课程缺少学期',
      category: '课程数据',
      severity: 'medium',
      count: courseMissingTerm.length,
      unit: '门',
      impact: `${courseMissingTerm.length} 门课程`,
      detail: '没有学期的课程无法和成绩、课表稳定关联。',
      examples: courseMissingTerm.slice(0, 3).map(c => ({ label: c.name || c.id, route: '/scores', query: { tab: 'course', course: c.id } })),
      manual: true
    })
  }
  const courseMissingCredit = courses.filter(c => !(Number(c?.credit) > 0))
  if (courseMissingCredit.length) {
    issues.push({
      key: 'course-missing-credit',
      label: '课程学分待确认',
      category: '课程数据',
      severity: 'medium',
      count: courseMissingCredit.length,
      unit: '门',
      impact: `${courseMissingCredit.length} 门课程`,
      detail: '学分缺失或冲突会让 GPA、排名和不及格学分不准确。',
      examples: courseMissingCredit.slice(0, 3).map(c => ({ label: c.name || c.id, detail: c.needsReview ? '冲突待审核' : '未填学分', route: '/scores', query: { tab: 'course', course: c.id } })),
      manual: true
    })
  }
  const badWeights = courses.filter(c => courseWeightErrors(c).length)
  if (badWeights.length) {
    issues.push({
      key: 'course-bad-weights',
      label: '课程成绩权重异常',
      category: '课程数据',
      severity: 'high',
      count: badWeights.length,
      unit: '门',
      impact: `${badWeights.length} 门课程`,
      detail: '平时与期末占比必须都在 0–100 之间且合计 100%。',
      examples: badWeights.slice(0, 3).map(c => ({ label: c.name || c.id, detail: courseWeightErrors(c)[0], route: '/scores', query: { tab: 'course', course: c.id } })),
      manual: true
    })
  }
  const byCourseIdentity = groupBy(courses, (/** @type {any} */ c) => `${String(c?.term || '').trim()}|${String(c?.code || c?.name || '').trim()}`)
  const duplicateCourses = new Map([...byCourseIdentity].filter(([, list]) => list.length > 1))
  if (duplicateCourses.size) {
    issues.push({
      key: 'course-duplicate',
      label: '疑似重复课程',
      category: '课程数据',
      severity: 'medium',
      count: duplicateCourses.size,
      unit: '组',
      impact: `${duplicateCourses.size} 组课程`,
      detail: '同一学期课程代码或名称重复，成绩可能被拆到两门课。建议在课程视图核对后合并。',
      examples: [...duplicateCourses.values()].slice(0, 3).map((/** @type {any} */ list) => ({ label: list.map((/** @type {any} */ c) => c.name).join(' / '), route: '/scores', query: { tab: 'course' } })),
      manual: true
    })
  }
  const unlinkedScores = scoreRows.filter(r => !r?.courseId || !courseById.has(r.courseId))
  if (unlinkedScores.length) {
    issues.push({
      key: 'score-unlinked-course',
      label: '成绩未关联课程',
      category: '课程数据',
      severity: 'medium',
      count: unlinkedScores.length,
      unit: '条',
      impact: `${unlinkedScores.length} 条成绩`,
      detail: '这些成绩没有有效的 courseId，课程学分与课程视图可能无法准确汇总。',
      examples: unlinkedScores.slice(0, 3).map(r => ({ label: `${r.studentName || '未填姓名'} · ${r.subject || '未填科目'}`, detail: r.courseId ? `失效 courseId ${r.courseId}` : '未关联课程' })),
      manual: true
    })
  }
  const badCourseScores = scoreRows.filter(r => {
    const score = Number(r?.score)
    const full = Number(r?.fullScore) || 100
    return Number.isFinite(score) && score > full
  })
  if (badCourseScores.length) {
    issues.push({
      key: 'score-over-full',
      label: '成绩超过满分',
      category: '课程数据',
      severity: 'high',
      count: badCourseScores.length,
      unit: '条',
      impact: `${badCourseScores.length} 条成绩`,
      detail: '超过满分的成绩会污染平均分、GPA、排名和预警。',
      examples: badCourseScores.slice(0, 3).map(r => ({ label: `${r.studentName || '未填姓名'} · ${r.subject || '未填科目'}`, detail: `${r.score}/${r.fullScore || 100}` })),
      manual: true
    })
  }

  // R2-4：专业成绩池专项——重复身份、越界分数、缺科目。
  const majorRows = /** @type {any[]} */ (Array.isArray(src.majorScores) ? src.majorScores : [])
  if (majorRows.length) {
    const dupMajor = new Map()
    for (const r of majorRows) {
      const key = [r?.className, r?.studentNo, r?.term, r?.subject].map(v => String(v ?? '').trim()).join('·')
      if (!key.includes('··')) {
        const list = dupMajor.get(key) || []
        list.push(r)
        dupMajor.set(key, list)
      }
    }
    const dupList = [...dupMajor.values()].filter(list => list.length > 1)
    if (dupList.length) {
      issues.push({
        key: 'major-score-duplicate',
        label: '专业成绩重复',
        category: '专业成绩池',
        severity: 'medium',
        count: dupList.reduce((n, list) => n + list.length, 0),
        unit: '条',
        impact: `${dupList.length} 组重复身份`,
        detail: '同班级同学号同科目同学期的专业成绩出现多条，排名会按其中一条计算。',
        examples: dupList.slice(0, 3).map(list => ({ label: `${list[0].className || '未填班级'} · ${list[0].studentNo || '未填学号'}`, detail: `${list[0].subject}（${list[0].term}）` })),
        manual: true
      })
    }
    const badMajor = majorRows.filter(r => {
      const score = Number(r?.score)
      const full = Number(r?.fullScore) || 100
      return Number.isFinite(score) && (score < 0 || score > full)
    })
    if (badMajor.length) {
      issues.push({
        key: 'major-score-range',
        label: '专业成绩越界',
        category: '专业成绩池',
        severity: 'high',
        count: badMajor.length,
        unit: '条',
        impact: `${badMajor.length} 条专业成绩`,
        detail: '专业成绩低于 0 或超过满分，会污染同专业排名。',
        examples: badMajor.slice(0, 3).map(r => ({ label: `${r.studentName || r.studentNo || '未填'} · ${r.subject || '未填科目'}`, detail: `${r.score}/${r.fullScore || 100}` })),
        manual: true
      })
    }
    const noSubject = majorRows.filter(r => !String(r?.subject || '').trim())
    if (noSubject.length) {
      issues.push({
        key: 'major-score-no-subject',
        label: '专业成绩缺科目',
        category: '专业成绩池',
        severity: 'low',
        count: noSubject.length,
        unit: '条',
        impact: `${noSubject.length} 条专业成绩`,
        detail: '没有科目的专业成绩无法进入排名。',
        manual: true
      })
    }
  }

  const summary = {
    total: issues.length,
    high: issues.filter(i => i.severity === 'high').length,
    medium: issues.filter(i => i.severity === 'medium').length,
    low: issues.filter(i => i.severity === 'low').length,
    affected: issues.reduce((n, i) => n + i.count, 0)
  }
  return { issues, summary }
}

/**
 * 执行一个安全问题修复。调用方负责二次确认与日志。
 * @param {Record<string, any>} store
 * @param {{ fixKey?: string, fixes?: ClassRename[] }} issue
 * @returns {QualityFixResult}
 */
export function applyDataQualityFix(store, issue) {
  const fixKey = String(issue?.fixKey || '')
  const students = Array.isArray(store?.students) ? store.students : []
  const changes = []

  if (fixKey === 'backfill-relations') {
    const result = backfillStudentIds(store)
    return {
      ok: result.fixed > 0,
      changed: result.fixed,
      changes: result.changes || [],
      reason: result.fixed ? '' : '没有可安全回填的记录（重名或缺少姓名）'
    }
  }

  if (fixKey === 'normalize-class') {
    const rename = new Map((issue.fixes || []).map(f => [f.from, f.to]))
    for (const s of students) {
      const before = String(s?.class || '').trim()
      const after = rename.get(before)
      if (!after || after === before) continue
      changes.push({ studentId: s.id, name: s.name, field: 'class', before, after })
      s.class = after
    }
    if (changes.length) store?.markDirty?.('students')
    return { ok: changes.length > 0, changed: changes.length, changes }
  }

  if (fixKey === 'normalize-nation' || fixKey === 'normalize-grade') {
    const field = fixKey === 'normalize-nation' ? 'nation' : 'grade'
    for (const s of students) {
      const before = String(s?.[field] || '').trim()
      if (!before) continue
      const after = field === 'nation' ? normalizeNation(before) : normalizeGrade(before)
      if (!after || after === before) continue
      changes.push({ studentId: s.id, name: s.name, field, before, after })
      s[field] = after
    }
    if (changes.length) store?.markDirty?.('students')
    return { ok: changes.length > 0, changed: changes.length, changes }
  }

  return {
    ok: false,
    changed: 0,
    changes: [],
    reason: '这类问题首版只展示和定位，不自动修改数据'
  }
}

/**
 * CSV 单元格转义（RFC4180 + 公式注入防护）。
 *
 * 与 exportSheets.csvEscape 同一口径：以 = + - @ 开头的值前置单引号，
 * 防止学生姓名等字段被写成公式、在 Excel 打开时被执行。
 * @param {any} value
 */
function csvCell(value) {
  const text = String(value ?? '')
  const dangerous = /^[=+\-@]/.test(text.trimStart())
  const body = dangerous ? "'" + text : text
  return /[",\n]/.test(text) || dangerous ? `"${body.replace(/"/g, '""')}"` : body
}

/** 问题清单 CSV（带 BOM，Excel 直接打开不乱码）。 */
/**
 * @param {any} issues
 * @param {any} relations
 */
export function buildQualityCsv(issues, relations = null) {
  const rows = [['严重度', '类别', '问题', '数量', '影响', '说明', '示例']]
  for (const issue of issues || []) {
    rows.push([
      (/** @type {Record<string, string>} */ (SEVERITY_LABELS))[issue.severity] || issue.severity,
      issue.category,
      issue.label,
      `${issue.count} ${issue.unit}`,
      issue.impact,
      issue.detail,
      (issue.examples || []).map((/** @type {any} */ e) => e.label).join('；')
    ])
  }
  // T3-C3：把同名/无主逐条写进报告，导出后不必再回界面猜是哪几条。
  if (relations && relations.ambiguous && relations.ambiguous.length) {
    rows.push([''])
    rows.push(['同名记录', '集合', '记录ID', '学生姓名', '同名人数'])
    for (const r of relations.ambiguous) rows.push(['', r.collection, r.recordId, r.name, String(r.count)])
  }
  if (relations && relations.orphans && relations.orphans.length) {
    rows.push([''])
    rows.push(['无主记录', '集合', '记录ID', '姓名'])
    for (const r of relations.orphans) rows.push(['', r.collection, String(r.id || ''), r.name])
  }
  return '\ufeff' + rows.map(row => row.map(csvCell).join(',')).join('\n')
}
