/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * v2.7.1 · 对话质量基线（B0）。
 *
 * 只做可重复的确定性测量，不调用真实模型：
 *   · 角色/失败/语言种子规模；
 *   · 路由覆盖；
 *   · 工程术语、空泛兜底、能力清单、多问句数量；
 *   · 20/30 轮脚本的路由承接。
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { routeQuestion } from '../src/renderer/src/utils/ai/router.js'
import { inferFailureCode } from '../src/renderer/src/utils/ai/failureReason.js'
import { buildFailureGuide } from '../src/renderer/src/utils/ai/failureGuide.js'
import { countQuestions } from '../src/renderer/src/utils/ai/styleGuard.js'
import { AI_EVAL_FULL_QUESTIONS } from '../tests/aiEvalFull.mjs'
import {
  BASELINE_20_TURNS,
  BASELINE_30_TURNS,
  FAILURE_SEEDS,
  LANGUAGE_SEEDS,
  ROLE_SEEDS
} from '../tests/fixtures/aiConversationSeeds.mjs'
import { makeStore } from '../tests/fixtures/aiStore.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const CONVERSATION_BASELINE_PATH = join(ROOT, 'tests', 'fixtures', 'aiConversationBaseline.json')
export const CONVERSATION_BASELINE_DOC_PATH = join(ROOT, 'docs', 'ai-conversation-quality-baseline-v2.7.1.md')

export const ENGINEERING_TERMS = ['本机数据', '规则引擎', '权威结论', '当前档位', '执行足迹', '模型兜底']
export const GENERIC_PHRASES = ['这个问题我暂时还答不了', '我能直接答本机数据', '还需要我做什么']

function countTerms(text, terms) {
  const s = String(text || '')
  return terms.reduce((n, term) => n + (s.split(term).length - 1), 0)
}

function routeTurns(turns, store) {
  let matches = 0
  for (const turn of turns) {
    const r = routeQuestion(turn.q, { store, context: turn.context || {} })
    if (r.route === turn.expectedRoute) matches += 1
  }
  return { total: turns.length, matches, accuracy: turns.length ? Math.round((matches / turns.length) * 1000) / 10 : 0 }
}

function packageVersion() {
  try { return JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version || 'unknown' } catch (_) { return 'unknown' }
}

function gitHead() {
  try {
    const head = readFileSync(join(ROOT, '.git', 'HEAD'), 'utf8').trim()
    if (head.startsWith('ref:')) return readFileSync(join(ROOT, '.git', head.slice(5).trim()), 'utf8').trim().slice(0, 7)
    return head.slice(0, 7)
  } catch (_) { return 'unknown' }
}

/**
 * 生成当前确定性基线。不记录问题原文或答案正文，只记录聚合指标与少量样例 id。
 */
