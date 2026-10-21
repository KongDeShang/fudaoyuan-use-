/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 输出守卫（第 1 期 · 幻觉防御的处置层）。
 *
 * 分工：verifier 只报「核对出哪些对不上」，这里决定「那该怎么办」。分开放的收益是
 * 同一次核对可以配两套策略：
 *   · 叙述路径（当前唯一调用方）：新数字 = 回退，因为它只是润色，错了不如不说；
 *   · Agent 路径（第 3 期）：新数字可以降级成「待核实」标注，因为多轮推理里确实会
 *     出现中间数字，全判回退会让 Agent 什么都答不出来。
 *
 * 三档处置与界面口径：
 *   pass      正常展示模型文本
 *   suspect   保留文字，把可疑数字标成「待核实」（本文件只给级别与原因，标注由界面做）
 *   rollback  整体回退到规则层原文 —— **宁可不润色，也不输出可能错的数字**
 */
import { verifyNarration } from './verifier'

/** kind → 级别。当前一律 rollback：这一层是润色，任何一处对不上都不值得冒险。 */
export const SEVERITY = {
  'unknown-number': 'rollback',
  'unit-mismatch': 'rollback',
  'direction-conflict': 'rollback',
  'entity-violation': 'rollback',
  invariant: 'rollback'
}

/** 级别 → 动作 */
export const ACTION = { pass: 'show', suspect: 'annotate', rollback: 'fallback' }

/**
 * @param {{text?:string, authority?:object, knownEntities?:string[], policy?:{unknownNumber?:'rollback'|'suspect'}}} [o]
 *   authority 是 buildAuthority() 的产出（见 verifier.js）；
 *   policy.unknownNumber 是新造数字的处置，默认回退（叙述路径的口径），
 *   Agent 路径可放宽成待核实。
 * @returns {{level:'pass'|'suspect'|'rollback', action:string, reasons:string[], issues:Array<any>}}
 */
export function guardNarration({ text, authority, knownEntities = [], policy } = {}) {
  const { issues } = verifyNarration({ text, authority, knownEntities })
  const unknownAs = (policy && policy.unknownNumber) === 'suspect' ? 'suspect' : 'rollback'
  const severity = /** @type {Record<string, string>} */ (SEVERITY)
  const graded = issues.map(issue => ({
    issue,
    level: issue.kind === 'unknown-number' ? unknownAs : (severity[issue.kind] || 'rollback')
  }))

  const level = graded.some(g => g.level === 'rollback')
    ? 'rollback'
    : graded.some(g => g.level === 'suspect') ? 'suspect' : 'pass'

  return {
    level,
    action: ACTION[level],
    reasons: [...new Set(graded.map(g => g.issue.kind))],
    issues
  }
}

/**
 * 级别 → 界面文案。与 narrateFallbackLabel 的措辞保持一致，
 * 免得同一次回退在气泡里出现两种说法。
 */
/** @param {any} level */
export function guardLabel(level) {
  // 文案与 narrateFallbackLabel 一致（那条用例盯着：同一次回退不能有两种说法）。
  // 措辞是"人的说法"，不带"改写/核对/校验"这类实现词 —— 见"像人一样说话"专项。
  if (level === 'rollback') return '另一版和原始内容对不上，就没有采用'
  if (level === 'suspect') return '另一版里有个数字我没法确认，先标一下'
  return ''
}