/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 竞赛类别的读数（批次七 · 7F）。
 *
 * ── 为什么要有这个文件 ────────────────────────────────────────────────
 * 竞赛类别在库里是**一个**字段：`compClass`，取值 `A1`…`C3`
 * （见 constants/status.js 的 COMP_CLASSES）。而用户嘴里的类别是两个维度：
 * 「A 类」是等级档次、「1 级」是档内细分。计划里那句
 * 「类别（A/B/C 类 + A1/A2/A3 级）」说的就是这件事。
 *
 * 把它拆成两个字段是**错的**：那要迁移全部历史数据，而且 `A1` 与
 * `{letter:'A', level:'1'}` 两份真相并存，迟早对不上（"一件事只在一处定义"）。
 * 所以存储形状一个字节不动，**读数**在这里算：
 *   compClassLabel('A1')  →  'A 类 · 1 级'
 *   compClassKind('A1')   →  'A 类'
 * 徽标上仍然印原始编码（用户填的就是它、文件里也这么写），
 * 可读的那份跟在旁边 —— 两者都在，谁也不用去猜。
 */

/** 认得出的编码：一个 A–C 的大写字母 + 一个 1–3 的数字 */
const CODE_RE = /^([ABC])([1-3])$/

/**
 * 把 'A1' 拆成 { letter:'A', level:'1' }。
 *
 * 认不出来就返回 null，**不做任何猜测**：库里的老数据允许是
 * 自由文本（这个字段一向是可选的），把 '国家级' 硬拆成字母数字
 * 只会造出一个假类别。
 *
 * @param {string} code
 * @returns {{letter: string, level: string}|null}
 */
export function splitCompClass(code) {
  const m = CODE_RE.exec(String(code ?? '').trim().toUpperCase())
  return m ? { letter: m[1], level: m[2] } : null
}

/**
 * 可读的类别名：'A1' → 'A 类 · 1 级'。
 * 认不出来的原样返回（空的就是空的，界面上该显示"未填"由调用方决定）。
 */
/** @param {any} code */
export function compClassLabel(code) {
  const raw = String(code ?? '').trim()
  const parts = splitCompClass(raw)
  if (!parts) return raw
  return `${parts.letter} 类 · ${parts.level} 级`
}

/** 只取档位那一半：'A1' → 'A 类'。用来按大类分组或做徽标配色 */
/** @param {any} code */
export function compClassKind(code) {
  const parts = splitCompClass(code)
  return parts ? `${parts.letter} 类` : ''
}

/**
 * 徽标的样式档：A / B / C 三档用三种颜色，认不出来的走默认档。
 * 返回的是一个后缀（`comp-class-tag--a`），配色写在样式表里。
 */
/** @param {any} code */
export function compClassTone(code) {
  const parts = splitCompClass(code)
  return parts ? parts.letter.toLowerCase() : 'x'
}

/** 这个编码是不是"库里认得的"形式 —— 录入时给个提示用，不拦保存 */
/** @param {any} code */
export function isKnownCompClass(code) {
  return splitCompClass(code) !== null
}
