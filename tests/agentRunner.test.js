import { describe, it, expect, vi, beforeEach } from 'vitest'
import { withDeadline } from '../src/renderer/src/utils/ai/agentRunner.js'

/**
 * Agent 接线（第 3 期）。
 *
 * 换掉的只有 llmClient 那一脚：档位判断、引擎状态判断、循环本身全用真货。
 * 这里最要紧的两条是**不该跑的时候一次都不跑**（低档位 / 网页预览 / 引擎没就绪），
 * 以及**真失败要立刻收口**（模型进程挂了不该被当成"再试一次"空转三轮）。
 */

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => globalThis.__available !== false,
  llmStatus: async () => globalThis.__status || { state: 'ready' },
  llmGenerate: async () => {
    globalThis.__genCalls = (globalThis.__genCalls || 0) + 1
    return globalThis.__gen || { ok: true, text: '{}' }
  }
}))

import {
  runAgent, createModelStep, maxStepsFor, observationBudgetFor, agentTierSupported, agentAutoTier, AGENT_MODE
} from '../src/renderer/src/utils/ai/agentRunner.js'

const STORE = { students: [{ id: 's1', name: '张伟', class: '计算机1班' }], scores: [], talks: [], attendance: [] }
const finalJson = JSON.stringify({ thought: '够了', final: '看完了。' })
const toolJson = JSON.stringify({ thought: '先查', action: { tool: 'student.lookup', args: { name: '张伟' } } })

beforeEach(() => {
  delete globalThis.__available
  delete globalThis.__status
  globalThis.__gen = null
  globalThis.__genCalls = 0
})

describe('档位 → 轮数 / 观察预算', () => {
  it('0.5B 不跑；4B 五轮；8B 八轮', () => {
    expect(maxStepsFor('light')).toBe(0)
    // 4B 从 3 轮提到 5 轮：3 轮是按"2K 上下文的老 3B"定的，而 plus 现在是
    // 4096 上下文的 Qwen3-4B —— 3 轮会让多步问题停在半路（回退成规则答案）
    expect(maxStepsFor('plus')).toBe(5)
    expect(maxStepsFor('strong')).toBe(8)
  })

  it('观察预算按档位给：强档必须比 3B 时代宽得多（不然查两次就被掐停）', () => {
    // 认不出的档位退回老默认（2000），**不放大**：宁可少查，不要给一个
    // 上下文装不下的预算去撑爆 prompt
    expect(observationBudgetFor('light')).toBe(2000)
    expect(observationBudgetFor('basic')).toBe(2000)
    expect(observationBudgetFor('nope')).toBe(2000)
    expect(observationBudgetFor(undefined)).toBe(2000)
    expect(observationBudgetFor('plus')).toBe(2000)
    expect(observationBudgetFor('strong')).toBe(6000)
    expect(observationBudgetFor('strong')).toBeGreaterThan(observationBudgetFor('plus'))
  })
  it('基础版/标准版（没有模型能力声明）也不跑', () => {
    expect(maxStepsFor('basic')).toBe(0)
    expect(maxStepsFor('standard')).toBe(0)
    expect(maxStepsFor(undefined)).toBe(0)
    expect(agentTierSupported('plus')).toBe(true)
    expect(agentTierSupported('basic')).toBe(false)
  })
  it('生成模式用 structured（用 narrate 会被那条「只润色」的系统提示压住）', () => {
    expect(AGENT_MODE).toBe('structured')
  })
  it('自动抢占：plus（Qwen3-4B 带思考）与 strong 都放开，0.5B 仍只润色（v2.4 · 1.1.3）', () => {
    expect(agentAutoTier('strong')).toBe(true)
    expect(agentAutoTier('plus')).toBe(true)
    expect(agentAutoTier('light')).toBe(false)
    expect(agentAutoTier('basic')).toBe(false)
  })
})

describe('不该跑的时候一次都不跑', () => {
  it('低档位 → tier-unsupported，且**没有调用模型**', async () => {
    const r = await runAgent({ question: '计算机1班成绩', store: STORE, tier: 'basic' })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('tier-unsupported')
    expect(globalThis.__genCalls).toBe(0)
  })
  it('网页预览（没有主进程）→ browser', async () => {
    globalThis.__available = false
    const r = await runAgent({ question: 'x', store: STORE, tier: 'plus' })
    expect(r.reason).toBe('browser')
    expect(globalThis.__genCalls).toBe(0)
  })
  it('引擎还没加载 → 如实报状态（不是空跑一轮再失败）', async () => {
    globalThis.__status = { state: 'idle' }
    const r = await runAgent({ question: 'x', store: STORE, tier: 'plus' })
    expect(r.reason).toBe('idle')
    expect(globalThis.__genCalls).toBe(0)
  })
})

