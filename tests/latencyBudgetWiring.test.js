import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__budgetStore
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: () => Promise.resolve(), prompt: () => Promise.resolve({ value: '' }) }
}))

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: async () => ({ state: 'ready', currentTierId: 'plus' }),
  llmGenerate: (...args) => globalThis.__budgetGenerate(...args),
  llmLoad: async () => ({ ok: false }),
  llmCancel: () => globalThis.__budgetCancel(),
  llmListModels: async () => ({ ok: true, tiers: [{ id: 'plus', installed: true }], current: 'plus' })
}))

import { messages, busy, sendMessage } from '../src/renderer/src/utils/ai/chatSession'
import { resetAiTelemetry, getAiTelemetry } from '../src/renderer/src/utils/ai/aiTelemetry'

beforeEach(() => {
  const store = makeStore()
  store.conversations = []
  store.markDirty = () => {}
  globalThis.__budgetStore = store
  globalThis.__budgetGenerate = vi.fn(() => new Promise(() => {}))
  globalThis.__budgetCancel = vi.fn(async () => true)
  messages.value = []
  busy.value = false
  resetAiTelemetry()
})

describe('回答预算接线', () => {
  it('复杂问题的模型步骤超时后保留规则结果并标记 partial', async () => {
    const t0 = Date.now()
    await sendMessage('对比本月考勤情况', {
      budget: { firstFeedbackMs: 10, totalMs: 25 },
      typewriter: { charDelay: 0 }
    })
    expect(Date.now() - t0).toBeLessThan(800)
    expect(globalThis.__budgetCancel).toHaveBeenCalled()

    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer).toBeTruthy()
    expect(answer.turnId).toBe(1)
    expect(answer.partial).toBe(true)
    expect(answer.partialNote).toContain('模型分析先停下了')
    expect(answer.partialNote).toContain('已经查到的结果')
    expect(answer.authority.length).toBeGreaterThan(0)
    expect(getAiTelemetry().at(-1)).toMatchObject({
      turnId: answer.turnId,
      partial: true
    })
  })

  it('用户消息和助手消息共享同一个 turnId，便于隔离旧结果', async () => {
    await sendMessage('你好', { typewriter: { charDelay: 0 } })
    expect(messages.value[0].turnId).toBeTypeOf('number')
    expect(messages.value[1].turnId).toBe(messages.value[0].turnId)
  })
})
