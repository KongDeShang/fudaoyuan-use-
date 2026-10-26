// @ts-check

/**
 * keep-alive 白名单的**单一事实源**与内存预算（P4-1）。
 *
 * 31 个视图全常驻内存代价太大，所以只缓存「数据量大、状态多、回来不想重算」的
 * 列表页。这里的预算就是量化的上限：往白名单里加一个名字，等于多常驻一个列表页的
 * 筛选词、滚动位置、视图模式与其 DOM —— 必须显式放宽预算，而不是悄悄涨到十个。
 */

export const KEEP_ALIVE_VIEWS = ['Students', 'Scores', 'Talks', 'Warnhelp', 'Attendance']

/** 白名单上限：超过它说明有人没想清楚「到底哪些列表值得常驻」。 */
export const KEEP_ALIVE_BUDGET = 8

/**
 * 内存预算报告（纯函数，供诊断/测试用）。
 * @param {string[]} [views]
 * @param {number} [budget]
 */
export function keepAliveBudgetReport(views = KEEP_ALIVE_VIEWS, budget = KEEP_ALIVE_BUDGET) {
  const list = Array.isArray(views) ? views : []
  const count = new Set(list.map(String).filter(Boolean)).size
  return {
    count,
    budget,
    within: count <= budget,
    headroom: Math.max(0, budget - count)
  }
}

/**
 * 校验每个白名单名字都有对应的真实视图组件名（`defineOptions({ name })`）。
 * `knownNames` 由测试/调用方从路由与视图源码收集。
 * @param {string[]} views
 * @param {Set<string>|string[]} knownNames
 * @returns {string[]} 找不到对应视图的名字
 */
export function keepAliveMissingViews(views, knownNames) {
  const known = knownNames instanceof Set
    ? knownNames
    : new Set(Array.isArray(knownNames) ? knownNames : [])
  return [...new Set((Array.isArray(views) ? views : []).map(String).filter(Boolean))]
    .filter(name => !known.has(name))
}
