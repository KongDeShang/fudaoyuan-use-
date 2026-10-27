/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 对话策略与自然表达（v2.7.1 · B3）。
 *
 * 在事实层之后决定：这句话是回答、追问、失败引导、情绪承接还是写操作；
 * 用哪种语气、多长、第一句怎么起。它不产生任何事实，也不改变数字。
 */

import { countQuestions, guardStyle } from './styleGuard'
import { getExpressionDensity, maxEmojiFor } from './expressionDensity'

const REPAIR_OPENERS = ['我没完全接住', '这句我还没接稳', '我暂时没对上']
const SUBJECT_OPENERS = ['你问的是', '你想确认的是', '我理解你想问', '换句话说，你想查']
/** @param {any} text */
function firstLine(text) {
  return String(text || '').split('\n').find(Boolean) || ''
}

/** @param {any} history */
function recentAssistantOpenings(history, size = 5) {
  const out = []
  for (const m of (Array.isArray(history) ? history : []).slice(-size * 2)) {
    if (!m || (m.role !== 'assistant' && m.role !== 'model')) continue
    const text = String(m.shown || m.authority || m.content || '')
    if (text) out.push(firstLine(text).slice(0, 10))
  }
  return out.slice(-size)
}

/** @param {any} list @param {any} used */
function pickUnused(list, used, seed = 0) {
  const recent = used.join('|')
  const start = Math.abs(Number(seed) || 0) % list.length
  for (let i = 0; i < list.length; i += 1) {
    const item = list[(start + i) % list.length]
    if (!recent.includes(item)) return item
  }
  return list[start]
}

/** @param {any} routeDecision @param {any} answer */
function speechActFor(routeDecision, answer) {
  const route = String(routeDecision?.route || '')
  const id = String(answer?.id || '')
  if (id === 'securityRefusal') return 'boundary'
  if (id === 'help' || route === 'clarify') return 'repair'
  if (route === 'write' || id === 'writeProposal' || id === 'writeBatch') return 'action'
  if (id === 'casualChat') return 'chat'
  if (route === 'answer') return 'answer'
  return 'data'
}

/** @param {any} routeDecision @param {any} answer */
function toneFor(routeDecision, answer) {
  if (answer?.id === 'help' || routeDecision?.route === 'clarify') return 'calm'
  if (routeDecision?.intent === 'emotion') return 'warm'
  if (routeDecision?.route === 'write') return 'steady'
  return 'warm-direct'
}

/**
 * @param {{question?:string, routeDecision?:Record<string, any>, answer?:Record<string, any>,
 *   history?:Array<any>, viaModel?:boolean, context?:Record<string, any>}} [input]
 */
export function planConversation(input = {}) {
  const answer = input.answer || {}
  const routeDecision = input.routeDecision || {}
  const text = String(answer.text || '')
  const speechAct = speechActFor(routeDecision, answer)
  const subject = String(
    (Array.isArray(routeDecision.objects) ? '' : routeDecision.objects?.student)
    || routeDecision.objects?.className
    || input.context?.studentName
    || input.context?.className
    || ''
  )
  return {
    speechAct,
    subject,
    tone: toneFor(routeDecision, answer),
    length: text.length > 220 ? 'medium' : 'short',
    nextAction: Array.isArray(answer.suggest) && answer.suggest.length ? answer.suggest[0] : null,
    viaModel: !!input.viaModel
  }
}

/**
 * @param {string} text
 * @param {{speechAct?:string, id?:string, viaModel?:boolean}} plan
 * @param {Array<any>} [history]
 * @param {number} [seed]
 */
export function renderReply(text, plan = {}, history = [], seed = 0) {
  let s = String(text || '').trim()
  if (!s) return s
  const used = recentAssistantOpenings(history)

  if (/^我没完全接住/.test(s)) {
    s = s.replace(/^我没完全接住/, pickUnused(REPAIR_OPENERS, used, seed))
  } else if (/^你问的是/.test(s)) {
    s = s.replace(/^你问的是/, pickUnused(SUBJECT_OPENERS, used, seed))
  }

  const guarded = guardStyle(s, {
    maxEmoji: maxEmojiFor({
      density: getExpressionDensity(),
      speechAct: plan.speechAct
    })
  })
  return guarded.text
}

/** 用户明确拒绝上一条建议后，不再重复同一排入口。 */
export function isRejectingSuggestion(/** @type {any} */ question) {
  return /^(不用了|先不用|不需要|算了|别查了|换个吧|不看了)[。！!，,\s]*$/.test(String(question || '').trim())
}

/** 给测试和埋点用：一条回答是否满足“最多一个问句”。 */
/** @param {any} text @param {any} [plan] */
export function replyPlanIssues(text, plan = {}) {
  const out = []
  if (countQuestions(text) > 1) out.push('question:multiple')
  if (plan.nextAction && !plan.nextAction.label) out.push('action:label-missing')
  return out
}
