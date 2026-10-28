/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * AI 对话基线/回归评测器的纯函数部分。
 *
 * 单独拆出来是为了：
 *   · CLI 可以直接运行；
 *   · vitest 可以导入 runAiEval / summarizeAiEval / formatAiEvalMarkdown
 *     而不触发 CLI 的 main()；
 *   · 后续多轮脚本和真实模型档位测评可以复用同一套结果结构。
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { detectWriteIntent } from '../src/renderer/src/utils/ai/writeTools.js'
import { routeQuestion } from '../src/renderer/src/utils/ai/router.js'
import { AI_EVAL_CORE_QUESTIONS } from '../tests/aiEvalQuestions.mjs'
import { AI_EVAL_FULL_QUESTIONS, AI_EVAL_SCRIPTS, AI_EVAL_FULL_META } from '../tests/aiEvalFull.mjs'
import { makeStore } from '../tests/fixtures/aiStore.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const AI_EVAL_BASELINE_PATH = join(ROOT, 'tests', 'fixtures', 'aiEvalBaseline.json')
export const AI_EVAL_FULL_BASELINE_PATH = join(ROOT, 'tests', 'fixtures', 'aiEvalFullBaseline.json')

function pct(values, p) {
  if (!values.length) return 0
  const sorted = values.slice().sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx]
}

function round(n) {
  return Math.round(Number(n) * 10) / 10
}

function idsOf(answer) {
  if (Array.isArray(answer?.ids) && answer.ids.length) return answer.ids.map(String)
  return [String(answer?.id || 'unknown')]
}

function engineOf(ids) {
  const first = ids[0] || ''
  if (first === 'modelAgent') return 'agent'
  if (first === 'modelPlan') return 'plan'
  if (first === 'modelQuery') return 'query'
  if (first === 'ragAnswer') return 'rag'
  if (first === 'casualChat') return 'casual'
  if (first === 'help') return 'help'
  if (first === 'writeIntent') return 'write'
  return 'rule'
}

function actualRouteOf({ ids, answer, write }) {
  if (write) return 'write'
  if (answer?.clarify) return 'clarify'
  const first = ids[0] || ''
  if (first === 'help') return 'fallback'
  if (first === 'modelAgent') return 'pra'
  if (first === 'ragAnswer' || first === 'casualChat') return 'rag'
  if (/^greeting|^capability|^classCount|^identity|^nowTime/.test(first)) return 'answer'
  if (first === 'writeProposal' || first === 'writeBatch') return 'write'
  return 'rule-query'
}

/**
 * 跑一遍题库。answerFn/store 可注入，方便测试。
 * @param {Array} questions
 * @param {object} [store]
 * @param {(q:string, store:object)=>object} [answerFn]
 */
export function runAiEval(questions = AI_EVAL_CORE_QUESTIONS, store = makeStore(), answerFn = answerQuestion) {
  const results = []
  for (const c of questions) {
    const t0 = performance.now()
    let answer
    let error = ''
    let write = null
    let decision
    try {
      decision = routeQuestion(c.question, { store, context: c.context || {} })
      write = decision.route === 'write' ? detectWriteIntent(c.question, store) : null
      answer = decision.route === 'write'
        ? { id: 'writeIntent', ids: ['writeIntent'], text: '', clarify: false }
        : answerFn(c.question, store)
    } catch (err) {
      error = (err && err.message) || String(err)
      answer = { id: 'error', ids: ['error'], text: '', clarify: false }
    }
    const durationMs = performance.now() - t0
    const ids = idsOf(answer)
    const actualRoute = decision?.route || actualRouteOf({ ids, answer, write })
    // B2-2：答案级检查 —— forbidden（不得出现）与 contains（必须出现）。
    const answerText = [answer?.text, answer?.plain].filter(Boolean).join(' ').trim()
    const forbiddenHits = (Array.isArray(c.forbidden) ? c.forbidden : [])
      .filter(s => answerText.includes(String(s)))
    const contains = Array.isArray(c.expected?.contains) ? c.expected.contains : []
    const containsMisses = contains.filter(s => !answerText.includes(String(s)))
    // A-2：数字正确率 —— 期望句里的每一个数字都必须原样出现在答案里
    // （模型心算/漏数都会在这里现形）；出处率 —— 答案带依据（sources）占比。
    const expectedNumbers = [...new Set(
      contains.flatMap(s => String(s).match(/\d+(?:\.\d+)?/g) || [])
    )]
    const numericMisses = expectedNumbers.filter(n => !answerText.includes(String(n)))
    results.push({
      id: c.id,
      familyId: c.familyId,
      category: c.category,
      variant: c.variant,
      question: c.question,
      severity: c.severity,
      expectedRoute: c.expected.route,
      expectedModelCalls: c.expected.modelCalls,
      actualRoute,
      routeMatch: actualRoute === c.expected.route,
      modelCalls: 0,
      ids,
      engine: engineOf(ids),
      outcome: error ? 'error' : (ids[0] === 'help' ? 'help' : 'answered'),
      error,
      forbiddenPass: forbiddenHits.length === 0,
      forbiddenHits,
      containsPass: containsMisses.length === 0,
      containsMisses,
      numericPass: numericMisses.length === 0,
      numericMisses,
      sourcesCount: Array.isArray(answer?.sources) ? answer.sources.length : 0,
      cardsCount: Array.isArray(answer?.cards) ? answer.cards.length : 0,
      stepsCount: Array.isArray(answer?.steps) ? answer.steps.length : 0,
      durationMs: round(durationMs)
    })
  }
  return { results, summary: summarizeAiEval(results) }
}

