import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('真实进度接线', () => {
  const chat = read('../src/renderer/src/utils/ai/chatSession.js')
  const modelFallback = read('../src/renderer/src/ai/session/modelFallback.js')
  const complexAgent = read('../src/renderer/src/ai/session/complexAgent.js')
  const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue')
  const loop = read('../src/renderer/src/utils/ai/agentLoop.js')

  it('Agent 在工具执行前发出 tool-start，执行后发出 tool', () => {
    expect(loop).toContain("onEvent({ type: 'tool-start'")
    expect(loop).toContain("onEvent({ type: 'tool'")
    expect(loop.indexOf("type: 'tool-start'")).toBeLessThan(loop.indexOf("type: 'tool',"))
  })

  it('chatSession 把 onEvent 转成 liveProgress，并传给 Agent', () => {
    expect(chat).toContain('liveProgress')
    expect(chat).toContain('progressFromEvent(event)')
    expect(complexAgent).toContain('{ complex: true, onEvent: onProgress }')
    expect(modelFallback).toContain('tryAgent(askText, history, { onEvent: onProgress })')
  })

  it('面板把真实进度交给 waitingStatus', () => {
    expect(panel).toContain('liveProgress')
    expect(panel).toContain("progress: liveProgress.value?.text || ''")
  })
})
