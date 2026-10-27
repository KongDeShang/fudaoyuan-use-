import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 批次 3a · 思考过程流式（源码级接线）。
 *
 * 价值在"生成期间就有反馈"，钉的是这条链路的四个接点：
 *   ① chatSession 暴露 liveThinking，并在每轮提问开始时清空（残片不串轮）；
 *   ② 自由问答 / RAG 两条 qa 路径都把思考段增量喂进这个缓冲；
 *   ③ 面板忙态只显示"正在处理"，不把 liveThinking 原文渲染出来；
 *   ④ 思考只是过程展示，不落盘（conversation 白名单不含 liveThinking）。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('思考流式接线', () => {
  const send = read('../src/renderer/src/ai/session/send.js')
  const runtime = read('../src/renderer/src/ai/session/runtime.js')
  const modelFallback = read('../src/renderer/src/ai/session/modelFallback.js')
  const rag = read('../src/renderer/src/utils/ai/rag.js')
  // 忙态渲染在 AiMessageList 里：两边一起读，断言原样
  const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue') +
    read('../src/renderer/src/components/ai/AiMessageList.vue')
  const conv = read('../src/renderer/src/ai-core/conversation.js')

  it('chatSession 暴露 liveThinking，并在每轮开始时清空', () => {
    expect(runtime).toMatch(/export const liveThinking = ref\(''\)/)
    expect(send).toMatch(/liveThinking\.value = ''/)
  })

  it('自由问答 / RAG 都把思考段增量喂进流式缓冲', () => {
    expect(send).toContain('streamThinking: (/** @type {any} */ t) => { if (turn === turnState.seq) liveThinking.value += t }')
    expect(modelFallback).toContain('tryRagAnswer(askText, history, store, streamThinking, streamAnswer)')
    expect(modelFallback).toContain('tryCasualChat(askText, history, streamThinking, streamAnswer)')
    expect(rag).toContain('onThinkingStream')
  })

  it('面板忙态不渲染原始思考，只把 thinkingStarted 交给 waitingStatus', () => {
    expect(panel).toContain('liveThinking')
    expect(panel).not.toMatch(/v-if="liveThinking"/)
    expect(panel).not.toContain('ans-think--live')
    expect(panel).toMatch(/thinkingStarted: !!liveThinking\.value/)
  })

  it('思考过程不落盘（白名单不含 liveThinking）', () => {
    expect(conv).not.toContain('liveThinking')
  })
})