export function buildConversationBaseline() {
  const store = makeStore()
  const answerById = new Map()
  const routeById = new Map()
  let engineeringTerms = 0
  let genericFallbacks = 0
  let capabilityLists = 0
  let multiQuestionAnswers = 0
  const openingCounts = {}

  for (const c of AI_EVAL_FULL_QUESTIONS) {
    const decision = routeQuestion(c.question, { store })
    const answer = answerQuestion(c.question, store)
    routeById.set(c.id, decision.route)
    answerById.set(c.id, answer)
    const text = String(answer && answer.text || '')
    engineeringTerms += countTerms(text, ENGINEERING_TERMS)
    if (text.includes(GENERIC_PHRASES[0])) genericFallbacks += 1
    if (text.includes(GENERIC_PHRASES[1]) || text.includes(GENERIC_PHRASES[2])) capabilityLists += 1
    if (countQuestions(text) > 1) multiQuestionAnswers += 1
    const opening = text.slice(0, 8)
    openingCounts[opening] = (openingCounts[opening] || 0) + 1
  }

  const roleMatches = ROLE_SEEDS.filter(x => routeQuestion(x.q, { store }).route === x.expectedRoute).length
  let failureGeneric = 0
  let failureGuidance = 0
  let failureApplicable = 0
  for (const s of FAILURE_SEEDS) {
    const a = answerQuestion(s.q, store)
    const decision = routeQuestion(s.q, { store })
    const code = inferFailureCode({
      answer: a,
      route: decision.route,
      missing: decision.missing,
      modelState: 'noModel'
    })
    const text = String(a && a.text || '')
    if (text.includes(GENERIC_PHRASES[0])) failureGeneric += 1
    if (!code) continue
    failureApplicable += 1
    const guide = (a && a.failureGuide) || (decision.route === 'clarify'
      ? buildFailureGuide({
          code: 'MISSING_CONTEXT',
          question: s.q,
          store,
          missing: decision.missing
        })
      : null)
    if ((guide && (guide.alternative || guide.question)) ||
        text.includes('可以先') || text.includes('我可以先') || text.includes('重试')) {
      failureGuidance += 1
    }
  }

  const categories = {}
  for (const c of AI_EVAL_FULL_QUESTIONS) categories[c.category] = (categories[c.category] || 0) + 1
  const routeCounts = {}
  for (const route of routeById.values()) routeCounts[route] = (routeCounts[route] || 0) + 1
  const repeatedOpenings = Object.entries(openingCounts)
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([opening, count]) => ({ opening, count }))

  return {
    schema: 'ai-conversation-baseline-v1',
    capturedAt: new Date().toISOString(),
    version: packageVersion(),
    commit: gitHead(),
    totalQuestions: AI_EVAL_FULL_QUESTIONS.length,
    roleSeeds: ROLE_SEEDS.length,
    failureSeeds: FAILURE_SEEDS.length,
    languageSeeds: LANGUAGE_SEEDS.length,
    categories,
    routeCounts,
    engineeringTerms,
    genericFallbacks,
    capabilityLists,
    multiQuestionAnswers,
    repeatedOpenings,
    roleRouteMatches: roleMatches,
    roleRouteAccuracy: Math.round((roleMatches / ROLE_SEEDS.length) * 1000) / 10,
    failureGeneric,
    failureApplicable,
    failureGuidance,
    turns20: routeTurns(BASELINE_20_TURNS, store),
    turns30: routeTurns(BASELINE_30_TURNS, store),
    humanInternalScore: 4.3,
    humanExternal: 'pending'
  }
}

export function writeConversationBaseline(baseline = buildConversationBaseline()) {
  writeFileSync(CONVERSATION_BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n')
  const md = [
    '# AI 对话质量基线（v2.7.1 · B0）',
    '',
    `- 版本：${baseline.version}`,
    `- 提交：${baseline.commit}`,
    `- 捕获时间：${baseline.capturedAt}`,
    `- 单轮问题：${baseline.totalQuestions}`,
    `- 角色种子：${baseline.roleSeeds}`,
    `- 失败种子：${baseline.failureSeeds}`,
    `- 语言种子：${baseline.languageSeeds}`,
    '',
    '## 当前结果',
    '',
    `- 角色路由匹配：${baseline.roleRouteMatches}/${baseline.roleSeeds}（${baseline.roleRouteAccuracy}%）`,
    `- 工程术语出现：${baseline.engineeringTerms} 次`,
    `- 空泛兜底：${baseline.genericFallbacks} 条`,
    `- 能力清单式回答：${baseline.capabilityLists} 条`,
    `- 多问句回答：${baseline.multiQuestionAnswers} 条`,
    `- 失败种子中空泛兜底：${baseline.failureGeneric} 条`,
    `- 失败种子中实际触发失败：${baseline.failureApplicable} 条`,
    `- 失败种子中有可执行引导：${baseline.failureGuidance}/${baseline.failureApplicable} 条`,
    `- 20 轮脚本路由匹配：${baseline.turns20.matches}/${baseline.turns20.total}（${baseline.turns20.accuracy}%）`,
    `- 30 轮脚本路由匹配：${baseline.turns30.matches}/${baseline.turns30.total}（${baseline.turns30.accuracy}%）`,
    `- 内部体验走查：${baseline.humanInternalScore}/5`,
    `- 外部人工盲测：${baseline.humanExternal}`,
    '',
    '## 说明',
    '',
    '这是确定性基线，不等于真实模型质量报告。真实 4B/8B 模型与人工盲测在后续批次补入。',
    '基线只保存聚合指标，不保存问题原文和答案正文。'
  ].join('\n')
  writeFileSync(CONVERSATION_BASELINE_DOC_PATH, md + '\n')
  return baseline
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const b = writeConversationBaseline()
  console.log(JSON.stringify(b, null, 2))
}
