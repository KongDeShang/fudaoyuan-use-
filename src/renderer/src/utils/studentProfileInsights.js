/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { PROFILE_TABS, RECORD_SECTIONS, recordDate } from './studentProfile'

/**
 * 学生档案的“事实 → 风险 → 行动”补充层。
 *
 * 只做确定性计算，不碰 store、不碰 Vue：
 *   · 资料完整度与缺口
 *   · 最近一次变化
 *   · 四个记录模块的最近一条与待跟进状态
 *   · 时间线的模块 / 时间筛选
 *   · 最多三条下一步建议
 */

const KEY_FIELDS = [
  { key: 'name', label: '姓名', get: (/** @type {any} */ s) => s?.name },
  { key: 'studentNo', label: '学号', get: (/** @type {any} */ s) => s?.studentNo },
  { key: 'class', label: '班级', get: (/** @type {any} */ s) => s?.class },
  { key: 'major', label: '专业', get: (/** @type {any} */ s) => s?.major },
  { key: 'phone', label: '联系电话', get: (/** @type {any} */ s) => s?.phone || s?.tel || s?.mobile },
  { key: 'homeAddr', label: '家庭住址', get: (/** @type {any} */ s) => s?.homeAddr || s?.address },
  { key: 'emergency', label: '紧急联系人', get: (/** @type {any} */ s) => s?.emergencyContact || s?.emergencyPhone }
]

/** 画像页只展示四个“记录模块”；成绩单独在成绩页签，不混进来。 */
const MODULE_KEYS = ['care', 'awards', 'growth', 'life']

/** 记录域 → 全局模块页。用于“在模块页查看”这一条弱入口。 */
/** @type {Record<string, string>} */
const SOURCE_PATHS = {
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
  party: '/party',
  org: '/org',
  graduate: '/graduate',
  safety: '/safety',
  leave: '/leave',
  stay: '/stay',
  scores: '/scores',
  zongce: '/scores'
}

/**
 * 时间筛选。`days` 为 null 时按“本学年”处理（9 月 1 日到次年 8 月 31 日），
 * 这样和学校的工作节奏一致，而不是按自然年把 9 月切成两段。
 */
export const TIMELINE_RANGES = [
  { key: 'all', label: '全部' },
  { key: '30d', label: '近 30 天', days: 30 },
  { key: '90d', label: '近 90 天', days: 90 },
  { key: 'year', label: '本学年' }
]

/** 模块下拉的选项（空 key = 全部）。 */
export const TIMELINE_MODULES = [
  { key: '', label: '全部模块' },
  ...MODULE_KEYS.map(key => ({
    key,
    label: PROFILE_TABS.find(tab => tab.name === key)?.label || key
  })),
  { key: 'scores', label: '成绩' }
]

/**
 * @param {Record<string, any>} student
 * @param {Record<string, any>} profile
 */
export function profileCompleteness(student, profile) {
  const fields = KEY_FIELDS.map(f => ({ key: f.key, label: f.label, ok: !!f.get(student) }))
  fields.push({
    key: 'family',
    label: '家庭情况',
    ok: Array.isArray(profile?.family?.members) && profile.family.members.length > 0
  })
  const ok = fields.filter(f => f.ok).length
  return {
    percent: Math.round((ok / fields.length) * 100),
    ok,
    total: fields.length,
    missing: fields.filter(f => !f.ok).map(f => f.label)
  }
}

/** 最近一次有日期的档案变化；没有就返回空串。
 * @param {any} profile
 */
export function latestProfileChange(profile) {
  const item = profile?.timeline?.[0]
  if (!item) return ''
  return [item.date, item.sectionLabel, item.title].filter(Boolean).join(' · ')
}

/** @param {any} record */
function isCrisisRecord(record) {
  const level = String(record?.level || record?.riskLevel || '')
  return level === '危机' || level === '高危'
}

const PENDING_STATUS = new Set([
  '预警中', '处理中', '待审批', '申请中', '已上报', '离校', '延迟返校', '待就业', '未就业'
])

/**
 * 这条记录是否还需要辅导员跟进。
 *
 * 只认数据里明确写出来的状态，不靠日期猜：
 *   · 谈话 / 心理有 followUp 标记，未完成才算；
 *   · 其余模块只在状态明确落在“处理中”这一类时才算。
 * 这样模块卡上的“待跟进 2”是可以点回具体记录的，而不是一个模糊的估算。
 * @param {any} sectionKey
 * @param {any} record
 */
export function isRecordPending(sectionKey, record) {
  if (!record) return false
  if (sectionKey === 'talks' || sectionKey === 'psych') {
    return !!record.followUp && !record.followUpDone && !record.relieved
  }
  if (sectionKey === 'focus') {
    return PENDING_STATUS.has(String(record.status || '')) && !record.endDate
  }
  return PENDING_STATUS.has(String(record.status || ''))
}

/**
 * 四个记录模块的摘要：条数、最近一条、待跟进数。
 *
 * @param {Record<string, any>} profile
 * @param {{ today?: string }} [opts]
 */
