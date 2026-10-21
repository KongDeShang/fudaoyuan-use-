import { describe, it, expect, vi, beforeEach } from 'vitest'
import { reactive } from 'vue'

/**
 * 批次 2 · 续写闭环（渲染层）。
 *
 * 「继续写」要做对三件事，错了其中任何一件都等于没做：
 *   ① 上一段接进上下文，续出来的字**追加到同一条**（authority 拼上，shown 现算）；
 *   ② 续写又被掐断时 truncated 保持 true —— 按钮不能因为续了一次就消失；
 *   ③ 没被掐断的消息不给续写入口（不调用模型）。
 * 只换 llmClient 这一个碰硬件/主进程的边界，其余（displayText、persistConversation）
 * 全用真货。
 */

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: async () => {}, prompt: async () => ({ value: '' }) }
}))

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => globalThis.__llm.available,
  llmStatus: async () => ({ state: globalThis.__llm.state, currentTierId: 'plus' }),
  llmGenerate: (...args) => globalThis.__llm.generate(...args),
  llmLoad: async () => ({ ok: false, error: '测试不加载模型' }),
  llmCancel: () => globalThis.__llm.cancel(),
  llmListModels: async () => ({ ok: true, tiers: [], current: 'plus' })
}))

import { messages, busy, continueMessage } from '../src/renderer/src/utils/ai/chatSession'
import { displayText } from '../src/renderer/src/utils/ai/answerLayout'

beforeEach(() => {
  const store = { conversations: [], markDirty: () => {} }
  globalThis.__mockStore = store
  globalThis.__llm = {
    available: true,
    state: 'ready',
    generate: async () => ({ ok: false, error: '测试默认不生成' }),
    cancel: async () => false
  }
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  messages.value = []
  busy.value = false
})

describe('继续写：续写拼回同一条', () => {
  it('上一段接进上下文，续出的字追加到同一 authority，shown 现算', async () => {
    globalThis.__llm.generate = async () => ({ ok: true, text: '第二段内容。', hitLimit: false })
    const msg = reactive({ id: 1, role: 'assistant', authority: '第一段内容', cards: [], truncated: true, shown: '第一段内容' })

    await continueMessage(msg)

    expect(msg.authority).toBe('第一段内容\n第二段内容。')
    expect(msg.shown).toBe(displayText(msg.authority, msg.cards))
    expect(msg.truncated).toBe(false)
  })

  it('续写又被掐断时，truncated 保持 true（按钮还在）', async () => {
    globalThis.__llm.generate = async () => ({ ok: true, text: '第二段。', hitLimit: true })
    const msg = reactive({ id: 1, authority: '第一段', cards: [], truncated: true })

    await continueMessage(msg)

    expect(msg.authority).toBe('第一段\n第二段。')
    expect(msg.truncated).toBe(true)
  })

  it('没被掐断的消息不给续写（不调用模型）', async () => {
    const gen = vi.fn(async () => ({ ok: true, text: '不该出现' }))
    globalThis.__llm.generate = gen
    const msg = reactive({ id: 1, authority: '第一段', cards: [], truncated: false })

    await continueMessage(msg)

    expect(gen).not.toHaveBeenCalled()
    expect(msg.authority).toBe('第一段')
  })
})

describe('续写接线（源码级）', () => {
  it('自由问答 / RAG 都把主进程的 hitLimit 落成 truncated', async () => {
    const { readFileSync } = await import('node:fs')
    const { fileURLToPath } = await import('node:url')
    const { dirname, join } = await import('node:path')
    const root = dirname(fileURLToPath(import.meta.url))
    const modelCalls = readFileSync(join(root, '../src/renderer/src/ai/session/modelCalls.js'), 'utf8')
    const rag = readFileSync(join(root, '../src/renderer/src/utils/ai/rag.js'), 'utf8')
    expect(modelCalls).toContain('truncated: hitLimit')
    expect(rag).toContain('truncated: hitLimit')
  })

  it('conversation 落盘白名单含 truncated（重开会话后按钮还在）', async () => {
    const { readFileSync } = await import('node:fs')
    const { fileURLToPath } = await import('node:url')
    const { dirname, join } = await import('node:path')
    const root = dirname(fileURLToPath(import.meta.url))
    const conv = readFileSync(join(root, '../src/renderer/src/ai-core/conversation.js'), 'utf8')
    expect(conv).toContain("'truncated'")
  })
})
