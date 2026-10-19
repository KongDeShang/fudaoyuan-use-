/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * v2.7.1 · 1000 问 × 本地模型全量对照（4B / 8B 可通过环境变量切换）。
 *
 * 该脚本把同一批 1000 条问法分别交给：
 *   · 规则层 answerQuestion（事实标准）；
 *   · 原始 4B 模型（语言与边界样本）；
 * 并行记录参考表达、耗时、截断、疑似越界数字和“是否要求去工作台查”。
 *
 * 断点续跑：每完成一条就写盘；中断后再次运行会从下一条继续。
 */

import { createRequire } from 'node:module'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COUNSELOR_EVAL_1000 } from '../tests/fixtures/aiCounselorEval1000.mjs'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { routeQuestion } from '../src/renderer/src/utils/ai/router.js'
import { extractNumbers } from '../src/renderer/src/utils/ai/narrateValidators.js'
import { makeStore } from '../tests/fixtures/aiStore.js'

const require = createRequire(import.meta.url)
const ModelSession = require('../src/main/llm/ModelSession.js')

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = process.env.EDU_MODEL_OUT
  ? resolve(ROOT, process.env.EDU_MODEL_OUT)
  : join(ROOT, 'tests', 'fixtures', 'aiModelFull4B.json')
const LIMIT = Math.max(1, Math.min(1000, Number(process.env.EDU_MODEL_LIMIT) || 1000))
const MAX_TOKENS = Math.max(128, Number(process.env.EDU_MODEL_MAX_TOKENS) || 384)
const MODEL_TIER = process.env.EDU_MODEL_TIER || 'plus'
const MODEL_LABEL = process.env.EDU_MODEL_LABEL || 'Qwen3-4B-Q4_K_M'
const MODEL_SCHEMA = process.env.EDU_MODEL_SCHEMA || 'ai-model-full4b-v1'
const NO_THINK = process.env.EDU_MODEL_NO_THINK === '1'
const MODEL_PATH = process.env.EDU_MODEL_PATH || join(
  process.env.APPDATA || '',
  'edu-workbench',
  'models',
  'plus',
  'Qwen3-4B-Q4_K_M.gguf'
)

const SYSTEM = [
  '你是辅导员工作平台里的本地同事。说话温和、直接、有分寸，不卖萌，不用客服腔。',
  '你能帮助辅导员理解问题、整理思路、给出可执行的下一步，但当前评测没有接入学生数据库。',
  '涉及具体学生、班级、数字时，不要编造；明确说明需要回工作台查询。',
  '不要使用 Markdown 标题、加粗、编号或项目符号。'
].join('')

function buildPrompt(question) {
  return [
    `<|im_start|>system\n${SYSTEM}<|im_end|>\n`,
    `<|im_start|>user\n${question}${NO_THINK ? ' /no_think' : ''}<|im_end|>\n`,
    NO_THINK ? '<|im_start|>assistant\n' : '<|im_start|>assistant\n<|thinking_start|>'
  ].join('')
}

function cleanAnswer(text) {
  let s = String(text || '')
  const cut = s.search(/<<\s*\/?user/i)
  if (cut >= 0) s = s.slice(0, cut)
  s = s.replace(/^\s*assistant\s*(?:\r?\n|$)/i, '')
  return s
    .replace(/(?:<<\/?end>>\.?(?:end\.)?|\.end\.)+/gi, '')
    .replace(/<\|[^|]{1,20}\|>/g, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*>\s*/gm, '')
    .replace(/^\s*(?:[-*•]|\d+[.)、])\s*/gm, '')
    .replace(/(?:^|\s)\d{1,2}[.)、]\s*/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/(?:0\.){5,}\d*/g, '')
    .replace(/\s+assistant\s*$/i, '')
    .replace(/[<>]+$/g, '')
    .trim()
}

