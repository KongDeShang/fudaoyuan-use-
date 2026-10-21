/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 不变量检测（第 1 期 · 幻觉防御的第二块）。
 *
 * 这里检的是**不需要对照权威数据**就能判死的荒唐值：百分比不在 0~100、条数为负。
 * 与 verifier 的分工：verifier 说「这个数和权威对不上」，invariants 说「这个数本身就不成立」。
 * 前者要另一份数据才判得了，后者光看这一句就知道。
 *
 * 刻意保持**窄**：宁可漏判，不可误判 —— 误判会把一句正常叙述判成回退，
 * 而叙述层是锦上添花，宁可少说。
 */

const PERCENT_UNITS = new Set(['%', '％'])
const COUNT_UNITS = new Set(['人', '名', '次', '条', '门', '个', '小时', '分钟', '天', '周', '节', '元', '岁', '届', '次/人'])

/**
 * @param {Array<any>} assertions extractAssertions() 的产出
 * @returns {{violations: Array<{kind:string, raw:string, detail:string}>}}
 */
export function checkInvariants(assertions: any) {
  const violations = []
  for (const a of Array.isArray(assertions) ? assertions : []) {
    if (!Number.isFinite(a.value)) continue
    if (PERCENT_UNITS.has(a.unit)) {
      // 百分比是「部分占整体」，负数或超过 100 都不成立
      if (a.value < 0 || a.value > 100) {
        violations.push({ kind: 'percent-range', raw: a.raw + a.unit, detail: '百分比应在 0~100 之间' })
      }
      continue
    }
    if (COUNT_UNITS.has(a.unit) && a.value < 0) {
      violations.push({ kind: 'negative-count', raw: a.raw + a.unit, detail: '数量不能是负数' })
    }
  }
  return { violations }
}