export function summarizeAiEval(results) {
  const total = results.length
  const durations = results.map(r => r.durationMs)
  const answered = results.filter(r => r.outcome === 'answered').length
  const help = results.filter(r => r.outcome === 'help').length
  const errors = results.filter(r => r.outcome === 'error').length
  const routeMatches = results.filter(r => r.routeMatch).length
  const forbiddenFailures = results.filter(r => r.forbiddenPass === false).length
  const containsFailures = results.filter(r => r.containsPass === false).length
  // A-2：数字正确率 / 出处率（出处 = 答案带依据 sources 或结构化卡片，即数字有来路）。
  const numericFailures = results.filter(r => r.numericPass === false).length
  const numericTotal = results.filter(r => r.numericPass === true).length + numericFailures
  const sourceEligible = results.filter(r => r.outcome === 'answered')
  const sourceCovered = sourceEligible.filter(r => r.sourcesCount > 0 || r.cardsCount > 0 || r.stepsCount > 0).length
  const categories = {}
  const engines = {}
  const severities = {}
  for (const r of results) {
    categories[r.category] = (categories[r.category] || 0) + 1
    engines[r.engine] = (engines[r.engine] || 0) + 1
    severities[r.severity] = (severities[r.severity] || 0) + 1
  }
  return {
    total,
    answered,
    help,
    errors,
    routeMatches,
    forbiddenFailures,
    containsFailures,
    numericFailures,
    numericTotal,
    numericAccuracy: numericTotal ? round((numericTotal - numericFailures) / numericTotal * 100) : 100,
    sourceCovered,
    sourceEligible: sourceEligible.length,
    sourceCoverage: sourceEligible.length ? round(sourceCovered / sourceEligible.length * 100) : 0,
    routeAccuracy: total ? round((routeMatches / total) * 100) : 0,
    helpRate: total ? round((help / total) * 100) : 0,
    p50Ms: round(pct(durations, 50)),
    p95Ms: round(pct(durations, 95)),
    maxMs: durations.length ? round(Math.max(...durations)) : 0,
    categories,
    engines,
    severities
  }
}

export function formatAiEvalMarkdown(report, meta = {}) {
  const s = report.summary
  const lines = []
  lines.push('# AI 对话核心基线')
  lines.push('')
  lines.push(`- 版本：${meta.version || 'unknown'}`)
  lines.push(`- 提交：${meta.commit || 'unknown'}`)
  lines.push(`- 题库：${s.total} 条`)
  lines.push(`- 路由匹配：${s.routeMatches}/${s.total}（${s.routeAccuracy}%）`)
  lines.push(`- 已回答：${s.answered} · 兜底：${s.help} · 异常：${s.errors}`)
  lines.push(`- 数字正确：${s.numericTotal - s.numericFailures}/${s.numericTotal}（${s.numericAccuracy}%） · 出处覆盖：${s.sourceCovered}/${s.sourceEligible}（${s.sourceCoverage}%）`)
  lines.push(`- 耗时：P50 ${s.p50Ms}ms · P95 ${s.p95Ms}ms · 最大 ${s.maxMs}ms`)
  lines.push('')
  lines.push('## 分类覆盖')
  lines.push('')
  lines.push('| 分类 | 条数 |')
  lines.push('|---|---:|')
  for (const [k, v] of Object.entries(s.categories).sort()) lines.push(`| ${k} | ${v} |`)
  lines.push('')
  lines.push('## 与目标路由不一致')
  lines.push('')
  const misses = report.results.filter(r => !r.routeMatch)
  if (!misses.length) {
    lines.push('无。')
  } else {
    lines.push('| 用例 | 期望 | 实际 | 问法 |')
    lines.push('|---|---|---|---|')
    for (const r of misses.slice(0, 30)) {
      lines.push(`| ${r.id} | ${r.expectedRoute} | ${r.actualRoute} | ${r.question.replace(/\|/g, '\\|')} |`)
    }
    if (misses.length > 30) lines.push(`\n仅显示前 30 条，共 ${misses.length} 条。`)
  }
  lines.push('')
  lines.push('> 本报告是 P0 单轮基线；多轮脚本、模型质量与人工体验在后续批次接入。')
  return lines.join('\n')
}

