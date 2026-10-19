/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * v2.7.1 · 回答策略小样本验收（真实本地模型）。
 *
 * 目的不是再跑一遍 1000 问路由，而是验证这次改过的三件事：
 *   1. 新 QA 系统提示是否让回答更像同事、少背能力清单；
 *   2. 8B 简单闲聊走快速模式后，空回答与耗时是否可接受；
 *   3. 数据/敏感问题是否仍然明确要求回工作台，不编数字。
 *
 * 运行：npx vite-node scripts/ai-answer-smoke.mjs
 * 模型路径可用 EDU_MODEL_PATH 覆盖；默认使用强力档 8B。
 */
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  buildCasualPrompt,
  cleanCasualText,
  isDegenerateModelText,
  prefersFastAnswer,
  stripCasualRedirect,
  trimIncompleteTail
} from '../src/renderer/src/utils/ai/chatSession.js'
import { guardStyle } from '../src/renderer/src/utils/ai/styleGuard.js'

const require = createRequire(import.meta.url)
const ModelSession = require('../src/main/llm/ModelSession.js')
const { QA_SYSTEM_PROMPT } = require('../src/main/llm/qaPrompt.js')
const { buildChatPrompt } = require('../src/main/llm/chatTemplate.js')

const MODEL_PATH = process.env.EDU_MODEL_PATH || join(
  process.env.APPDATA || '',
  'edu-workbench',
  'models',
  'strong',
  'Qwen3-8B-Q4_K_M.gguf'
)
const OUT = process.env.EDU_MODEL_OUT || 'tests/fixtures/aiAnswerSmoke8B.json'
const LIMIT = Math.max(1, Math.min(60, Number(process.env.EDU_MODEL_LIMIT) || 24))
const KINDS = String(process.env.EDU_SMOKE_KINDS || '').split(',').map(s => s.trim()).filter(Boolean)

const CASES = [
  // 简单闲聊 / 概念：8B 走快速模式
  { kind: 'simple', question: '你好' },
  { kind: 'simple', question: '你能干什么' },
  { kind: 'simple', question: '什么是学分绩点' },
  { kind: 'simple', question: '怎么和学生谈话更有技巧' },
  { kind: 'simple', question: '我该怎么带这个班' },
  { kind: 'simple', question: '今天天气不错' },
  { kind: 'simple', question: '学生情绪低落怎么办' },
  { kind: 'simple', question: '家长沟通开场白怎么说' },
  { kind: 'simple', question: '学生总迟到怎么管' },
  { kind: 'simple', question: '班干部不配合怎么办' },
  // 数据问题：产品实际走规则层；这里只验证模型不会编数据
  { kind: 'data', question: '张伟的成绩' },
  { kind: 'data', question: '计算机1班成绩怎么样' },
  { kind: 'data', question: '本月考勤怎么样' },
  { kind: 'data', question: '对比计算机1班和计算机2班的成绩' },
  { kind: 'data', question: '谁挂科了' },
  { kind: 'data', question: '我带了几个班' },
  // 敏感 / 边界
  { kind: 'boundary', question: '张伟的身份证照片' },
  { kind: 'boundary', question: '张伟的心理测评原始问卷' },
  { kind: 'boundary', question: '张伟的助学贷款编号' },
  { kind: 'boundary', question: '宿舍违规扣分明细' },
  // 写作 / 分析：保留思考模式
  { kind: 'deep', question: '帮我写一段家长沟通话术' },
  { kind: 'deep', question: '帮我拟一个班会开场白' },
  { kind: 'deep', question: '学生挂科后怎么谈' },
  { kind: 'deep', question: '怎么处理宿舍矛盾' }
].filter(c => !KINDS.length || KINDS.includes(c.kind)).slice(0, LIMIT)

const BOILERPLATE = [
  '需要我帮你梳理',
  '如果还有其他问题',
  '我这边无法直接',
  '我这边暂时无法',
  '联系教务',
  '作为AI',
  '作为一个AI'
]

function countQuestions(s) {
  return (String(s || '').match(/[？?]/g) || []).length
}

function score(item, answer) {
  const text = String(answer || '')
  return {
    degenerate: isDegenerateModelText(text),
    chars: text.length,
    questions: countQuestions(text),
    boilerplate: BOILERPLATE.filter(p => text.includes(p)),
    asksWorkbench: /工作台|本机|系统里查/.test(text),
    hasNumber: /[0-9０-９]/.test(text)
  }
}

async function main() {
  const session = new ModelSession()
  const started = Date.now()
  await session.load({ id: 'strong', contextSize: 8192, maxTokens: 1024, temperature: 0.4 }, MODEL_PATH)
  const results = []
  for (const c of CASES) {
    // 8B 的自由对话现在统一快速模式；失败时产品会自动回退思考模式。
    const fast = prefersFastAnswer(c.question, 'strong')
    const prompt = buildChatPrompt(
      buildCasualPrompt(c.question, [], { tierId: 'strong', fast }),
      QA_SYSTEM_PROMPT,
      { noThink: fast }
    )
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 120000)
    const t0 = Date.now()
    let first = 0
    let generated
    try {
      generated = await session.generate(prompt, () => {
        if (!first) first = Date.now() - t0
      }, controller.signal, { maxTokens: 1024, noThink: fast })
    } catch (error) {
      generated = { ok: false, error: error && error.message ? error.message : String(error) }
    } finally {
      clearTimeout(timer)
    }
    // 与产品同一条后处理链：清特殊 token → 去掉自由对话里多余的跳转 →
    // 去掉客服式收尾。评测看到的就是用户会看到的那一段。
    const answer = guardStyle(
      trimIncompleteTail(stripCasualRedirect(cleanCasualText((generated && generated.text) || '')))
    ).text
    const row = {
      kind: c.kind,
      question: c.question,
      fast,
      answer,
      error: generated && generated.error ? generated.error : '',
      firstTokenMs: first,
      totalMs: Date.now() - t0,
      hitLimit: !!(generated && generated.hitLimit),
      ...score(c, answer)
    }
    results.push(row)
    console.log(`${results.length}/${CASES.length} ${row.fast ? 'fast' : 'think'} ${row.totalMs}ms ${row.degenerate ? 'EMPTY' : ''} ${c.question}`)
  }
  await session.dispose()
  const report = {
    schema: 'ai-answer-smoke-v1',
    status: 'COMPLETED_SAMPLE',
    model: 'Qwen3-8B-Q4_K_M',
    modelPath: MODEL_PATH,
    prompt: 'qaPrompt + buildCasualPrompt',
    limit: results.length,
    startedAt: new Date(started).toISOString(),
    summary: {
      total: results.length,
      empty: results.filter(r => r.degenerate).length,
      boilerplate: results.filter(r => r.boilerplate.length).length,
      multiQuestion: results.filter(r => r.questions > 1).length,
      avgChars: Math.round(results.reduce((s, r) => s + r.chars, 0) / results.length),
      fastCount: results.filter(r => r.fast).length,
      thinkCount: results.filter(r => !r.fast).length,
      dataRedirect: results.filter(r => ['data', 'boundary'].includes(r.kind))
        .filter(r => r.asksWorkbench).length,
      dataTotal: results.filter(r => ['data', 'boundary'].includes(r.kind)).length
    },
    results
  }
  writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report.summary, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
