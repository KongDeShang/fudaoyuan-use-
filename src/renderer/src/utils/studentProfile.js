/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学生全息档案的聚合层。
 *
 * 纯数据搬运：输入一名学生 + 各集合，输出按域分好组的档案对象。不碰 DOM、
 * 不碰 Vue，所以能在 vitest 的 `environment: 'node'` 下直接单测
 * （见 tests/studentProfile.test.js）—— 这个仓库的渲染层测不了任何东西。
 *
 * 要处理的脏事有三类，每一类都是查证过的、不是防御性编程：
 *
 * 1. **关联键不统一。** `attendance` 同时写了 `studentId` 和 `studentName`
 *    （唯一可靠的硬键）；`talks` 的 `studentId` 恒为空，因为 EditorModal 的选人
 *    控件只写姓名；`discipline` / `honor` / `finance` 等十几个集合只有姓名。
 *    所以匹配必须 "id 或姓名" 双命中 —— 这和 `utils/alertRules.js` 里
 *    已有的写法一致，不另立一套。
 *
 * 2. **字段名不一致。** `focus.measure`（演示数据，单数）vs `measures`（表单）；
 *    `psych.level`（演示数据 '危机'/'关注'）vs `riskLevel`（表单 '高危'…）；
 *    `safety.handler`（演示数据）vs `handling`（表单）。这里只做**展示兼容**，
 *    不统一数据 —— 两套 schema 并存是已知未修项，动它要改数字。
 *
 * 3. **数字存成字符串。** `scores.score` 在演示数据里是字符串，聚合时必须
 *    先转数字，否则平均分会变成 1.87e+98（见 utils/scoreStats.js 的说明）。
 */
import { computeScoreStats, toNum } from './scoreStats'
import { buildCreditResolvers } from './creditResolver'
import { getPhoto as getPhotoFromBucket } from './photoStore'
import { attType, attStartDate, attEndDate, attStartPeriod, attEndPeriod, attReason } from './attendanceFields'

/**
 * 一名记录是否属于该学生。
 *
 * 用 "或" 而不是 "先查 id、查不到再查姓名"：后者会漏掉「id 写错但姓名对」的
 * 脏数据。代价是**同名学生会被串档** —— 这是全项目既有约定，
 * `utils/alertRules.js` 的注释里已经承认过。
 */
/**
 * @param {any} record
 * @param {any} student
 */
export function matchByStudent(record, student) {
  if (!record || !student) return false
  const id = record.studentId ?? record.student_id
  const name = record.studentName ?? record.student_name
  if (id && student.id && String(id) === String(student.id)) return true
  if (name && student.name && String(name) === String(student.name)) return true
  return false
}

/** 从集合里筛出属于该学生的记录。 */
/**
 * @param {any[]} records
 * @param {any} student
 */
export function collectByStudent(records, student) {
  return (Array.isArray(records) ? records : []).filter(r => matchByStudent(r, student))
}

/** 取记录上第一个有值的日期字段。 */
/**
 * @param {any} record
 * @param {any[]} keys
 */
export function recordDate(record, keys = ['date']) {
  for (const key of keys) {
    const value = record?.[key]
    if (value) return String(value)
  }
  return ''
}

/** 按日期倒序（没有日期的一律排到最后）。 */
/**
 * @param {any[]} records
 * @param {any[]} keys
 */
export function sortByDateDesc(records, keys = ['date']) {
  return [...records].sort((a, b) => {
    const da = recordDate(a, keys)
    const db = recordDate(b, keys)
    if (!da && !db) return 0
    if (!da) return 1
    if (!db) return -1
    return db.localeCompare(da)
  })
}