describe('跑起来的时候', () => {
  it('模型第一步就给 Final → ok，且走的是真循环', async () => {
    globalThis.__gen = { ok: true, text: finalJson }
    const r = await runAgent({ question: '你好', store: STORE, tier: 'plus' })
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('final')
    expect(r.text).toBe('看完了。')
  })

  it('先调工具再给答案 → 动作留痕，观察进了 transcript', async () => {
    let n = 0
    globalThis.__gen = null
    // 用 step 覆盖来脚本化两轮（默认那一脚只回一段文本）
    const r = await runAgent({
      question: '张伟是谁', store: STORE, tier: 'plus',
      step: async () => (n++ === 0 ? toolJson : finalJson)
    })
    expect(r.ok).toBe(true)
    expect(r.actions[0].toolId).toBe('student.lookup')
    expect(r.transcript.some(t => t.role === 'observation')).toBe(true)
  })

  it('同参重复导致失败时允许一次重规划，重规划成功即收口', async () => {
    let n = 0
    const events = []
    const outputs = [toolJson, toolJson, finalJson]
    const r = await runAgent({
      question: '张伟是谁', store: STORE, tier: 'plus', maxSteps: 4,
      step: async () => outputs[Math.min(n++, outputs.length - 1)],
      onEvent: (e) => events.push(e.type)
    })
    expect(r.ok).toBe(true)
    expect(r.replanned).toBe(true)
    expect(r.firstReason).toBe('duplicate')
    expect(events).toContain('replan')
  })
})

describe('createModelStep：真失败要抛，不装成"再试一次"', () => {
  it('正常返回文本', async () => {
    const step = createModelStep({ generate: async () => ({ ok: true, text: '{"final":"好"}' }) })
    expect(await step({ prompt: 'x' })).toBe('{"final":"好"}')
  })
  it('模型报错 → 抛（循环据此立刻收口成 step-failed，而不是空转三轮）', async () => {
    const step = createModelStep({ generate: async () => ({ ok: false, error: '上一条还在生成', busy: true }) })
    await expect(step({ prompt: 'x' })).rejects.toThrow('上一条还在生成')
  })
  it('用户中止 → 抛', async () => {
    const step = createModelStep({ generate: async () => ({ ok: false, aborted: true }) })
    await expect(step({ prompt: 'x' })).rejects.toThrow()
  })
  it('端到端：模型报错时 runAgent 的 reason 就是 step-failed（不是 max-steps 空转）', async () => {
    globalThis.__gen = { ok: false, error: '模型挂了' }
    const r = await runAgent({ question: 'x', store: STORE, tier: 'plus' })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('step-failed')
    expect(r.error).toContain('模型挂了')
  })
})

describe('withDeadline：给 Agent 那条路一个墙钟期限（阶段 3 复查补上）', () => {
  it('期限内返回 → 原样交回结果', async () => {
    await expect(withDeadline(Promise.resolve('答案'), 50)).resolves.toBe('答案')
  })

  it('超时 → 交回 null（与"跑不出来"同一个出口，调用方只需判 null）', async () => {
    const never = new Promise(() => {})
    await expect(withDeadline(never, 10)).resolves.toBe(null)
  })

  it('超时会去**真掐断**在途生成（否则用户看到答案了模型还在烧 CPU）', async () => {
    const cancel = vi.fn()
    await withDeadline(new Promise(() => {}), 10, cancel)
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('生成自己失败 → 也是 null，不往外抛（这条路不该让整条回复炸掉）', async () => {
    await expect(withDeadline(Promise.reject(new Error('模型进程挂了')), 50)).resolves.toBe(null)
  })

  it('掐不断也不算错：onTimeout 抛异常时仍然返回 null', async () => {
    await expect(withDeadline(new Promise(() => {}), 10, () => { throw new Error('取消失败') })).resolves.toBe(null)
  })

  it('期限非法/为 0 → 直接透传（不设期限），不吞掉结果也不吞掉错误', async () => {
    await expect(withDeadline(Promise.resolve(1), 0)).resolves.toBe(1)
    await expect(withDeadline(Promise.resolve(2), NaN)).resolves.toBe(2)
  })
})
