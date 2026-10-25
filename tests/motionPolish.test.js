import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')

describe('关键状态微交互', () => {
  it('待办完成有划线与小下沉，且不循环', () => {
    const tasks = read('src/renderer/src/views/Tasks.vue')
    expect(tasks).toContain('@keyframes task-done-strike')
    expect(tasks).toContain('@keyframes task-done-sink')
    expect(tasks).toContain('animation: task-done-sink 180ms')
  })

  it('工作范围切换有短促过渡', () => {
    const scope = read('src/renderer/src/components/layout/WorkspaceScope.vue')
    expect(scope).toContain('name="scope-swap"')
    expect(scope).toContain('.scope-swap-enter-active')
  })

  it('AI 新回答分段出现，并尊重 reduced-motion', () => {
    // 消息动画随模板抽到 AiMessageList：两边一起读，断言原样
    const ai = read('src/renderer/src/components/ai/AiChatPanel.vue') +
      read('src/renderer/src/components/ai/AiMessageList.vue')
    expect(ai).toContain('@keyframes ans-reveal')
    expect(ai).toContain('prefers-reduced-motion: reduce')
  })
})
