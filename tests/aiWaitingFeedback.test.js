import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 等待反馈的源码级接线（批次 D）。
 *
 * 纯函数（waitingStatus）另测；这里钉的是"界面真的接了"：
 * 等待气泡要能被读屏播报、显示文字而不是只有三个点；意外失败要能重试。
 */

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')
// 等待气泡与消息模板已抽到 AiMessageList：两边一起读，断言原样
const panel = read('src/renderer/src/components/ai/AiChatPanel.vue') +
  read('src/renderer/src/components/ai/AiMessageList.vue')
const conversation = read('src/renderer/src/ai-core/conversation.js')
const send = read('src/renderer/src/ai/session/send.js')

describe('AI 等待气泡：状态文字 + 可播报', () => {
  it('等待气泡有 role=status 和 aria-live，文字取自 waiting.text', () => {
    expect(panel).toContain('role="status"')
    expect(panel).toContain('aria-live="polite"')
    expect(panel).toContain('{{ waiting.text }}')
    expect(panel).toContain('typing-indicator__dots')
  })

  it('waiting 由 waitingStatus 计算，喂入 waitPhase / llmState / noModel / elapsedMs', () => {
    expect(panel).toContain('waitingStatus({')
    expect(panel).toContain('waitPhase: waitPhase.value')
    expect(panel).toContain('llmState: llmState.value')
    expect(panel).toContain('noModel: noModel.value')
    expect(panel).toContain('elapsedMs:')
  })

  it('面板从 chatSession 引入了 waitPhase / busySince / llmState', () => {
    expect(panel).toMatch(/waitPhase,\s*busySince,\s*llmState/)
  })
})

describe('意外失败可重试', () => {
  it('规则层统计出错的那条消息带原问题和 error 标记', () => {
    // 从出错那句话截到**它后面**第一次收尾（busy.value = false）——
    // 全局第一次出现会在文件更靠前的其它函数里，slice 会拿到空串。
    const start = send.indexOf('抱歉，统计出错了')
    const block = send.slice(start, send.indexOf('busy.value = false', start))
    expect(block).toContain('question: q')
    expect(block).toContain('error: true')
  })

  it('界面据此只在 error 那条上挂重试，并用原问题重新发送', () => {
    expect(panel).toContain('v-if="msg.error"')
    expect(panel).toContain('retryMessage(msg)')
    const fn = panel.slice(panel.indexOf('function retryMessage'), panel.indexOf('/**', panel.indexOf('function retryMessage')))
    expect(fn).toContain('msg.question')
    expect(fn).toContain('sendMessage(msg.question')
  })

  it('error 在会话白名单里，重开后重试出口不回退', () => {
    expect(conversation).toMatch(/STORED_FIELDS[\s\S]*'error'/)
    expect(conversation).toContain('error: !!out.error')
    expect(conversation).toContain('error: !!m.error')
  })
})
