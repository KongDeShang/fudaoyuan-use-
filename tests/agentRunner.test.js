import { describe, it, expect, vi, beforeEach } from 'vitest'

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
  runAgent, createModelStep, maxStepsFor, agentTierSupported, agentAutoTier, AGENT_MODE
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

describe('档位 → 轮数', () => {
  it('0.5B 不跑；3B 三轮；7B 八轮', () => {
    expect(maxStepsFor('light')).toBe(0)
    expect(maxStepsFor('plus')).toBe(3)
    expect(maxStepsFor('strong')).toBe(8)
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
  it('自动抢占的只有 7B：3B 保持原来那条快路（等实测再放开）', () => {
    expect(agentAutoTier('strong')).toBe(true)
    expect(agentAutoTier('plus')).toBe(false)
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
