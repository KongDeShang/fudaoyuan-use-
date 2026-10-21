/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 数字断言提取（第 1 期 · 幻觉防御的第一块）。
 *
 * 与 narrateValidators.extractNumbers 的区别：那个只取「有哪些数字」（用于集合包含判断），
 * 这个还要取出**数字周围的语义** —— 单位、所在句子、以及句子里有没有方向词。
 * 单位错了（15% 写成 15 人）和方向错了（下降写成上升）都是「数字对但事实错」，
 * 只比对数字集合这两类一个都拦不住。
 *
 * 纯函数、零依赖：给它一段文字就能断言结果（tests/numberAssertions.test.js）。
 */

/** 认识的单位。**长的排前面**：'个百分点' 必须先于 '个' 命中，否则会切出一个假单位。 */
export const UNITS = [
  '个百分点', '次/人',
  // 「人次 / 科次 / 门次」必须在「人」「科」「门」之前：不然 '3 人次' 会被切成单位「人」，
  // 于是「3 人」与「3 人次」在核对时看不出区别 —— 而工具层自己就输出这些单位。
  '人次', '科次', '门次',
  '小时', '分钟', '%', '％',
  '人', '名', '次', '条', '门', '个', '分', '天', '周', '节', '元', '岁', '届'
]

const NUM_RE = /-?\d+(?:\.\d+)?/g

/** 拆句：数字的「上下文」就是它所在的那一句 */
export function splitSentences(text: any) {
  return String(text || '')
    .split(/[。！？；\n]/)
    .map(s => s.trim())
    .filter(Boolean)
}

/** 紧跟在数字后面的单位（没有就返回空串） */
function unitAfter(text: any, end: any) {
  // **先跳过空白**：中文里「30 人」「3 个百分点」几乎总是带一个空格，
  // 不跳的话单位全是空串 —— 而单位核对正是这一层存在的理由（15% 与 15 人）。
  const rest = String(text).slice(end, end + 8).replace(/^[\s\u3000]+/, '')
  for (const u of UNITS) if (rest.startsWith(u)) return u
  return ''
}

/** 数字所在的那一句 */
function sentenceOf(text: any, index: any) {
  const s = String(text)
  let start = 0
  for (let i = index - 1; i >= 0; i--) {
    if ('。！？；\n'.includes(s[i])) { start = i + 1; break }
  }
  let end = s.length
  for (let i = index; i < s.length; i++) {
    if ('。！？；\n'.includes(s[i])) { end = i; break }
  }
  return s.slice(start, end).trim()
}

/**
 * 抽出全部数字断言。
 * @returns {Array<{raw:string, value:number, unit:string, sentence:string, index:number}>}
 */
export function extractAssertions(text: any) {
  const s = String(text || '')
  const out = []
  NUM_RE.lastIndex = 0
  let m
  while ((m = NUM_RE.exec(s)) !== null) {
    const raw = m[0]
    out.push({
      raw,
      value: Number(raw),
      unit: unitAfter(s, m.index + raw.length),
      sentence: sentenceOf(s, m.index),
      index: m.index
    })
  }
  return out
}

/** 方向词。窄表：只收明确表示趋势的词，不收「变化」「调整」这类中性词。 */
export const UP_WORDS = ['上升', '增加', '提高', '增长', '升高', '提升', '上涨', '上升']
export const DOWN_WORDS = ['下降', '减少', '降低', '下滑', '回落', '下跌', '走低']
export const FLAT_WORDS = ['持平', '不变', '持平', '没有变化']

/** 一句话里的方向。同时出现相反方向时返回 ''（说不清就不判，宁可不判也不误判）。 */
export function directionIn(sentence: any) {
  const s = String(sentence || '')
  const up = UP_WORDS.some(w => s.includes(w))
  const down = DOWN_WORDS.some(w => s.includes(w))
  if (up && down) return ''
  if (up) return 'up'
  if (down) return 'down'
  if (FLAT_WORDS.some(w => s.includes(w))) return 'flat'
  return ''
}