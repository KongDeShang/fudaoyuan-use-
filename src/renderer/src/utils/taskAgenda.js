/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 任务页右侧议程（批次 F）。
 *
 * 日历格子回答"哪天有事"，议程回答"接下来要处理什么"。两者必须读同一批
 * `store.node` / `store.tasks`，口径在 calendarGrid / taskStats 里各有一份，
 * 这里只做**分桶**，不重新定义"跨日/逾期/未排期"。
 *
 * 四个桶：
 *   · selectedDay —— 选中那天要处理的事（日程落在区间内 + 当天/逾期备忘）
 *   · nextSevenDays —— 选中之后 7 天内开始的事，按日期分组
 *   · later —— 7 天之后才开始的（限量，别让默认页过长）
 *   · unscheduled —— 没填开始日期的日程（最该被安排的一类，单列出来）
 */
import { addDays, today } from './dates'
import { nodeStart, nodeWithinRange } from './scheduleNode'
import { memoOnDay } from './taskStats'

/** 未来 7 天的天数跨度（选中日不算，从次日开始数） */
export const AGENDA_NEAR_DAYS = 7
/** "更远"这一桶最多放几条，超出丢弃（那条完整的日程列表仍在页面"查看全部"里） */
export const AGENDA_LATER_LIMIT = 12

const scheduleItem = (/** @type {any} */ n) => ({ kind: 'schedule', ...n })
const memoItem = (/** @type {any} */ t) => ({ kind: 'memo', ...t })

/**
 * @param {string} dateStr 候选日期（开始日或截止日）
 * @param {string} selected 选中日
 * @returns {'next'|'later'|'none'} 落在"近 7 天"还是"更远"；<=选中日或非法算 none
 */
function futureBucket(dateStr, selected) {
  if (!dateStr || !selected || String(dateStr) <= String(selected)) return 'none'
  const limit = addDays(selected, AGENDA_NEAR_DAYS)
  if (!limit) return 'none'
  return String(dateStr) <= String(limit) ? 'next' : 'later'
}

/**
 * 议程分桶。纯函数：不读 store，由调用方把 `node` / `tasks` 传进来。
 *
 * @param {{
 *   nodes?: any[],
 *   tasks?: any[],
 *   selectedDate?: string,
 *   todayStr?: string,
 *   category?: string,
 *   laterLimit?: number
 * }} input
 */
export function taskAgenda({
  nodes = [],
  tasks = [],
  selectedDate = '',
  todayStr = today(),
  category = '',
  laterLimit = AGENDA_LATER_LIMIT
} = {}) {
  const sel = String(selectedDate || '').trim()
  const selectedDay = []
  const nextMap = new Map()
  const later = []
  const unscheduled = []

  const nodeList = category
    ? nodes.filter(n => n && n.category === category)
    : nodes

  for (const n of nodeList) {
    if (!n) continue
    // 选中当天（含跨日日程盖住这一天的情况）
    if (nodeWithinRange(n, sel)) {
      selectedDay.push(scheduleItem(n))
      continue
    }
    const start = nodeStart(n)
    if (!start) {
      unscheduled.push(scheduleItem(n))
      continue
    }
    const bucket = futureBucket(start, sel)
    if (bucket === 'next') {
      if (!nextMap.has(start)) nextMap.set(start, [])
      nextMap.get(start).push(scheduleItem(n))
    } else if (bucket === 'later' && later.length < laterLimit) {
      later.push(scheduleItem(n))
    }
    // start <= 选中日但没盖住选中日 = 已过去，不进议程
  }

  for (const t of tasks) {
    if (!t) continue
    if (memoOnDay(t, sel, todayStr)) {
      selectedDay.push(memoItem(t))
      continue
    }
    const due = t.dueDate
    if (!due) continue
    const bucket = futureBucket(due, sel)
    if (bucket === 'next') {
      if (!nextMap.has(due)) nextMap.set(due, [])
      nextMap.get(due).push(memoItem(t))
    } else if (bucket === 'later' && later.length < laterLimit) {
      later.push(memoItem(t))
    }
  }

  const nextSevenDays = [...nextMap.entries()]
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    .map(([date, items]) => ({ date, items }))

  return { selectedDay, nextSevenDays, later, unscheduled }
}
