import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 批 3（2026-11-03）：busy 期间的提问排队。
 *
 * 此前 sendMessage 在 busy 时直接 return——Agent 跑长问题时用户打好的字被
 * **静默丢弃**。这组用例钉住新契约：
 *   · busy 中提交 → 排队（上限 1、后到覆盖）、用户消息不上屏、onQueued 如实报告；
 *   · 当前轮结束 → 排队问题自动发出（链式）；
 *   · 不 busy 时行为与旧版一致。
 */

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
  llmGenerate: async () => ({ ok: false, error: '测试不依赖模型' }),
  llmLoad: async () => ({ ok: false }),
  llmCancel: async () => false,
  llmListModels: async () => ({ ok: true, tiers: [{ id: 'plus', installed: true }], current: 'plus' })
}))

import { messages, busy, sendMessage } from '../src/renderer/src/utils/ai/chatSession'
import { pendingAsk } from '../src/renderer/src/ai/session/runtime'

beforeEach(() => {
  const store = makeStore()
  store.conversations = []
  store.markDirty = () => {}
  globalThis.__routeStore = store
  messages.value = []
  busy.value = false
  pendingAsk.value = ''
})

describe('busy 期间的提问排队', () => {
  it('排队不丢、不上屏、onQueued 如实报告', async () => {
    busy.value = true
    const onQueued = vi.fn()
    await sendMessage('张伟的考勤怎么样', { onQueued })
    expect(pendingAsk.value).toBe('张伟的考勤怎么样')
    // 用户消息此刻不上屏：真正发送时才上屏，被覆盖的那条不能留成孤儿
    expect(messages.value.filter((/** @type {any} */ m) => m.role === 'user')).toHaveLength(0)
    expect(onQueued).toHaveBeenCalledWith(false)
  })

  it('上限 1 条：后到覆盖先到，onQueued 报告 replaced', async () => {
    busy.value = true
    const onQueued = vi.fn()
    await sendMessage('第一个问题', { onQueued })
    await sendMessage('第二个问题', { onQueued })
    expect(pendingAsk.value).toBe('第二个问题')
    expect(onQueued).toHaveBeenNthCalledWith(1, false)
    expect(onQueued).toHaveBeenNthCalledWith(2, true)
    // 覆盖发生时也没有任何用户消息上屏（第一条不该变成孤儿）
    expect(messages.value).toHaveLength(0)
  })

  it('当前轮结束后，排队问题自动发出（链式）', async () => {
    busy.value = true
    await sendMessage('李四缺勤几次')
    busy.value = false
    // 这一轮结束后（固定意图快路径），finally 里应把排队问题发出。
    // 注意：链式那一轮不继承本测试的 charDelay:0（排队发送不带 opts，
    // 打字机用产品默认速度）——所以等待窗口按打字机时长放宽。
    await sendMessage('你好', { typewriter: { charDelay: 0 } })
    await vi.waitFor(async () => {
      // 第二轮（排队的"李四缺勤几次"）也走完：busy 回到 false
      expect(busy.value).toBe(false)
      const users = messages.value.filter((/** @type {any} */ m) => m.role === 'user').map((/** @type {any} */ m) => m.content)
      expect(users).toEqual(['你好', '李四缺勤几次'])
    }, { timeout: 15000 })
    expect(pendingAsk.value).toBe('')
    // 两个问题都有回答，谁也没被丢
    expect(messages.value.filter((/** @type {any} */ m) => m.role === 'assistant').length).toBeGreaterThanOrEqual(2)
  })

  it('不 busy 时照旧立即发送，onQueued 不触发', async () => {
    const onQueued = vi.fn()
    await sendMessage('你好', { typewriter: { charDelay: 0 }, onQueued })
    expect(onQueued).not.toHaveBeenCalled()
    expect(pendingAsk.value).toBe('')
    expect(messages.value.some((/** @type {any} */ m) => m.role === 'user' && m.content === '你好')).toBe(true)
  })
})
