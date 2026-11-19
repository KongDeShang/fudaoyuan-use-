/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 导入摘要的纯计算（「最后一厘米」批次 6.1 / 6.2）。
 *
 * 这些数字以前只存在于 ImportDialog 的模板表达式里，行为没法单独测；
 * 抽成纯函数后，把「自动匹配了几列」「跳过行按什么原因分布」钉下来。
 */

/**
 * 对列这一步的自动匹配统计。
 *
 * @param {Array<any>} columns 列映射数组（{field, mappedBy, ...}）
 * @returns {{auto: number, pending: number}}
 *   auto：按列名自动认出的列数（精确/常用叫法/记住的叫法）；
 *   pending：还没指向任何字段、需要人确认的列数。
 */
export function autoMatchStats(columns) {
  const list = Array.isArray(columns) ? columns : []
  const auto = list.filter((c) => c && c.field && ['exact', 'contains', 'remembered'].includes(c.mappedBy)).length
  const pending = list.filter((c) => !(c && c.field)).length
  return { auto, pending }
}

/**
 * 跳过行按原因分桶（结果页顶部摘要用）。
 *
 * 只报前 `max` 类（按数量降序），其余并成「其他 N 行」——跳过原因可能有
 * 十几种，全部铺开会把摘要卡撑成清单；想看每一行的原因仍走「导出跳过行 CSV」。
 *
 * @param {Array<any>} rows 跳过行（{reason|message, ...}）
 * @param {number} [max]
 * @returns {Array<string>} 如 ['缺少必填字段 5 行', '班级不一致 2 行']
 */
export function skipReasonBreakdown(rows, max = 3) {
  const list = Array.isArray(rows) ? rows : []
  const count = new Map()
  for (const r of list) {
    const reason = String((r && (r.reason || r.message)) || '').trim() || '其他'
    count.set(reason, (count.get(reason) || 0) + 1)
  }
  const entries = [...count.entries()].sort((a, b) => b[1] - a[1])
  const keep = Math.max(1, Math.floor(Number.isFinite(max) ? /** @type {number} */ (max) : 3))
  const head = entries.slice(0, keep)
  const rest = entries.slice(keep).reduce((sum, entry) => sum + entry[1], 0)
  const parts = head.map(([reason, n]) => `${reason} ${n} 行`)
  if (rest > 0) parts.push(`其他 ${rest} 行`)
  return parts
}
