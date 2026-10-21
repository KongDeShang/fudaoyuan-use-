/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 用户可见文案的风格守卫（v2.7.1 · B3）。
 *
 * 只改“怎么说”，不改数字、姓名、班级和结论。它的职责是去掉工程词、
 * 客服腔和机械收尾，并把连续出现的固定开场白压下去。
 */

import { isWhitelistedEmoji } from './expressionDensity'

export const ENGINEERING_TERMS = [
  '本机数据',
  '规则引擎',
  '权威结论',
  '当前档位',
  '执行足迹',
  '模型兜底'
]

export const CUSTOMER_PHRASES = [
  '很高兴为您服务',
  '请问还有什么可以帮您',
  '作为AI',
  '作为 AI',
  '作为一个AI语言模型',
  '本助手'
]

/** @type {Array<[RegExp, string]>} */
const REPLACEMENTS = [
  // 2026-10-22：用户要的是事实，不是“我正在汇报”的后台腔。
  [/^(?:查到了|我看了一下|帮你理了一下|这边看到|简单说)[，,、\s]*/g, ''],
  [/^已录入\s*\d+\s*条[^，,。\n]*[，,]\s*/g, ''],
  [/我能直接答本机数据[：:]/g, '我平时能帮你查：'],
  [/本机数据/g, '工作台里的记录'],
  [/规则引擎/g, '工作台'],
  [/权威结论/g, '这份结果'],
  [/当前档位/g, '现在用的版本'],
  [/执行足迹/g, '处理过程'],
  [/模型兜底/g, '备用回答'],
  [/很高兴为您服务[。！!，,\s]*/g, ''],
  [/请问还有什么可以帮您[？?。.\s]*/g, ''],
  [/作为一个?AI语言模型[，,、\s]*/gi, ''],
  [/作为\s*AI[，,、\s]*/gi, ''],
  [/本助手/g, '我'],
  [/还需要我做什么吗[？?。.\s]*/g, ''],
  [/还有什么需要我做的吗[？?。.\s]*/g, ''],
  [/希望(?:以上回答|这些信息)(?:对您|对你)有帮助[。！!\s]*/g, ''],
  // 8B 样本里反复出现的客服式收尾：给完一句“要回工作台查”之后，再追一句
  // “需要我帮你梳理查询步骤吗”。它没有带来新信息，只把回答又推回给用户。
  [/需要我帮你(?:梳理|整理|定位|找|查看)(?:一下)?(?:查询|查看|查找|入口|路径)?的?(?:步骤|流程)?吗[？?。.\s]*/g, ''],
  [/如果你需要[，,]?(?:我)?可以(?:帮你|为你)(?:梳理|整理)(?:一下)?[^。！？\n]*[。！？]?/g, ''],
  [/如果需要[，,]?(?:我)?可以(?:帮你|为你)(?:整理|梳理|定位)[^。！？\n]*[。！？]?/g, ''],
  [/如果(?:你)?还有其他问题[，,]?(?:也)?可以(?:随时)?(?:告诉我|问我|联系我)[。！？]?/g, ''],
  [/或者联系(?:教务|相关)(?:部门|老师|处)[^。！？\n]*[。！？]?/g, ''],
  // 括号里的“可再沟通 / 可以再聊 / 随时告诉我”与正文无关，读起来像客服附注。
  [/[（(][^）)]{0,24}(?:可再沟通|可以再聊|可以再问|随时告诉我|随时问我)[^）)]*[）)]/g, '']
]

/** @param {string} text */
export function countQuestions(text) {
  // 用户原话被复述在「」里时，里面的问号不算“又追问了一次”。
  const visible = String(text || '').replace(/「[^」]*」|“[^”]*”|『[^』]*』|`[^`]*`/g, '')
  return (visible.match(/[？?]/g) || []).length
}

/** @param {string} text */
export function countEmoji(text) {
  return (String(text || '').match(
    /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu
  ) || []).length
}

/** @param {string} text */
export function styleViolations(text) {
  const s = String(text || '')
  const out = []
  for (const term of ENGINEERING_TERMS) if (s.includes(term)) out.push(`engineering:${term}`)
  for (const phrase of CUSTOMER_PHRASES) if (s.includes(phrase)) out.push(`customer:${phrase}`)
  if (/^(查到了|我看了一下|帮你理了一下|这边看到|简单说)/.test(s)) out.push('opening:workflow')
  if (/已录入\s*\d+\s*条/.test(s)) out.push('opening:volume')
  if (/还需要我做什么吗/.test(s)) out.push('closing:repeat-ask')
  if (countQuestions(s) > 1) out.push('question:multiple')
  return out
}

/**
 * 清理用户可见文案。fact-safe：只替换固定语气词和工程词。
 *
 * @param {string} text
 * @param {{maxQuestions?:number, maxEmoji?:number}} [opts]
 */
export function guardStyle(text, opts = {}) {
  let s = String(text || '')
  const before = styleViolations(s)
  for (const [re, to] of REPLACEMENTS) s = s.replace(re, to)
  s = s
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  // 表情只做密度守卫，不主动添加。严肃场景由调用方把 maxEmoji 设为 0。
  const maxEmoji = Number.isFinite(opts.maxEmoji) ? Math.max(0, Number(opts.maxEmoji)) : 1
  let keptEmoji = 0
  s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, (e) => {
    if (!isWhitelistedEmoji(e)) return ''
    keptEmoji += 1
    return keptEmoji <= maxEmoji ? e : ''
  }).replace(/[ \t]{2,}/g, ' ').trim()

  const remaining = styleViolations(s)
  return {
    text: s,
    changed: s !== String(text || ''),
    before,
    remaining
  }
}

/** 面向测试/诊断的汇总：只返回仍然存在的问题，替换掉的不算。 */
/** @param {string} text */
export function remainingStyleIssues(text) {
  return styleViolations(guardStyle(text).text)
}