export function moduleSummaries(profile, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const records = profile?.records || {}
  return MODULE_KEYS.map(key => {
    const tab = PROFILE_TABS.find(t => t.name === key)
    const sections = RECORD_SECTIONS.filter(s => s.tab === key)
    const entries = []
    for (const section of sections) {
      for (const record of records[section.key] || []) {
        entries.push({ section, record })
      }
    }
    entries.sort((a, b) => {
      const da = recordDate(a.record, a.section.dateKeys)
      const db = recordDate(b.record, b.section.dateKeys)
      if (!da && !db) return 0
      if (!da) return 1
      if (!db) return -1
      return db.localeCompare(da)
    })
    const latestEntry = entries[0] || null
    const pending = entries.filter(({ section, record }) => isRecordPending(section.key, record)).length
    return {
      key,
      label: tab?.label || key,
      count: entries.length,
      pending,
      latest: latestEntry ? {
        date: recordDate(latestEntry.record, latestEntry.section.dateKeys),
        title: latestEntry.section.title(latestEntry.record),
        section: latestEntry.section.key,
        sectionLabel: latestEntry.section.label
      } : null,
      gap: entries.length ? '' : '暂无记录'
    }
  })
}

/** 某个模块的第一个记录域；没有记录时用它把用户带到该页签。
 * @param {any} moduleKey
 */
export function firstSectionOfModule(moduleKey) {
  return RECORD_SECTIONS.find(section => section.tab === moduleKey)?.key || ''
}

/** 记录域对应的全局模块页；没有登记就返回空串，不猜。
 * @param {any} sectionKey
 */
export function sourcePathOfSection(sectionKey) {
  return SOURCE_PATHS[sectionKey] || ''
}

/** @param {any} value */
function localDate(value) {
  const text = String(value || '').slice(0, 10)
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return null
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

/**
 * @param {any} date
 * @param {any} days
 */
function addDays(date, days) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  copy.setDate(copy.getDate() + days)
  return copy
}

/** @param {any} date */
function dateText(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-')
}

/**
 * 时间线筛选：模块 + 时间范围。
 *
 * 入参事件既可以是 `{ date, section, ... }`（画像页近期动态），
 * 也可以是 `{ time, section, ... }`（完整轨迹）。不修改原数组。
 *
 * @param {Array<Record<string, any>>} events
 * @param {{ module?: string, range?: string, today?: string }} [opts]
 */
export function filterTimelineEvents(events, { module = '', range = 'all', today = dateText(new Date()) } = {}) {
  const list = Array.isArray(events) ? events : []
  const todayDate = localDate(today) || new Date()
  let start = null
  let end = null
  const selected = TIMELINE_RANGES.find(item => item.key === range)
  if (selected && typeof selected.days === 'number') {
    start = addDays(todayDate, -selected.days)
    end = todayDate
  } else if (range === 'year') {
    const year = todayDate.getMonth() + 1 >= 9 ? todayDate.getFullYear() : todayDate.getFullYear() - 1
    start = new Date(year, 8, 1)
    end = new Date(year + 1, 7, 31)
  }

  return list.filter(event => {
    if (module) {
      const section = RECORD_SECTIONS.find(item => item.key === event.section)
      const eventModule = event.section === 'scores' ? 'scores' : (section?.tab || '')
      if (eventModule !== module) return false
    }
    if (!start || !end) return true
    const eventDate = localDate(event.date || event.time)
    if (!eventDate) return false
    return eventDate >= start && eventDate <= end
  })
}

/**
 * @param {{
 *   student: Record<string, any>,
 *   profile: Record<string, any>,
 *   absentCount?: number,
 *   today?: string
 * }} input
 */
export function nextActionsForStudent({ student, profile, absentCount = 0, today = new Date().toISOString().slice(0, 10) }) {
  const out = []
  const talks = /** @type {any[]} */ (Array.isArray(profile?.records?.talks) ? profile.records.talks : [])
  const psych = /** @type {any[]} */ (Array.isArray(profile?.records?.psych) ? profile.records.psych : [])
  const overdue = talks.filter(t =>
    t?.followUp && !t.followUpDone && t.followUpDate && String(t.followUpDate) < today
  )

  if (overdue.length) {
    out.push({
      key: 'talk-follow',
      label: '处理逾期的谈话回访',
      hint: `${overdue.length} 条已逾期`,
      section: 'talks',
      tone: 'danger'
    })
  }
  if (psych.some(isCrisisRecord)) {
    out.push({
      key: 'psych-crisis',
      label: '查看心理关注记录',
      hint: '存在危机 / 高危记录',
      section: 'psych',
      tone: 'danger'
    })
  }
  if (absentCount > 0) {
    out.push({
      key: 'attendance',
      label: '查看考勤异常',
      hint: `${absentCount} 次缺勤`,
      section: 'attendance',
      tone: 'warn'
    })
  }

  const completeness = profileCompleteness(student, profile)
  if (completeness.missing.length) {
    out.push({
      key: 'missing',
      label: '补齐档案资料',
      hint: completeness.missing.slice(0, 2).join('、'),
      section: 'basics',
      tone: 'warn'
    })
  }
  if (!talks.length) {
    out.push({
      key: 'first-talk',
      label: '安排一次谈心谈话',
      hint: '档案里还没有谈话记录',
      section: 'talks',
      tone: 'info'
    })
  }

  return out.slice(0, 3)
}
