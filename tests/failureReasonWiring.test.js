import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('失败原因接线', () => {
  const chat = read('../src/renderer/src/utils/ai/chatSession.js')
  const message = read('../src/renderer/src/ai/session/message.js')
  const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue')
  const conv = read('../src/renderer/src/utils/ai/conversation.js')

  it('chatSession 推断并写入 failure，埋点记录 code', () => {
    expect(chat).toContain('inferFailureCode')
    expect(chat).toContain('failureFor')
    expect(message).toContain('failure,')
    expect(chat).toContain('failureReason: failure?.code')
  })

  it('面板显示标题、说明，并只对可重试原因挂重试', () => {
    expect(panel).toContain('v-if="msg.failure"')
    expect(panel).toContain('msg.failure.title')
    expect(panel).toContain('msg.failure.detail')
    expect(panel).toContain('v-if="msg.failure.retryable"')
  })

  it('failure 经过落盘白名单与读回净化', () => {
    expect(conv).toMatch(/STORED_FIELDS[\s\S]*'failure'/)
    expect(conv).toContain('sanitizeFailure')
    expect(conv).toContain('failure: sanitizeFailure')
  })
})
