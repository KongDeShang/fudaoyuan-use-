/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 按分组键把记录数成 `[{ key, label, count }]`。
 *
 * 「遍历累加 → Object.entries → 映射成 {key,label,count} → 排序」这十几行
 * 在本项目里出现了十几次（评优榜样两份、学科竞赛四份、困难认定两份、
 * 学生组织一份、心理台账两份……），每份只有 `keyOf` 和排序不同。
 * 抄十几遍的后果不是难看，是**改不了**：想统一加个"未分类"文案、
 * 或者换个排序规则，得挨个文件找。
 *
 * 两处刻意的写法：
 *
 * · 用 `Map` 而不是原来那种 `map[k] = (map[k] || 0) + 1` 的普通对象。
 *   普通对象的键是字符串，而且**数字样式的键会被提前并按数值排序**
 *   （`{'B班':1,'2022':1,'A班':1}` 遍历出来是 `2022, B班, A班`），
 *   Map 老老实实按插入顺序。因为每个调用点后面都紧跟着一次显式排序，
 *   这个差异在现有调用点上看不出来 —— 但下一个调用点未必会排序。
 *
 * · 默认排序用 `String(...)` 包一层：`label` 可能是数字（比如按周次分组
 *   的 `key`），直接 `.localeCompare` 会抛。
 *
 * @param {Array<any>} records          记录数组
 * @param {Function} keyOf         (记录) => 分组键；返回 null/undefined/'' 时
 *                                 默认归到 `key = null` 的一组，传 skipEmptyKey
 *                                 则直接跳过该条（心理台账按周/月分组就是这么做的：
 *                                 没有日期的记录不进任何时间节点）
 * @param {object} [options]
 * @param {Function} [options.labelOf] (键) => 显示文字，默认原样
 * @param {(a:any, b:any) => number} [options.sort] (a, b) => number；不传则按 label 升序。
 *   写成 `Function` 会让 `list.sort(sort)` 报错 —— sort 要的是**比较函数**这个具体签名，
 *   而不是泛指的函数（compare 默认的那个 byLabel 就是这个签名）。
 * @param {boolean} [options.skipEmptyKey] 键为空时是否跳过，默认 false
 */
export function groupCount(records, keyOf, { labelOf = (/** @type {any} */ k) => k, sort, skipEmptyKey = false } = {}) {
  const map = new Map()
  for (const r of records) {
    const k = keyOf(r)
    if (skipEmptyKey && !k) continue
    map.set(k, (map.get(k) || 0) + 1)
  }
  const list = [...map.entries()].map(([key, count]) => ({ key, label: labelOf(key), count }))
  return sort ? list.sort(sort) : list.sort((a, b) => String(a.label).localeCompare(String(b.label)))
}

/** 分组列表默认的排序：按显示文字升序（多数栏目都是这个） */
export const byLabel = (/** @type {any} */ a, /** @type {any} */ b) => String(a.label).localeCompare(String(b.label))