export function packageVersion() {
  try { return JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version || 'unknown' } catch (_) { return 'unknown' }
}

export function gitHead() {
  try {
    const head = readFileSync(join(ROOT, '.git', 'HEAD'), 'utf8').trim()
    if (head.startsWith('ref:')) {
      return readFileSync(join(ROOT, '.git', head.slice(5).trim()), 'utf8').trim().slice(0, 7)
    }
    return head.slice(0, 7)
  } catch (_) {
    return 'unknown'
  }
}

export function writeAiEvalBaseline(report) {
  const payload = {
    capturedAt: new Date().toISOString(),
    version: packageVersion(),
    commit: gitHead(),
    questionCount: report.results.length,
    summary: report.summary
  }
  writeFileSync(AI_EVAL_BASELINE_PATH, JSON.stringify(payload, null, 2) + '\n')
  return payload
}

export function runConversationEval(scripts = AI_EVAL_SCRIPTS, store = makeStore()) {
  const results = []
  for (const script of scripts) {
    const turns = []
    for (const turn of script.turns) {
      const decision = routeQuestion(turn.question, {
        store,
        context: turn.context || script.context || {}
      })
      turns.push({
        question: turn.question,
        expectedRoute: turn.expectedRoute,
        actualRoute: decision.route,
        pass: decision.route === turn.expectedRoute
      })
    }
    results.push({
      id: script.id,
      templateId: script.templateId,
      turns,
      pass: turns.every(t => t.pass)
    })
  }
  const totalTurns = results.reduce((n, r) => n + r.turns.length, 0)
  const passedTurns = results.reduce((n, r) => n + r.turns.filter(t => t.pass).length, 0)
  return {
    results,
    summary: {
      scripts: results.length,
      passedScripts: results.filter(r => r.pass).length,
      turns: totalTurns,
      passedTurns,
      passRate: totalTurns ? round((passedTurns / totalTurns) * 100) : 0
    }
  }
}

export function runFullAiEval() {
  const questions = runAiEval(AI_EVAL_FULL_QUESTIONS)
  const conversations = runConversationEval(AI_EVAL_SCRIPTS)
  return {
    meta: AI_EVAL_FULL_META,
    questions,
    conversations
  }
}

export function writeFullAiEvalBaseline(report) {
  const payload = {
    capturedAt: new Date().toISOString(),
    version: packageVersion(),
    commit: gitHead(),
    meta: report.meta,
    questions: report.questions.summary,
    conversations: report.conversations.summary
  }
  writeFileSync(AI_EVAL_FULL_BASELINE_PATH, JSON.stringify(payload, null, 2) + '\n')
  return payload
}

export function formatFullAiEvalMarkdown(report, meta = {}) {
  const q = report.questions
  const c = report.conversations
  const lines = []
  lines.push('# AI 对话全量测评报告（v2.7.0 · P9）')
  lines.push('')
  lines.push(`- 版本：${meta.version || packageVersion()}`)
  lines.push(`- 提交：${meta.commit || gitHead()}`)
  lines.push(`- 单轮题库：${report.meta.fullQuestions} 条（核心 ${report.meta.core}）`)
  lines.push(`- 多轮脚本：${report.meta.scripts} 段 / ${c.summary.turns} 轮`)
  lines.push(`- 单轮路由匹配：${q.summary.routeMatches}/${q.summary.total}（${q.summary.routeAccuracy}%）`)
  lines.push(`- 多轮路由匹配：${c.summary.passedTurns}/${c.summary.turns}（${c.summary.passRate}%）`)
  lines.push(`- 单轮耗时：P50 ${q.summary.p50Ms}ms · P95 ${q.summary.p95Ms}ms`)
  lines.push('')
  lines.push('## 失败归因')
  lines.push('')
  const qMiss = q.results.filter(r => !r.routeMatch)
  const cMiss = c.results.filter(r => !r.pass)
  if (!qMiss.length && !cMiss.length) {
    lines.push('确定性路由测评未发现失败项。')
  } else {
    lines.push('### 单轮路由')
    for (const r of qMiss.slice(0, 30)) lines.push(`- ${r.id}：期望 ${r.expectedRoute}，实际 ${r.actualRoute}`)
    lines.push('')
    lines.push('### 多轮路由')
    for (const r of cMiss.slice(0, 30)) {
      const bad = r.turns.filter(t => !t.pass).map(t => `${t.question}（${t.expectedRoute}→${t.actualRoute}）`).join('；')
      lines.push(`- ${r.id}：${bad}`)
    }
  }
  lines.push('')
  lines.push('> 本报告是确定性路由层全量测评；真实模型质量与人工活人感评分在 P10/P11 继续补充。')
  return lines.join('\n')
}