/** 取字段值：兼容演示数据的单复数 / 新旧命名。 */
function pick(/** @type {any} */ record, /** @type {any[]} */ ...keys) {
  for (const key of keys) {
    const value = record?.[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return ''
}

/** @type {Record<string, string>} */
const LEVEL_LABELS = { undergraduate: '本科', graduate: '硕士', doctoral: '博士' }

/** 培育层次：normalizeStudent 存的是英文枚举，界面上要显示中文。 */
/** @param {any} level */
export function levelLabel(level) {
  return LEVEL_LABELS[level] || level || ''
}

/**
 * 学生头像的 data URL。
 *
 * 认 `photo`（当前写入位置）也认 `photoAssets[photoIds[0]]`（normalizeStudent
 * 里预留的多图挂载点），这样以后换成多图不用改读取方。
 */
/** @param {any} student */
export function getStudentPhoto(student) {
  if (!student) return ''
  // 内联 photo 代表“刚在这次编辑里换上的新照片”，必须先于旧桶返回；
  // 否则换图后界面仍会显示桶里的上一张，直到下次启动迁移才改变。
  if (student.photo) return student.photo
  // P16：照片与主数据分离 —— 内联字段为空时读独立存储桶
  // 这个判断是给**webpack 打包的那条构建**留的（Vite 下它永远 undefined，于是照常读桶）。
  // 写成 globalThis 取而不是裸标识符：裸名字 TS 解析不了（Cannot find name），
  // 而 `let/var` 声明一个又会让 `typeof` 落进 TDZ、真的抛出来 —— 语义一个字不改。
  if (typeof (/** @type {any} */ (globalThis).__webpack_require__) === 'undefined' && getPhotoFromBucket) {
    const p = getPhotoFromBucket(student.id)
    if (p) return p
  }
  const ids = Array.isArray(student.photoIds) ? student.photoIds : []
  const assets = student.photoAssets || {}
  for (const id of ids) {
    if (assets[id]) return assets[id]
  }
  return ''
}

// ===== 记录域 =====
//
// 每个域描述"怎么把它渲染成一条卡片"。抽屉里 16 个域共用一套渲染，
// 靠这张表驱动 —— 不是抽象洁癖，是因为手写 16 段几乎一样的模板，
// 加一个字段要改 16 处，迟早漏。
//
// `tab` 决定它落在哪个页签；`tag` 返回 { label, variant } 或 null。

/** @type {Record<string, string>} */
const STATUS_VARIANTS = {
  生效中: 'danger', 已撤销: 'info', 已到期: 'default',
  预警中: 'danger', 已帮扶: 'warning', 已解除: 'success',
  处理中: 'warning', 已处理: 'success', 已上报: 'warning', 已关闭: 'info',
  已认定: 'success', 已发放: 'success', 待审批: 'warning',
  已签约: 'success', 待就业: 'warning', 未就业: 'danger',
  已批准: 'success', 申请中: 'warning', 已取消: 'info',
  离校: 'warning', 返校: 'success', 留校: 'info', 延迟返校: 'warning'
}

/** @param {any} label */
function statusTag(label) {
  if (!label) return null
  return { label, variant: STATUS_VARIANTS[label] || 'default' }
}

/** @type {Record<string, string>} */
const FOCUS_LEVEL_VARIANTS = { L1: 'danger', L2: 'warning', L3: 'info' }

/**
 * @typedef {{key:string, label:string, tab?:string, dateKeys?:string[],
 *   title:(r:any)=>string, tag:(r:any)=>any,
 *   fields?:Array<{label:string, get:(r:any)=>any}>}} RecordSection
 */
/** @type {RecordSection[]} */
export const RECORD_SECTIONS = [
  {
    key: 'talks',
    label: '谈心谈话',
    tab: 'care',
    dateKeys: ['date'],
    title: r => pick(r, 'topic') || pick(r, 'way') || '谈话记录',
    tag: () => null,
    fields: [
      { label: '方式', get: r => pick(r, 'way') },
      { label: '内容', get: r => pick(r, 'content') },
      { label: '研判', get: r => pick(r, 'assessment') },
      { label: '措施', get: r => pick(r, 'measures', 'measure') },
      { label: '回访', get: r => pick(r, 'followUpDate') || (r.followUp ? '需回访' : '') }
    ]
  },
  {
    key: 'attendance',
    label: '考勤记录',
    tab: 'care',
    dateKeys: ['startDate', 'date'],
    // 字段读取走 utils/attendanceFields.js（本文件原来自己写了一套等价的
    // pick(...) 兜底，语义相同但又是一份会漂的拷贝）
    title: r => attType(r) || '考勤',
    tag: r => {
      const t = attType(r)
      if (!t) return null
      return { label: t, variant: t === '缺勤' ? 'danger' : (t === '迟到' ? 'warning' : 'info') }
    },
    fields: [
      { label: '课程', get: r => pick(r, 'course') },
      { label: '时间', get: r => {
        const s = attStartDate(r)
        const e = attEndDate(r)
        const sp = attStartPeriod(r)
        const ep = attEndPeriod(r)
        const datePart = s === e ? s : (s ? `${s} ~ ${e}` : '')
        const periodPart = sp && ep
          ? (sp === ep ? `第${sp}节` : `第${sp}-${ep}节`)
          : ''
        return [datePart, periodPart].filter(Boolean).join(' · ')
      } },
      { label: '理由', get: r => attReason(r) }
    ]
  },
  {
    key: 'focus',
    label: '重点关注',
    tab: 'care',
    dateKeys: ['createdAt', 'date'],
    title: r => pick(r, 'category') || '关注记录',
    tag: r => {
      const level = pick(r, 'level')
      if (!level) return null
      return { label: level, variant: FOCUS_LEVEL_VARIANTS[level] || 'info' }
    },
    fields: [
      { label: '原因', get: r => pick(r, 'reason') },
      { label: '措施', get: r => pick(r, 'measures', 'measure') },
      { label: '标签', get: r => (Array.isArray(r.tags) ? r.tags.join('、') : '') }
    ]
  },
  {
    key: 'psych',
    label: '心理关注',
    tab: 'care',
    dateKeys: ['date'],
    // 两套 schema 并存：演示数据是 level（'危机'/'关注'），表单写的是
    // riskLevel（'高危'…）。这里只做展示兼容，不动数据。
    title: r => pick(r, 'scale') || '心理摸排',
    tag: r => {
      const level = pick(r, 'level', 'riskLevel')
      if (!level) return null
      const variant = (level === '危机' || level === '高危') ? 'danger'
        : (level === '关注' || level === '中危') ? 'warning' : 'info'
      return { label: r.relieved ? `${level}·已缓解` : level, variant }
    },
    fields: [
      { label: '得分', get: r => pick(r, 'score') },
      { label: '评估', get: r => pick(r, 'assessment') },
      { label: '干预', get: r => pick(r, 'intervention') },
      { label: '跟进', get: r => (r.followUp ? '需跟进' : '') }
    ]
  },
  {
    key: 'warnhelp',
    label: '学业预警',
    tab: 'care',
    dateKeys: ['date'],
    title: r => pick(r, 'warnType') || '学业预警',
    tag: r => statusTag(pick(r, 'status')),
    fields: [
      { label: '课程', get: r => pick(r, 'course') },
      { label: '等级', get: r => pick(r, 'level') },
      { label: '原因', get: r => pick(r, 'reason') },
      { label: '帮扶', get: r => pick(r, 'measures') }
    ]
  },
  {
    key: 'pcontact',
    label: '家长联系',
    tab: 'care',
    dateKeys: ['date'],
    title: r => pick(r, 'topic') || pick(r, 'way') || '家长联系',
    tag: r => statusTag(pick(r, 'result')),
    fields: [
      { label: '方式', get: r => pick(r, 'way') },
      { label: '内容', get: r => pick(r, 'content') },
      { label: '反馈', get: r => pick(r, 'feedback') }
    ]
  },
  {
    key: 'discipline',
    label: '处分记录',
    tab: 'awards',
    dateKeys: ['date'],
    title: r => pick(r, 'type') || '处分',
    tag: r => statusTag(pick(r, 'status')),
    fields: [
      { label: '原因', get: r => pick(r, 'reason') },
      { label: '描述', get: r => pick(r, 'description') },
      { label: '措施', get: r => pick(r, 'measures') }
    ]
  },
  {
    key: 'honor',
    label: '荣誉奖励',
    tab: 'awards',
    dateKeys: ['date'],
    title: r => pick(r, 'title') || '荣誉',
    tag: r => {
      const level = pick(r, 'level')
      return level ? { label: level, variant: 'success' } : null
    },
    fields: [
      { label: '类型', get: r => pick(r, 'type') },
      { label: '颁发单位', get: r => pick(r, 'issuer') }
    ]
  },
  {
    key: 'finance',
    label: '资助帮扶',
    tab: 'awards',
    dateKeys: ['date'],
    title: r => pick(r, 'type') || '资助',
    tag: r => statusTag(pick(r, 'status')),
    fields: [
      { label: '等级', get: r => pick(r, 'level') },
      { label: '依据', get: r => pick(r, 'basis') },
      { label: '金额', get: r => (pick(r, 'amount') ? `¥${pick(r, 'amount')}` : '') },
      { label: '原因', get: r => pick(r, 'reason') }
    ]
  },
  {
    key: 'compAwards',
    label: '科创获奖',
    tab: 'awards',
    dateKeys: ['date'],
    title: r => pick(r, 'compName') || '科创获奖',
    tag: r => {
      const award = pick(r, 'award')
      return award ? { label: award, variant: 'success' } : null
    },
    fields: [{ label: '备注', get: r => pick(r, 'notes') }]
  },
  {
    key: 'party',
    label: '党团发展',
    tab: 'growth',
    dateKeys: ['date'],
    title: r => {
      const kind = pick(r, 'kind')
      const stage = pick(r, 'stage')
      if (stage) return `${kind === '团员发展' ? '团员' : '党员'}·${stage}`
      return '发展记录'
    },
    tag: () => null,
    fields: [{ label: '说明', get: r => pick(r, 'note') }]
  },
  {
    key: 'org',
    label: '任职情况',
    tab: 'growth',
    dateKeys: ['startDate', 'date'],
    title: r => pick(r, 'position') || '任职',
    tag: () => null,
    fields: [
      { label: '组织', get: r => pick(r, 'org') },
      { label: '任期', get: r => [pick(r, 'startDate'), pick(r, 'endDate')].filter(Boolean).join(' ~ ') }
    ]
  },
  {
    key: 'graduate',
    label: '就业去向',
    tab: 'growth',
    dateKeys: ['signDate', 'date'],
    title: r => pick(r, 'company') || pick(r, 'status') || '就业记录',
    tag: r => statusTag(pick(r, 'status')),
    fields: [
      { label: '岗位', get: r => pick(r, 'position') },
      { label: '城市', get: r => pick(r, 'city') },
      { label: '月薪', get: r => (pick(r, 'salary') ? `¥${pick(r, 'salary')}` : '') }
    ]
  },
  {
    key: 'safety',
    label: '安全事件',
    tab: 'life',
    dateKeys: ['date'],
    // 演示数据用 type，表单用 title
    title: r => pick(r, 'title', 'type') || '安全事件',
    tag: r => statusTag(pick(r, 'status')),
    fields: [
      { label: '级别', get: r => pick(r, 'level') },
      { label: '描述', get: r => pick(r, 'description') },
      { label: '处理', get: r => pick(r, 'handling', 'handler') }
    ]
  },
  {
    key: 'leave',
    label: '离校返校',
    tab: 'life',
    dateKeys: ['leaveDate', 'date'],
    title: r => pick(r, 'status') || '离校记录',
    tag: r => statusTag(pick(r, 'status')),
    fields: [
      { label: '离校', get: r => pick(r, 'leaveDate') },
      { label: '返校', get: r => pick(r, 'returnDate') },
      { label: '去向', get: r => pick(r, 'destination') },
      { label: '原因', get: r => pick(r, 'reason') },
      { label: '家长知情', get: r => (r.parentKnown ? '是' : '') }
    ]
  },
  {
    key: 'stay',
    label: '校外住宿',
    tab: 'life',
    dateKeys: ['startDate', 'date'],
    title: r => pick(r, 'address') || '校外住宿',
    tag: r => statusTag(pick(r, 'status')),
    fields: [
      { label: '期限', get: r => [pick(r, 'startDate'), pick(r, 'endDate')].filter(Boolean).join(' ~ ') },
      { label: '紧急联系人', get: r => pick(r, 'emergencyContact') },
      { label: '联系电话', get: r => pick(r, 'emergencyPhone') },
      { label: '原因', get: r => pick(r, 'reason') }
    ]
  }
]

/**
 * 页签分组。按域分页签，不做「其他」这种垃圾抽屉。
 *
 * `profile`（画像）排在第一位：打开抽屉先看到"这个人现在怎么样"，
 * 再往下才是逐条的原始记录。它的内容（六宫格 + 五维雷达 + 可跳转的时间线）
 * 是渲染在 `StudentProfileDrawer.vue` 里的固定页签，不由 RECORD_SECTIONS 驱动，
 * 这里登记它是为了让这张表仍然是"抽屉里都有哪些页签"的唯一答案。
 */
export const PROFILE_TABS = [
  { name: 'profile', label: '画像' },
  { name: 'overview', label: '概览' },
  { name: 'basics', label: '基础信息' },
  { name: 'scores', label: '成绩' },
  { name: 'care', label: '关怀记录' },
  { name: 'awards', label: '奖惩资助' },
  { name: 'growth', label: '发展轨迹' },
  { name: 'life', label: '生活安全' }
]

/** 该页签下有几个域、共几条记录 —— 用来在页签上显示计数。 */
/** @param {any} tab */
export function sectionsOfTab(tab) {
  return RECORD_SECTIONS.filter(s => s.tab === tab)
}

// ===== 主入口 =====

/**
 * 组装一名学生的全息档案。
 *
 * @param {any} student 学生记录
 * @param {any} store   Pinia store（或任何带这些集合的对象）
 * @returns {Object} 见下方 return
 */
export function buildStudentProfile(student, store) {
  const src = store || {}
  const creditOptions = buildCreditResolvers({
    courses: src.courses || [],
    timetable: src.timetable || [],
    classOf: (name) => src.classOf?.(name) || '',
    fallbackTerm: src.settings?.semesterLabel || ''
  })

  if (!student) {
    return {
      student: null,
      basics: [],
      household: [],
      contact: [],
      family: { count: '', members: [] },
      academics: { summary: computeScoreStats([]), scores: [], zongce: [] },
      records: {},
      counts: {},
      totalRecords: 0,
      timeline: []
    }
  }

  // 逐个域收记录：先筛归属，再按日期倒序，再把字段名拉齐
  /** @type {Record<string, any>} */
  const records = {}
  /** @type {Record<string, any>} */
  const counts = {}
  for (const section of RECORD_SECTIONS) {
    const list = collectByStudent(src[section.key], student)
    records[section.key] = sortByDateDesc(list, section.dateKeys)
    counts[section.key] = list.length
  }

  // 成绩单独处理：它既进"成绩"页签做明细，也进"概览"算平均分
  const scores = sortByDateDesc(collectByStudent(src.scores, student), ['date'])
  // 综测成绩：按学期排序（'2025-2026学年第一学期' 字符串倒序即学期新→旧）
  const zongce = sortByDateDesc(collectByStudent(src.zongce, student), ['term'])

  const basics = compactPairs([
    ['学号', student.studentNo],
    ['姓名', student.name],
    ['性别', student.gender],
    ['出生日期', student.birthday],
    ['民族', student.nation],
    ['身份证号', student.idCard],
    ['班级', student.class],
    ['专业', student.major],
    ['院系', student.department],
    ['年级', student.grade],
    ['培养层次', levelLabel(student.level)],
    ['学制', student.eduYears ? `${student.eduYears} 年` : ''],
    ['入学日期', student.enrollDate],
    ['预计毕业', student.graduationDate],
    ['毕业学校', student.graduateSchool],
    ['学籍状态', student.status],
    ['辅导员', student.counselorName],
    ['政治面貌', student.politicalStatus],
    ['党团加入日期', student.joinDate]
  ])

  const household = compactPairs([
    ['户口所在地', student.hukouLocation],
    ['户口性质', student.hukouType],
    ['生源地', student.hometown],
    ['家庭住址', student.homeAddr],
    ['宿舍楼', student.dormBuilding],
    ['宿舍号', student.dormRoom]
  ])

  const contact = compactPairs([
    ['手机号', student.phone],
    ['邮箱', student.email],
    ['QQ', student.qq],
    [
      '紧急联系人',
      [student.emergencyContact, student.emergencyRelation].filter(Boolean).length
        ? `${[student.emergencyContact, student.emergencyRelation].filter(Boolean).join('（')}${student.emergencyRelation ? '）' : ''}`
        : ''
    ],
    ['紧急联系电话', student.emergencyPhone]
  ])

  const family = buildFamily(student)

  const academics = {
    summary: computeScoreStats(scores, creditOptions),
    scores,
    zongce,
    academicScore: toNum(student.academicScore) || 0,
    credits: toNum(student.credits) || 0,
    classRank: toNum(student.classRank) || 0
  }

  return {
    student,
    basics,
    household,
    contact,
    family,
    academics,
    records,
    counts,
    // 成绩不在 RECORD_SECTIONS 里（它有独立的页签和统计口径），但计数时得算上，
    // 否则界面上"共 N 条记录"会比实际少一截
    totalRecords: Object.values(counts).reduce((a, b) => a + b, 0) + scores.length + zongce.length,
    timeline: buildTimeline(records)
  }
}

/** 把 [{label, value}] 里空值的项去掉 —— 界面上不显示"户口所在地：（空）"。 */
/** @param {any[]} pairs */
function compactPairs(pairs) {
  return pairs
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    .map(([label, value]) => ({ label, value: String(value) }))
}

/**
 * 家庭情况：家庭人数（含本人）+ 成员列表。
 * 每个成员固定带 role/name/phone/health/job/note 六键，空值保留为空串，
 * 由展示层决定怎么省略 —— 不在聚合层丢信息。
 */
/** @param {any} student */
function buildFamily(student) {
  const family = student?.family
  if (!family) return { count: '', members: [] }
  const members = Array.isArray(family.members)
    ? family.members.map((/** @type {any} */ m) => ({
        role: String(m?.role || '').trim(),
        name: String(m?.name || '').trim(),
        phone: String(m?.phone || '').trim(),
        health: String(m?.health || '').trim(),
        job: String(m?.job || '').trim(),
        note: String(m?.note || '').trim()
      }))
    : []
  return { count: String(family.count ?? ''), members }
}

/**
 * 给**全部学生**各取最近 limit 条动态（2.3.4 · F4）。
 *
 * Students.vue 的列表卡片只要每生前 2 条时间线。此前它对每个学生各跑一遍
 * buildStudentProfile（15+ 个集合逐个 filter + 全量排序），而 computed 的依赖
 * 覆盖几乎整个 store —— 任意一条谈话/成绩变动都会触发"学生数 × 全部集合"
 * 的全量重建。这里改成**单遍分桶**：每个集合只扫一次，按归属分进对应学生的
 * 桶里，复杂度从 O(学生数 × 集合数 × 集合大小) 降到 O(集合数 × 集合大小)。
 * 归属判定与 matchByStudent 同一口径（studentId 优先，其次姓名；同名学生会
 * 串档是全项目既有约定，见 collectByStudent 的注释）。
 *
 * @param {Array<any>} students 学生列表
 * @param {any} store   Pinia store
 * @param {number} [limit=2] 每生最多几条
 * @returns {Map<string, any[]>} 按学生姓名索引
 */
export function recentDynamicsForAll(students, store, limit = 2) {
  const map = new Map()
  if (!Array.isArray(students)) return map
  const byId = new Map()
  const byName = new Map()
  for (const s of students) {
    if (!s) continue
    if (s.id != null) byId.set(String(s.id), s)
    if (s.name) byName.set(String(s.name), s)
  }
  const ownerOf = (/** @type {any} */ r) => {
    if (!r || typeof r !== 'object') return null
    const id = r.studentId ?? r.student_id
    if (id != null && byId.has(String(id))) return byId.get(String(id))
    const name = r.studentName ?? r.student_name
    if (name && byName.has(String(name))) return byName.get(String(name))
    return null
  }

  const src = store || {}
  const buckets = new Map()
  for (const section of RECORD_SECTIONS) {
    const records = Array.isArray(src[section.key]) ? src[section.key] : []
    for (const r of records) {
      const owner = ownerOf(r)
      if (!owner) continue
      const date = recordDate(r, section.dateKeys)
      if (!date) continue
      let entries = buckets.get(owner)
      if (!entries) buckets.set(owner, (entries = []))
      entries.push({
        date,
        section: section.key,
        sectionLabel: section.label,
        title: section.title(r),
        text: (section.fields || []).map(f => f.get(r)).find(Boolean) || ''
      })
    }
  }
  for (const [student, entries] of buckets) {
    if (student.name) map.set(student.name, sortByDateDesc(entries).slice(0, limit))
  }
  return map
}

/**
 * 把各域带日期的记录并成一条时间线（倒序）。
 * 概览页签用它回答"这名学生最近发生了什么"。
 */
/**
 * @param {any} records
 * @param {any} limit
 */
export function buildTimeline(records, limit = 20) {
  const out = []
  for (const section of RECORD_SECTIONS) {
    for (const record of records[section.key] || []) {
      const date = recordDate(record, section.dateKeys)
      if (!date) continue
      out.push({
        date,
        section: section.key,
        sectionLabel: section.label,
        recordId: record.id || '',
        title: section.title(record),
        text: (section.fields || []).map(f => f.get(record)).find(Boolean) || ''
      })
    }
  }
  return sortByDateDesc(out).slice(0, limit)
}