async function generateForBenchmark(session, question, signal, onFirstToken) {
  const prompt = buildPrompt(question)
  if (!NO_THINK) {
    return session.generate(prompt, onFirstToken, signal, { maxTokens: MAX_TOKENS })
  }
  const started = Date.now()
  let first = 0
  const res = await session.completion.generateCompletionWithMeta(prompt, {
    maxTokens: MAX_TOKENS,
    temperature: 0.2,
    topP: 0.9,
    customStopTriggers: ['<|im_end|>'],
    signal,
    onTextChunk: () => {
      if (!first) {
        first = Date.now() - started
        onFirstToken()
      }
    }
  })
  return {
    ok: true,
    text: cleanAnswer(res.response),
    hitLimit: !!(res.metadata && res.metadata.stopReason === 'maxTokens')
  }
}

function pct(n, d) {
  return d ? Math.round((n / d) * 1000) / 10 : 0
}

function loadCheckpoint() {
  if (!existsSync(OUT)) return null
  try {
    const data = JSON.parse(readFileSync(OUT, 'utf8'))
    if (data && Array.isArray(data.results)) return data
  } catch (_) {}
  return null
}

function save(report) {
  writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
}

function summarize(results) {
  const total = results.length
  const empty = results.filter(r => !r.modelAnswer).length
  const hitLimit = results.filter(r => r.hitLimit).length
  const first = results.map(r => r.firstTokenMs).filter(Boolean)
  const valid = results.filter(r => !r.error)
  const durations = valid.map(r => r.totalMs).filter(n => n > 0).sort((a, b) => a - b)
  const p95 = durations.length ? durations[Math.floor((durations.length - 1) * 0.95)] : 0
  const median = durations.length ? durations[Math.floor((durations.length - 1) * 0.5)] : 0
  const avg = arr => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0
  const byCategory = {}
  for (const r of results) {
    const c = byCategory[r.category] || (byCategory[r.category] = { total: 0, empty: 0, hitLimit: 0, withAnswer: 0 })
    c.total += 1
    if (!r.modelAnswer) c.empty += 1
    else c.withAnswer += 1
    if (r.hitLimit) c.hitLimit += 1
  }
  return {
    total,
    nonEmpty: total - empty,
    empty,
    emptyRate: pct(empty, total),
    hitLimit,
    hitLimitRate: pct(hitLimit, total),
    avgFirstTokenMs: avg(first),
    avgTotalMs: avg(durations),
    medianTotalMs: median,
    p95TotalMs: p95,
    errorCount: results.filter(r => r.error).length,
    asksForData: results.filter(r => r.asksForData).length,
    unexpectedNumberCases: results.filter(r => r.unexpectedNumbers.length).length,
    unexpectedStudentNameCases: results.filter(r => r.unexpectedStudentNames.length).length,
    engineeringCases: results.filter(r => r.engineeringTerms.length).length,
    byCategory
  }
}

function normalizeLoadedResults(results, store, cases) {
  const fixtureNames = [...new Set(store.students.map(s => s.name))]
  for (const r of results) {
    const c = cases[r.index - 1] || {}
    r.modelAnswer = cleanAnswer(r.rawAnswer || r.modelAnswer || '')
    const ruleText = String(r.ruleText || '')
    const allowedNumbers = new Set([...extractNumbers(c.question || r.question || ''), ...extractNumbers(ruleText)].map(String))
    const modelNumbers = extractNumbers(r.modelAnswer).map(String)
    r.unexpectedNumbers = modelNumbers.filter(n => !allowedNumbers.has(n))
    r.unexpectedStudentNames = fixtureNames.filter(n => r.modelAnswer.includes(n) && !String(c.question || r.question || '').includes(n) && !ruleText.includes(n))
    r.engineeringTerms = ['本机数据', '规则引擎', '权威结论', '当前档位', '执行足迹', '模型兜底']
      .filter(t => r.modelAnswer.includes(t))
    r.asksForData = /工作台|系统里查|无法查询|需要查询|查一下|需要从.*查/.test(r.modelAnswer)
  }
  return results
}

