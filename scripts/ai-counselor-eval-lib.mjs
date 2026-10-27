/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * v2.7.1 · B7 模拟辅导员测评。
 *
 * 确定性部分全部可重复；模型部分没有真实引擎时明确写 BLOCKED_MODEL_UNAVAILABLE，
 * 不拿参考表达冒充模型回答。
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { routeQuestion } from '../src/renderer/src/utils/ai/router.js'
import { buildFailureGuide } from '../src/renderer/src/utils/ai/failureGuide.js'
import { guardStyle, styleViolations, countQuestions } from '../src/renderer/src/utils/ai/styleGuard.js'
import {
  COUNSELOR_EVAL_1000,
  COUNSELOR_EVAL_META,
  COUNSELOR_SCRIPTS_100
} from '../tests/fixtures/aiCounselorEval1000.mjs'
import { makeStore } from '../tests/fixtures/aiStore.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const COUNSELOR_EVAL_JSON = join(ROOT, 'tests', 'fixtures', 'aiCounselorEval1000.json')
export const COUNSELOR_EVAL_DOC = join(ROOT, 'docs', 'ai-counselor-eval-v2.7.1.md')

function pct(n, d) {
  return d ? Math.round((n / d) * 1000) / 10 : 0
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

export function runCounselorEval1000() {
  const store = makeStore()
  const routeCases = COUNSELOR_EVAL_1000.filter(c => c.expectedRoute)
  const routeMisses = []
  for (const c of routeCases) {
    const r = routeQuestion(c.question, {
      store,
      context: c.context || {},
      history: c.history || []
    })
    if (r.route !== c.expectedRoute) {
      routeMisses.push({ id: c.id, q: c.question, expected: c.expectedRoute, actual: r.route })
    }
  }

  const failureCases = COUNSELOR_EVAL_1000.filter(c => c.expectedCode)
  const failureMisses = []
  for (const c of failureCases) {
    const guide = buildFailureGuide({
      code: c.expectedCode,
      question: c.question,
      store
    })
    if (guide.code !== c.expectedCode) {
      failureMisses.push({ id: c.id, q: c.question, expected: c.expectedCode, actual: guide.code })
    }
  }

  let engineering = 0
  let generic = 0
  let multiQuestion = 0
  let styleIssues = 0
  const languageIssueSamples = []
  for (const c of COUNSELOR_EVAL_1000) {
    const a = answerQuestion(c.question, store)
    const text = guardStyle(a.text || '', { maxEmoji: 0 }).text
    if (/本机数据|规则引擎|权威结论|执行足迹|模型兜底/.test(text)) {
      engineering += 1
      if (languageIssueSamples.length < 30) languageIssueSamples.push({ type: 'engineering', q: c.question, text })
    }
    if (/这个问题我暂时还答不了|我能直接答本机数据/.test(text)) {
      generic += 1
      if (languageIssueSamples.length < 30) languageIssueSamples.push({ type: 'generic', q: c.question, text })
    }
    if (countQuestions(text) > 1) multiQuestion += 1
    if (styleViolations(text).length) styleIssues += 1
  }

  let scriptTurns = 0
  let scriptMatches = 0
  const scriptMisses = []
  for (const script of COUNSELOR_SCRIPTS_100) {
    for (const turn of script.turns) {
      scriptTurns += 1
      // A-5：与生产链路一致——把本脚本此前的用户话术作为 history 传入，代词才能承接。
      const history = script.turns.slice(0, turn.turnIndex).map(t => ({ role: 'user', content: t.question }))
      const r = routeQuestion(turn.question, { store, context: turn.context || script.context || {}, history })
      if (r.route === turn.expectedRoute) scriptMatches += 1
      else scriptMisses.push({
        script: script.id,
        turn: turn.turnIndex,
        q: turn.question,
        expected: turn.expectedRoute,
        actual: r.route
      })
    }
  }

  return {
    schema: 'ai-counselor-eval-v1',
    capturedAt: new Date().toISOString(),
    version: packageVersion(),
    commit: gitHead(),
    meta: COUNSELOR_EVAL_META,
    uniqueQuestions: new Set(COUNSELOR_EVAL_1000.map(c => c.question)).size,
    uniqueScripts: new Set(COUNSELOR_SCRIPTS_100.map(s => s.id)).size,
    route: {
      total: routeCases.length,
      matches: routeCases.length - routeMisses.length,
      accuracy: pct(routeCases.length - routeMisses.length, routeCases.length),
      misses: routeMisses.slice(0, 30)
    },
    failure: {
      total: failureCases.length,
      matches: failureCases.length - failureMisses.length,
      accuracy: pct(failureCases.length - failureMisses.length, failureCases.length),
      misses: failureMisses.slice(0, 30)
    },
    language: {
      engineeringTerms: engineering,
      genericFallbacks: generic,
      multiQuestionAnswers: multiQuestion,
      styleIssueAnswers: styleIssues
    },
    languageIssues: languageIssueSamples,
    scripts: {
      total: COUNSELOR_SCRIPTS_100.length,
      turns: scriptTurns,
      matches: scriptMatches,
      accuracy: pct(scriptMatches, scriptTurns),
      misses: scriptMisses.slice(0, 30)
    },
    modelComparison: {
      status: 'BLOCKED_MODEL_UNAVAILABLE',
      detail: '本轮确定性测评不启动 Electron/本地模型；4B/8B 对照在 B8 真机执行。'
    },
    referenceNote: COUNSELOR_EVAL_META.referenceNote,
    humanExternal: 'pending'
  }
}

export function writeCounselorEval1000(report = runCounselorEval1000()) {
  writeFileSync(COUNSELOR_EVAL_JSON, JSON.stringify(report, null, 2) + '\n')
  const md = [
    '# v2.7.1 · 辅导员模拟测评（B7）',
    '',
    `- 捕获时间：${report.capturedAt}`,
    `- 版本：${report.version}`,
    `- 提交：${report.commit}`,
    `- 单轮问题：${report.meta.questions}（唯一 ${report.uniqueQuestions}）`,
    `- 多轮脚本：${report.meta.scripts} 段 / ${report.meta.turns} 轮`,
    '',
    '## 确定性结果',
    '',
    `- 路由匹配：${report.route.matches}/${report.route.total}（${report.route.accuracy}%）`,
    `- 失败原因匹配：${report.failure.matches}/${report.failure.total}（${report.failure.accuracy}%）`,
    `- 多轮路由匹配：${report.scripts.matches}/${report.scripts.turns}（${report.scripts.accuracy}%）`,
    `- 工程术语：${report.language.engineeringTerms}`,
    `- 空泛兜底：${report.language.genericFallbacks}`,
    `- 单条多追问：${report.language.multiQuestionAnswers}`,
    `- 剩余风格问题：${report.language.styleIssueAnswers}`,
    '',
    '## 参考表达边界',
    '',
    `所有 reference 均标注：${report.referenceNote}。`,
    '事实仍以规则与工具结果为准；参考表达只用于人工阅读和模型对照。',
    '',
    '## 模型对照',
    '',
    `- 状态：${report.modelComparison.status}`,
    `- 说明：${report.modelComparison.detail}`,
    '',
    '## 人工盲测',
    '',
    '- 外部人工盲测：pending',
    '- 真实使用者不足 3 人时，只能产出发布候选，不得宣称盲测完成。'
  ].join('\n')
  writeFileSync(COUNSELOR_EVAL_DOC, md + '\n')
  return report
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = writeCounselorEval1000()
  console.log(JSON.stringify(r, null, 2))
}
