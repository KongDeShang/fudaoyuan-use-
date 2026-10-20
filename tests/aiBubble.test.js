import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 批次 6 · AI 回答气泡（源码级守卫）。
 *
 * 用户口径：整条 AI 回答要是一块有底色、圆润、有质感的气泡 ——
 * 不是只有正文那几行套了底、卡片和入口悬在外面。这里钉三件事：
 *   ① 模板里只有**一个** `.chat-msg__bubble`，且它包住正文/卡片（在 foot 之前）；
 *   ② 底色/边框/圆角/阴影走 tokens.css 的 `--chat-ai-bubble-*`，深浅两态都定义；
 *   ③ 用户气泡的圆角与 AI 气泡呼应。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')
const panel = read('../src/renderer/src/components/ai/AiChatPanel.vue')
const tokens = read('../src/renderer/src/styles/tokens.css')
// 组件里有很多嵌套的 `<template #dropdown>`，根模板的结束标签是**最后一个**
const tpl = panel.slice(0, panel.lastIndexOf('</template>'))

describe('AI 回答气泡', () => {
  it('只有一个气泡容器，且包住正文与卡片', () => {
    const opens = tpl.match(/class="chat-msg__bubble"/g) || []
    expect(opens).toHaveLength(1)
    const bubble = tpl.indexOf('class="chat-msg__bubble"')
    const authority = tpl.indexOf('ans-block--authority')
    const actions = tpl.indexOf('class="ans-actions"')
    expect(bubble).toBeGreaterThan(0)
    expect(bubble).toBeLessThan(authority)
    expect(authority).toBeLessThan(actions)
  })

  it('气泡样式走 token（底色 / 边框 / 圆角 / 阴影），不写死颜色', () => {
    expect(panel).toMatch(/\.chat-msg__bubble\s*\{[\s\S]*?var\(--chat-ai-bubble-bg\)/)
    expect(panel).toMatch(/var\(--chat-ai-bubble-line\)/)
    expect(panel).toMatch(/var\(--chat-ai-bubble-radius\)/)
    expect(panel).toMatch(/var\(--chat-ai-bubble-shadow\)/)
  })

  it('浅色与深色两套 token 都定义了', () => {
    for (const name of ['--chat-ai-bubble-bg:', '--chat-ai-bubble-line:', '--chat-ai-bubble-radius:', '--chat-ai-bubble-shadow:']) {
      expect((tokens.match(new RegExp(name.replace(/[-:]/g, m => '\\' + m), 'g')) || []).length, name).toBe(2)
    }
  })

  it('用户气泡圆角与 AI 气泡呼应（14px / 6px 小角）', () => {
    expect(panel).toMatch(/\.chat-msg--user \.chat-msg__text\s*\{[^}]*border-radius:\s*14px/)
    expect(panel).toMatch(/\.chat-msg--user \.chat-msg__text\s*\{[^}]*border-bottom-right-radius:\s*6px/)
  })
})
