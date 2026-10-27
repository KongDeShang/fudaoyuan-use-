import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 批次 3b · 回答正文流式（源码级守卫）。
 *
 * 三件事必须同时成立：
 *   ① 自由问答 / RAG 把 `onChunk` 接到 `liveAnswer`（生成中边出字）；
 *   ② 忙态气泡明确写"正在生成，完成后会核对" —— 临时展示不是最终答案；
 *   ③ 流式过的回答不再演一遍打字机（否则同一段字先长出来、消失、再从头打）。
 * 另外 liveAnswer 只是临时缓冲，不落盘。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')
const runtime = read('../src/renderer/src/ai/session/runtime.js')
const finalize = read('../src/renderer/src/ai/session/finalize.js')
const modelFallback = read('../src/renderer/src/ai/session/modelFallback.js')
const modelCalls = read('../src/renderer/src/ai/session/modelCalls.js')
const send = read('../src/renderer/src/ai/session/send.js')
const rag = read('../src/renderer/src/utils/ai/rag.js')
// 忙态气泡已抽到 AiMessageList：两边一起读，断言原样
const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue') +
  read('../src/renderer/src/components/ai/AiMessageList.vue')
const conv = read('../src/renderer/src/ai-core/conversation.js')

describe('回答正文流式', () => {
  it('chatSession 暴露 liveAnswer，并在每轮开始/结束时清空', () => {
    expect(runtime).toMatch(/export const liveAnswer = ref\(''\)/)
    expect((send.match(/liveAnswer\.value = ''/g) || []).length).toBeGreaterThanOrEqual(2)
  })

  it('自由问答 / RAG 都接 onChunk，并接到 onAnswerStream', () => {
    expect(modelCalls).toContain('onChunk: (t) => { if (t && typeof onAnswerStream === \'function\') onAnswerStream(t) }')
    expect(rag).toContain('onAnswerStream')
    expect(rag).toContain('onChunk: (t) => { if (t && typeof onAnswerStream === \'function\') onAnswerStream(t) }')
    expect(send).toContain('streamAnswer: (/** @type {any} */ t) => { if (turn === turnState.seq) liveAnswer.value += t }')
    expect(modelFallback).toContain('tryRagAnswer(askText, history, store, streamThinking, streamAnswer)')
  })

  it('忙态气泡渲染 liveAnswer，并写明"完成后会核对"', () => {
    expect(panel).toContain('v-if="liveAnswer"')
    expect(panel).toContain('正在生成，完成后会核对')
    expect(panel).toContain('answerStarted: !!liveAnswer.value')
  })

  it('流式过的回答不再重演打字机', () => {
    expect(send).toContain('const streamed = !!String(liveAnswer.value || \'\').trim()')
    expect(finalize).toContain('(ctrl.signal.aborted || streamed) ? 0 : 14')
  })

  it('liveAnswer 不落盘（只是生成中的临时缓冲）', () => {
    expect(conv).not.toContain('liveAnswer')
  })
})
