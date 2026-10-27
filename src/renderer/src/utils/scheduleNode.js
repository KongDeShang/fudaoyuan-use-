/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 日程（`store.node`）的读数口径。
 *
 * 这个集合只有工作任务页在用，但"一条日程占哪几天"这件事在页面上有四处：
 * 列表左侧的日期徽章、列表里的日期区间、月历格子、当日安排弹窗。四处各写一遍
 * 就是四次改错的机会（其中"缺开始日"那一版直接把一条日程说成「已结束」——
 * 见 `nodeState`）。
 *
 * ── 为什么有两个字段名 ──────────────────────────────────────────
 * 旧数据只有一个 `date`（一条日程一天），后来改成 `startDate` / `endDate`
 * （学校活动、假期是跨天的）。按仓库的 D2 规则（**读时回落，不做数据迁移**），
 * 老记录**不重写**，只是每次读的时候按 `startDate || date` 回落。真正把
 * `date` 落定成 `startDate` 的时机是"用户编辑了这一条"（见
 * `utils/normalize/schedule.js`）。
 */
import { today } from './dates'

/** 这条日程从哪天开始（新数据读 startDate，老数据读 date） */
export function nodeStart(/** @type {any} */ n) {
  return (n && (n.startDate || n.date)) || ''
}

/**
 * 这条日程到哪天结束。
 *
 * 没有结束日就回落成**开始日**（一天的事），而不是空串 —— 原先返回空串，
 * 于是"只有 startDate 的记录"在列表里被印成 `2026-10-05 ~ `（尾巴空着），
 * 日历上却按"只有一天"画，两处对同一条记录给出不同答案。
 */
export function nodeEnd(/** @type {any} */ n) {
  const s = nodeStart(n)
  return (n && (n.endDate || n.date)) || s
}

/** 列表里那行日期文字：一天的就写一天，跨天的写「起 ~ 止」 */
export function nodeRangeLabel(/** @type {any} */ n) {
  const s = nodeStart(n)
  const e = nodeEnd(n)
  if (!s) return ''
  return s === e ? s : `${s} ~ ${e}`
}

/** 某一天是否落在这条日程的区间里（没有开始日的记录不属于任何一天） */
export function nodeWithinRange(/** @type {any} */ n, /** @type {any} */ dateStr) {
  const s = nodeStart(n)
  if (!s || !dateStr) return false
  return s <= dateStr && dateStr <= nodeEnd(n)
}

/** 状态键 → 列表上那个小标签的字 */
export const NODE_STATE_LABELS = {
  ongoing: '进行中',
  upcoming: '未开始',
  done: '已结束',
  unscheduled: '日期待补'
}

/**
 * 这条日程现在处于哪一步。
 *
 * ⚠️ 缺开始日的记录**不是「已结束」**。原先第一句是 `if (!s) return 'done'`：
 * 一条还没排期的日程被判成"已经过去了"，灰着、也不再出现在日历或当日安排里
 * —— 用户看到的是"我明明建过这条日程，它怎么就结束了"。现在它单列一档
 * （`unscheduled`），列表上如实写「日期待补」。
 *
 * 老记录没有开始日又不该被当成"排期未定"的情况也有：`date` 回落接住了绝大多数
 * （只要那条记录有 date，`nodeStart` 就非空）。真正走到 `unscheduled` 的，
 * 是连 date 都没有的记录 —— 那确实只能说是待补。
 */
export function nodeState(/** @type {any} */ n, todayStr = today()) {
  const s = nodeStart(n)
  if (!s) return 'unscheduled'
  const e = nodeEnd(n)
  if (e && e < todayStr) return 'done'
  if (s > todayStr) return 'upcoming'
  return 'ongoing'
}
