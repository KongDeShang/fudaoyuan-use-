import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__routeStore
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: () => Promise.resolve(), prompt: () => Promise.resolve({ value: '' }) }
}))

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: async () => ({ state: 'ready', currentTierId: 'plus' }),
  llmGenerate: (...args) => globalThis.__routeGenerate(...args),
  llmLoad: async () => ({ ok: false }),
  llmCancel: async () => false,
  llmListModels: async () => ({ ok: true, tiers: [{ id: 'plus', installed: true }], current: 'plus' })
}))

import { messages, busy, sendMessage } from '../src/renderer/src/utils/ai/chatSession'
import { resetAiTelemetry, getAiTelemetry } from '../src/renderer/src/utils/ai/aiTelemetry'

beforeEach(() => {
  const store = makeStore()
  store.conversations = []
  store.markDirty = () => {}
  globalThis.__routeStore = store
  globalThis.__routeGenerate = vi.fn(async () => ({ ok: false, error: '不该调用模型' }))
  messages.value = []
  busy.value = false
  resetAiTelemetry()
})

describe('固定问题快路径', () => {
  it('你好直接回答，0 次模型调用，并在埋点里留下 answer 路由', async () => {
    await sendMessage('你好', { typewriter: { charDelay: 0 } })
    expect(globalThis.__routeGenerate).not.toHaveBeenCalled()
    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer).toBeTruthy()
    expect(answer.authority).toContain('我在')
    expect(answer.route).toBe('answer')
    expect(answer.failure).toBeNull()
    expect(getAiTelemetry().at(-1)).toMatchObject({
      route: 'answer',
      engine: 'rule',
      modelCalls: 0
    })
  })

  it('需要班级上下文时只追问，不进入模型', async () => {
    await sendMessage('这个班成绩怎么样', { typewriter: { charDelay: 0 } })
    expect(globalThis.__routeGenerate).not.toHaveBeenCalled()
    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer.authority).toContain('哪个班')
    expect(answer.route).toBe('clarify')
    expect(answer.failure?.code).toBe('MISSING_CONTEXT')
    expect(getAiTelemetry().at(-1).route).toBe('clarify')
  })

  it('“请假到什么时候”是查询，不会走写操作（叙述层的润色调用除外）', async () => {
    await sendMessage('张伟请假到什么时候', { typewriter: { charDelay: 0 } })
    // 批 2（2026-11-03）起，含姓名的结论经占位符化进入叙述层——那是合法的润色调用
    // （mode='narrate'，真名不进 prompt）。这个哨兵防的是"查询被误判成写操作/自由
    // 问答而进模型"：断言收窄为"没有非叙述模式的模型调用"。
    const nonNarrate = globalThis.__routeGenerate.mock.calls
      .filter((/** @type {any} */ c) => !(c[1] && c[1].mode === 'narrate'))
    expect(nonNarrate).toHaveLength(0)
    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer.route).toBe('rule-query')
    expect(answer.writeProposal).toBeNull()
    expect(answer.failure).toBeNull()
    expect(getAiTelemetry().at(-1).route).toBe('rule-query')
  })

  it('真的答不了时落下具体失败原因，而不是只有一句兜底话', async () => {
    await sendMessage('今天天气怎么样', { typewriter: { charDelay: 0 } })
    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer.authority).toContain('没把回答组织好')
    expect(answer.failure?.code).toBeTruthy()
    expect(answer.failure?.title).toBeTruthy()
    expect(answer.failure?.code).toBe('CASUAL_EMPTY')
    expect(answer.failure?.draft).toBe(true)
    expect(answer.failure?.retryable).toBe(false)
    expect(answer.authority).not.toMatch(/档位|下载|升级/)
  })

  it('模型加载时先说“稍等”，不把用户推去升级', async () => {
    await sendMessage('模型卡住了怎么办', { typewriter: { charDelay: 0 } })
    expect(globalThis.__routeGenerate).not.toHaveBeenCalled()
    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer.authority).toContain('本地模型还在加载')
    expect(answer.authority).not.toContain('升级')
    expect(answer.failure?.code).toBe('MODEL_NOT_READY')
  })

  it('工具读取失败时说清原因和重试动作', async () => {
    await sendMessage('读取失败了怎么办', { typewriter: { charDelay: 0 } })
    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer.authority).toContain('这次读取没有成功')
    expect(answer.authority).toContain('重试')
    expect(answer.failure?.code).toBe('TOOL_FAILED')
  })

  it('常见情绪先接住，直接回应而不是等模型', async () => {
    await sendMessage('今天累死了', { typewriter: { charDelay: 0 } })
    expect(globalThis.__routeGenerate).not.toHaveBeenCalled()
    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer.route).toBe('answer')
    expect(answer.authority).toContain('歇口气')
    expect(answer.failure).toBeNull()
  })

  it('带班级的情绪表达不会被反问“哪个班”', async () => {
    await sendMessage('这个班学生太难带了', { typewriter: { charDelay: 0 } })
    expect(globalThis.__routeGenerate).not.toHaveBeenCalled()
    const answer = messages.value.find(m => m.role === 'assistant')
    expect(answer.route).toBe('answer')
    expect(answer.authority).toContain('不容易')
  })
})
