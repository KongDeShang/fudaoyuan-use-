/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * 模型主笔深度问答（2026-11-03）。
 *
 * 用真实 8B 模型跑主笔实质链路：routeQuestion → 规则答案 → runAgentAnswer
 * （ReAct 工具循环，step=真模型）→ reconcileWithRuleAnswer 对账。
 * 记录每问的路由、规则文本、模型文本、对账结果、步数与耗时，供调优。
 *
 * 用法（vite-node 或 node 均可，模块全为纯 JS）：
 *   node scripts/ai-author-deep.mjs
 * 环境变量：EDU_MODEL_PATH（默认班委端 8B）、EDU_AUTHOR_OUT（输出 JSON）。
 */
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const ModelSession = require('../src/main/llm/ModelSession.js')
const { buildChatPrompt } = require('../src/main/llm/chatTemplate.js')


const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MODEL_PATH = process.env.EDU_MODEL_PATH || join(
  process.env.APPDATA || '', 'class-cadre-workbench', 'models', 'strong', 'Qwen3-8B-Q4_K_M.gguf'
)
const OUT = process.env.EDU_AUTHOR_OUT || join(ROOT, '.author-deep.json')

/**
 * 注入假 electronAPI.llm 桥（在 import 渲染层模块**之前**）：
 * llmClient 按 window.electronAPI.llm 探测，runAgent 顶层也查 llmAvailable。
 * 桥接真 ModelSession，让完整链路（llmClient → runAgent → 工具 → 对账）原样跑。
 */
const session = new ModelSession()
globalThis.window = globalThis
let tierMeta = { maxTokens: 2048, contextSize: 16384 }
globalThis.electronAPI = {
  llm: {
    status: async () => ({ state: 'ready', currentTierId: 'strong', info: tierMeta }),
    load: async () => ({ ok: true }),
    generate: async (payload) => {
      // 复刻 llmEngine.generate 的模板拼装:系统提示按模式,Agent 步骤 noThink(快 3-5 倍)
      const mode = (payload && payload.mode) || 'narrate'
      const sys = mode === 'structured'
        ? '你是辅导员工作平台的内置本地助手。请严格按照用户给出的指令输出，不要额外发挥，不要重复指令本身。'
        : mode === 'qa'
          ? '你是辅导员工作平台里的本地同事，面向高校辅导员。简洁、直接、有分寸。'
          : '你是辅导员工作平台的数据叙述助理。只润色表达，不改任何数字与事实。'
      const built = buildChatPrompt(String(payload && payload.prompt), sys, { noThink: true })
      const r = await session.generate(built, null, null, { mode, noThink: true })
      return r || { ok: false, error: 'no result' }
    },
    cancel: async () => false
  }
}

/** 主笔目标场景：数据查询（rule-query）。固定意图/写操作/闲聊不是主笔的管辖范围。 */
const QUESTIONS = [
  '计算机1班有多少学生',
  '张伟的电话是多少',
  '这个月谈话了多少人次',
  '丁一缺勤几次了',
  '计算机1班成绩怎么样',
  '谁有心理危机',
  '李四的家庭情况怎么样',
  '有多少待办',
  '计算机1班有哪些课程',
  '张伟的综合情况怎么样'
]

// 桥接注入之后再 import 渲染层（llmClient 的探测在模块加载时就可能被触发）
const { makeStore } = await import('../tests/fixtures/aiStore.js')
const { routeQuestion } = await import('../src/renderer/src/ai-core/router.js')
const { answerQuestion } = await import('../src/renderer/src/utils/ai/answer.js')
const { runAgentAnswer, reconcileWithRuleAnswer } = await import('../src/renderer/src/utils/ai/agentBridge.js')
const { authorReplaceWorthy } = await import('../src/renderer/src/ai/session/authorRewrite.js')

async function main() {
  console.log('[deep] 加载模型:', MODEL_PATH)
  const t0 = Date.now()
  const loaded = await session.load({
    id: 'strong', name: '强力档', displayName: 'Qwen3-8B', file: 'Qwen3-8B-Q4_K_M.gguf',
    contextSize: 16384, temperature: 0.3, maxTokens: 2048,
    temperatureByMode: { structured: 0.3, narrate: 0.7, qa: 0.7 }
  }, MODEL_PATH)
  if (!loaded || !loaded.ok) throw new Error('模型加载失败: ' + JSON.stringify(loaded))
  console.log('[deep] 模型就绪', ((Date.now() - t0) / 1000).toFixed(1) + 's')

  const store = makeStore()
  const knownNames = (store.students || []).map(s => s && s.name).filter(Boolean)
  const results = []

  for (const q of QUESTIONS) {
    const route = routeQuestion(q, { store, context: {}, history: [] })
    let rule
    try { rule = answerQuestion(q, store, {}) } catch (e) { rule = { id: 'error', text: 'ERR ' + e.message } }
    const row = { q, route: route.route, intent: route.intent, ruleText: String(rule.text || '').slice(0, 200) }
    const t1 = Date.now()
    try {
      const agent = await runAgentAnswer({
        question: q, store, tier: 'strong', maxSteps: 8, knownEntities: knownNames
      })
      row.steps = (agent.trace || []).length
      row.agentOk = !!(agent && agent.ok)
      if (!row.agentOk) row.failReason = (agent && agent.reason) || 'unknown'
      row.agentText = ((agent && agent.lines) || []).join('\n').slice(0, 400)
      const obsText = (Array.isArray(agent.trace) ? agent.trace : [])
        .filter(t => t && t.role === 'observation').map(t => String(t.text || '')).join('\n')
      const rec = reconcileWithRuleAnswer(row.agentText, String(rule.text || '') + (obsText ? '\n' + obsText : ''), knownNames)
      row.worthy = authorReplaceWorthy(row.agentText, String(rule.text || ''))
      row.reconciled = !!rec.ok && row.worthy
      if (!rec.ok) row.recReason = (rec.reasons || []).join(',')
    } catch (e) {
      row.agentOk = false
      row.error = String(e && e.message)
    }
    row.elapsedMs = Date.now() - t1
    results.push(row)
    console.log(`[deep] ${row.route.padEnd(10)} ${row.agentOk ? (row.reconciled ? 'OK ' : 'REC-FAIL') : 'AGENT-FAIL'} ${String(row.elapsedMs).padStart(6)}ms  ${q}`)
    if (row.agentText) console.log('        ↳ ' + row.agentText.slice(0, 120).replace(/\n/g, ' '))
    if (row.recReason) console.log('        ↳ 对账不过: ' + row.recReason)
  }

  writeFileSync(OUT, JSON.stringify({ model: MODEL_PATH, at: new Date().toISOString(), results }, null, 2), 'utf8')
  const ok = results.filter(r => r.agentOk && r.reconciled).length
  console.log(`[deep] 完成 ${results.length} 问：主笔成功 ${ok}，对账拦下 ${results.filter(r => r.agentOk && !r.reconciled).length}，Agent 失败 ${results.filter(r => !r.agentOk).length}`)
  console.log('[deep] 明细:', OUT)
  await session.dispose()
}

main().catch(e => { console.error('[deep] FATAL', e); process.exit(1) })
