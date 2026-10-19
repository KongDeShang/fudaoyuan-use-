import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(root, '../src/renderer/src/components/ai/AiChatPanel.vue'), 'utf8')

describe('B4 AI 阅读面板与宽度', () => {
  it('会话主列按 920 / 880 / 820 三档收放，抽屉保持全宽', () => {
    expect(panel).toMatch(/\.chat-inner\s*\{[\s\S]*?max-width:\s*920px/)
    expect(panel).toContain('@media (max-width: 1365px)')
    expect(panel).toContain('max-width: 880px')
    expect(panel).toContain('@media (max-width: 1120px)')
    expect(panel).toContain('max-width: 820px')
    expect(panel).toMatch(/\.ai-panel--compact \.chat-inner\s*\{[\s\S]*?max-width:\s*100%/)
  })

  it('助手消息按长度/结构切换短正文与轻阅读面板', () => {
    expect(panel).toContain("'chat-msg__content--reading': readingMessage(msg)")
    expect(panel).toContain("'chat-msg__content--data': dataWideMessage(msg)")
    expect(panel).toContain('function readingMessage(msg)')
    expect(panel).toContain('function dataWideMessage(msg)')
    expect(panel).toMatch(/content:not\(\.chat-msg__content--reading\)[\s\S]*?box-shadow:\s*none/)
  })

  it('阅读面板是浅底、极轻边框、左侧品牌细线，不用重阴影', () => {
    expect(panel).toMatch(/content--reading \.chat-msg__bubble[\s\S]*?border-radius:\s*15px/)
    expect(panel).toMatch(/content--reading \.chat-msg__bubble::before[\s\S]*?width:\s*2px/)
    expect(panel).toMatch(/content--reading \.chat-msg__bubble[\s\S]*?box-shadow:\s*none/)
    expect(panel).not.toContain('chat-msg__bubble::after')
  })

  it('数据回答可接近整列，纯文字正文仍限制在舒适阅读宽度', () => {
    expect(panel).toMatch(/\.chat-msg--assistant \.chat-msg__content\s*\{[\s\S]*?max-width:\s*820px/)
    expect(panel).toMatch(/\.chat-msg--assistant \.chat-msg__content--data\s*\{[\s\S]*?max-width:\s*100%/)
    expect(panel).toMatch(/\.chat-msg--user \.chat-msg__content\s*\{[\s\S]*?max-width:\s*70%/)
  })

  it('过程统一进证据与过程入口，不再保留深度思考折叠块', () => {
    expect(panel).not.toContain('<details v-if="msg.trace && msg.trace.length" class="ans-think">')
    expect(panel).toContain('aria-label="打开证据与执行过程"')
    expect(panel).toContain('v-if="hasEvidence(msg)"')
    expect(panel).toContain('nextStepsOf(msg)[0]')
    expect(panel).not.toMatch(/\sv-html\s*=/)
  })

  it('输入区仍在同一个会话列里，和正文对齐', () => {
    const innerStart = panel.indexOf('<div class="chat-inner">')
    const inputStart = panel.indexOf('<div class="chat-input">')
    expect(innerStart).toBeGreaterThan(-1)
    expect(inputStart).toBeGreaterThan(innerStart)
  })
})
