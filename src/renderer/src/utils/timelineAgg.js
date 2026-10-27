/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学生轨迹聚合（2.2）
 *
 * 把一名学生散落在各域的事件统一成一条按时间倒序的轨迹流：
 *   { time, type, title, desc, section }
 *
 * type 是聚合域（与抽屉页签定位的 section 一致），time 是归一化后的
 * 'YYYY-MM-DD'（无日期的事件不上轨迹）。组件层再按学年分组、按类型筛选。
 */
import { RECORD_SECTIONS, collectByStudent, recordDate, sortByDateDesc } from './studentProfile'

/** 类型中文名（筛选 chip 用） */
export const TYPE_LABELS = {
  talks: '谈心谈话',
  attendance: '考勤',
  focus: '学业预警',
  psych: '心理摸排',
  warnhelp: '困难帮扶',
  pcontact: '家长联系',
  discipline: '记过处分',
  honor: '荣誉',
  finance: '资助',
  compAwards: '科创获奖',
  party: '党团发展',
  org: '班团任职',
  graduate: '毕业',
  safety: '宿舍安全',
  leave: '假期动向',
  stay: '校外住宿',
  scores: '成绩'
}

/** 学年（9 月为学年分界）：'2025-09-01' → '2025-2026学年' */
export function yearOf(/** @type {any} */ dateStr) {
  const y = Number(String(dateStr).slice(0, 4))
  if (!Number.isFinite(y) || y < 1970) return '未知学年'
  const m = Number(String(dateStr).slice(5, 7))
  return (m >= 9 ? y : y - 1) + '-' + (m >= 9 ? y + 1 : y) + '学年'
}

/**
 * 聚合一名学生的全部轨迹事件（按时间倒序）。
 * @param {Object} student
 * @param {Object} store  Pinia store（或任何带这些集合的对象）
 */
export function buildStudentTimeline(student, store) {
  if (!student) return []
  /** @type {Record<string, any>} */
  const src = store || {}
  const events = []

  for (const section of RECORD_SECTIONS) {
    const list = collectByStudent(src[section.key], student)
    for (const record of list) {
      const date = recordDate(record, section.dateKeys)
      if (!date) continue
      events.push({
        time: date,
        type: section.key,
        recordId: record.id || '',
        title: section.title(record),
        desc: (section.fields || []).map((f) => f.get(record)).find(Boolean) || '',
        section: section.key
      })
    }
  }

  // 成绩：历次考试各是一条事件（无日期的不上轨迹）
  const scores = collectByStudent(src.scores, student)
  for (const s of scores) {
    const date = recordDate(s, ['date'])
    if (!date) continue
    events.push({
      time: date,
      type: 'scores',
      recordId: s.id || '',
      title: `${s.subject || '课程'} · ${s.score ?? '—'}分`,
      desc: s.term ? `学期：${s.term}` : '',
      section: 'scores'
    })
  }

  return sortByDateDesc(events, ['time'])
}

/** 按学年分组（保持时间倒序：学年新→旧，学年内事件新→旧） */
export function groupByYear(/** @type {any} */ events) {
  const groups = []
  const map = new Map()
  for (const ev of events) {
    const y = yearOf(ev.time)
    if (!map.has(y)) {
      map.set(y, { year: y, events: [] })
      groups.push(map.get(y))
    }
    map.get(y).events.push(ev)
  }
  return groups
}

/** 按类型筛选（types 为空 = 全部） */
export function filterByTypes(/** @type {any} */ events, /** @type {any} */ types) {
  if (!types || types.length === 0) return events
  const set = new Set(types)
  return events.filter((/** @type {any} */ e) => set.has(e.type))
}
