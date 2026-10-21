/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 毕业生就业统计。
 *
 * 抽出来的理由和第 1 刀抽 `scoreStats.js` 是同一条：**同一个数在两处各写一遍**。
 *
 *     // Graduate.vue:104-107
 *     const employed = store.graduate.filter(g => g.status !== '待就业' && g.status !== '未就业').length
 *     return Math.round(employed / totalCount.value * 100)
 *
 *     // ai/answerBuilders.js buildGraduate（同一段，注释写着"口径同 Graduate.vue:95-102"）
 *     const employed = list.filter(g => g.status !== '待就业' && g.status !== '未就业').length
 *     const rate = Math.round(employed / list.length * 100)
 *
 * 两处今天算出的是同一个数，所以没有任何测试会红 —— 这正是它危险的地方：
 * 页面上写着「就业率 76%」、AI 答出「落实率 76%」，用户对照着看是一致的，
 * 谁也不会去核对公式。等到哪天某个页面给「灵活就业」单独开一档、
 * 或者加一个「暂不就业」，改的只会是其中一处，两边就这么静默地分开，
 * 而分开之后**两边看起来都还是对的**。
 *
 * ── 口径（原样保留，本次不动）────────────────────────────────────
 * 「落实去向」= 状态**不是**待就业、也不是未就业。这是一个**黑名单**写法：
 * 状态为空、或者将来新增一个这里没列到的取值，都会被算成"已落实"。
 * 从数据上看这个偏保守的反面（宁可多算落实），但它是既有行为，
 * 页面与 AI 一直是这么算的，改它属于业务口径决策，不在重构范围内。
 * 这里只把这件事写下来，并给黑名单一个名字。
 */

/**
 * 不算"落实去向"的状态。
 *
 * 表单的可选值是「已签约 / 待就业 / 升学 / 创业 / 灵活就业 / 未就业」六个
 * （Graduate.vue 的 formFields），这里只列其中两个 —— 见上面那段说明，
 * 是有意按黑名单写的，不是漏了两个。
 */
export const NOT_EMPLOYED_STATUSES = ['待就业', '未就业']

/** 这条记录算不算"落实去向" */
/** @param {string} status */
export function isEmployed(status) {
  return !NOT_EMPLOYED_STATUSES.includes(status)
}

/**
 * 就业统计。`list` 传哪个范围进来就算哪个范围：
 *   · Graduate.vue 传的是**筛选后**的列表 —— 筛到某个班、某个状态，顶部那四个数
 *     就是这批人的（审查 C6 之前传的是全量，于是列表只剩 3 个人、上面还写着
 *     全年级的就业率，同一屏两个口径）；
 *   · AI 的 buildGraduate 传全量 —— 问的是"全年级落实情况"，与页面筛选无关。
 * 两处范围不同，但公式只有这一份。
 *
 * @returns {{total:number, signed:number, pending:number, employed:number, rate:number}}
 *   rate 是**整数百分数**；total 为 0 时返回 0（不是 NaN）——
 *   页面上会显示成「0%」，AI 侧则在更早一步就判了空数据、根本走不到这里。
 */
/** @param {any[]} list */
export function employmentStats(list) {
  const rows = Array.isArray(list) ? list : []
  const total = rows.length
  let signed = 0
  let pending = 0
  let employed = 0
  for (const g of rows) {
    const s = g && g.status
    if (s === '已签约') signed++
    if (s === '待就业') pending++
    if (isEmployed(s)) employed++
  }
  return {
    total,
    signed,
    pending,
    employed,
    rate: total ? Math.round(employed / total * 100) : 0
  }
}
