/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { toDateStr } from './dates'

/**
 * 谈心谈话页顶上那五个数（总记录 / 本月 / 待回访 / 回访逾期 / 覆盖学生）
 * 与「谈话数据分析」面板共用的一份口径。
 *
 * 以前这五个数各自写一遍 filter，面板与统计条**又各写一遍**，而且读的都是
 * store.talks 全量 —— 页面上筛到某个班，下面的卡片只剩一个班，
 * 顶上「总记录 128 · 覆盖学生 45」纹丝不动。同一屏上两个数字并存，
 * 用户没法判断哪个是真的（审查 C6）。面板的 hint 写着「全部谈话」，
 * 那才是**有意**读全量的那一处。
 *
 * 所以这里只认「一份记录数组」：页面把哪个范围传进来就算哪个范围 ——
 * 顶部统计传筛选后的结果，分析面板传全量，各自与自己下方的东西对得上。
 *
 * 顺带把「逾期」的判定收成一处：原先 Talks.vue 里嵌着两个小函数，
 * 而 utils/alertRules.js、utils/studentTags.js、utils/ai/answerBuilders.js
 * 里还各有一份同样的式子。本次只收这一页用到的（那三处的输入与告警 / 标签
 * 口径绑在一起，留待单独一刀，不顺手改）。
 */

/** 需回访、还没回访、且回访日期已过 → 逾期。日期为空不算逾期 */
/** @param {any} talk */
export function isFollowUpOverdue(talk, todayStr = toDateStr()) {
  if (!talk || !talk.followUp || talk.followUpDone) return false
  return !!talk.followUpDate && talk.followUpDate < todayStr
}

/**
 * 逾期天数（未逾期 / 无日期返回 0）。
 *
 * 按**日期**算，不把时分秒算进去：同一天相减永远是 0 天。原来用的是
 * `Date.now()` 减回访日当天零点，结果随"现在几点"浮动 —— 早上打开是
 * "逾期 1 天"、下午同一份数据还是 1 天，但差值其实差了十几个小时；
 * 跨到第二天又会突然多一天。两个日期相减没有这个问题。
 */
/** @param {any} talk */
export function followUpOverdueDays(talk, todayStr = toDateStr()) {
  if (!talk || !talk.followUpDate) return 0
  const days = Math.floor((dayStart(todayStr) - dayStart(talk.followUpDate)) / 86400000)
  return days > 0 ? days : 0
}

/** 'YYYY-MM-DD' → 当天零点的毫秒数（本地时区） */
/** @param {any} dateStr */
function dayStart(dateStr) {
  return new Date(`${dateStr}T00:00:00`).getTime()
}

/**
 * 一份谈话记录的几个数。
 *
 * @param {Array<any>} list 记录数组（全量或筛选后的子集都行，见文件头）
 * @param {string} [todayStr] 今天，默认现取；测试里注入固定值
 * @returns {{total:number, month:number, followUp:number, overdue:number, students:number}}
 */
export function talkStats(list, todayStr = toDateStr()) {
  const rows = Array.isArray(list) ? list : []
  const month = String(todayStr).slice(0, 7)
  return {
    total: rows.length,
    // 「本月」按自然月口径：只比 'YYYY-MM' 前缀，不解析日期
    month: rows.filter(t => String((t && t.date) || '').startsWith(month)).length,
    followUp: rows.filter(t => t && t.followUp && !t.followUpDone).length,
    overdue: rows.filter(t => isFollowUpOverdue(t, todayStr)).length,
    // 覆盖学生数按姓名去重；没有姓名的记录不算一个"学生"
    students: new Set(rows.map(t => t && t.studentName).filter(Boolean)).size
  }
}