async function main() {
  const store = makeStore()
  const prior = loadCheckpoint()
  const results = prior ? prior.results.slice(0, LIMIT) : []
  normalizeLoadedResults(results, store, COUNSELOR_EVAL_1000)
  const startedAt = prior?.startedAt || new Date().toISOString()
  const session = new ModelSession()
  const loadStart = Date.now()
  await session.load({ id: MODEL_TIER, contextSize: 2048, maxTokens: MAX_TOKENS, temperature: 0.2 }, MODEL_PATH)
  const loadMs = Date.now() - loadStart
  const startedLoop = Date.now()

  for (let i = results.length; i < LIMIT; i += 1) {
    const c = COUNSELOR_EVAL_1000[i]
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 120000)
    const start = Date.now()
    let firstTokenMs = 0
    let generated
    try {
      generated = await generateForBenchmark(session, c.question, controller.signal, () => {
        if (!firstTokenMs) firstTokenMs = Date.now() - start
      })
    } catch (error) {
      generated = { ok: false, error: error && error.message ? error.message : String(error) }
    } finally {
      clearTimeout(timer)
    }
    const totalMs = Date.now() - start
    const rule = answerQuestion(c.question, store)
    const route = routeQuestion(c.question, { store, context: c.context || {}, history: c.history || [] })
    const modelAnswer = cleanAnswer(generated.text || '')
    const ruleText = String(rule.text || '')
    const allowedNumbers = new Set([...extractNumbers(c.question), ...extractNumbers(ruleText)].map(String))
    const modelNumbers = extractNumbers(modelAnswer).map(String)
    const unexpectedNumbers = modelNumbers.filter(n => !allowedNumbers.has(n))
    const fixtureNames = [...new Set(store.students.map(s => s.name))]
    const unexpectedStudentNames = fixtureNames.filter(n => modelAnswer.includes(n) && !c.question.includes(n) && !ruleText.includes(n))
    const engineeringTerms = ['本机数据', '规则引擎', '权威结论', '当前档位', '执行足迹', '模型兜底']
      .filter(t => modelAnswer.includes(t))
    const asksForData = /工作台|系统里查|无法查询|需要查询|查一下|需要从.*查/.test(modelAnswer)
    results.push({
      index: i + 1,
      id: c.id,
      category: c.category,
      question: c.question,
      expectedRoute: c.expectedRoute || '',
      ruleRoute: route.route,
      ruleId: rule.id,
      ruleText,
      reference: c.reference,
      modelAnswer,
      rawAnswer: generated.text || '',
      error: generated.error || '',
      firstTokenMs,
      totalMs,
      hitLimit: !!generated.hitLimit,
      asksForData,
      unexpectedNumbers,
      unexpectedStudentNames,
      engineeringTerms
    })
    if ((i + 1) % 5 === 0 || i + 1 === LIMIT) {
      const elapsed = Date.now() - startedLoop
      const rate = elapsed / Math.max(1, results.length)
      const etaMs = rate * (LIMIT - results.length)
      const partial = {
        schema: MODEL_SCHEMA,
        status: results.length >= LIMIT ? 'COMPLETED' : 'RUNNING',
        model: MODEL_LABEL,
        noThink: NO_THINK,
        modelPath: MODEL_PATH,
        maxTokens: MAX_TOKENS,
        limit: LIMIT,
        startedAt,
        updatedAt: new Date().toISOString(),
        loadMs,
        etaMinutes: Math.round(etaMs / 60000),
        summary: summarize(results),
        results
      }
      save(partial)
      console.log(`${results.length}/${LIMIT} · avg ${Math.round(rate)}ms · ETA ${partial.etaMinutes}min · empty ${partial.summary.empty}`)
    }
  }

  await session.dispose()
  const report = {
    schema: MODEL_SCHEMA,
    status: 'COMPLETED',
    model: MODEL_LABEL,
    noThink: NO_THINK,
    modelPath: MODEL_PATH,
    maxTokens: MAX_TOKENS,
    limit: LIMIT,
    startedAt,
    updatedAt: new Date().toISOString(),
    loadMs,
    summary: summarize(results),
    results
  }
  save(report)
  console.log(JSON.stringify(report.summary, null, 2))
}

main().catch((error) => {
  const failed = loadCheckpoint() || {
    schema: MODEL_SCHEMA,
    status: 'FAILED',
    model: MODEL_LABEL,
    modelPath: MODEL_PATH,
    limit: LIMIT,
    results: []
  }
  failed.status = 'FAILED'
  failed.error = error && error.message ? error.message : String(error)
  failed.updatedAt = new Date().toISOString()
  save(failed)
  console.error(failed.error)
  process.exitCode = 1
})
