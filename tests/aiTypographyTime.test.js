import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * AI 对话排版收口：
 *   · 时间只在每轮第一条消息上方出现一次；
 *   · 全组件只使用 18 / 15 / 14 / 12 四级字号。
 */

const PANEL = readFileSync(
  new URL('../src/renderer/src/components/ai/AiChatPanel.vue', import.meta.url),
  'utf8'
)
const TEMPLATE = PANEL.slice(PANEL.indexOf('<template>'), PANEL.lastIndexOf('</template>'))

describe('AI 对话时间', () => {
  it('时间按轮次显示一次，不再挂在每条气泡底部', () => {
    expect(TEMPLATE).toContain('class="chat-turn-time"')
    expect(TEMPLATE).toContain('isTurnStart(msg, msgIndex)')
    expect(TEMPLATE).not.toContain('chat-msg__time')
  })

  it('优先使用 turnId 判断轮次，旧会话按 user/assistant 边界兜底', () => {
    expect(PANEL).toContain('msg.turnId !== prev.turnId')
    expect(PANEL).toContain("msg.role === 'user' && prev && prev.role !== 'user'")
  })
})

describe('AI 对话字号', () => {
  it('只保留 18 / 15 / 14 / 12 四级', () => {
    const sizes = [...PANEL.matchAll(/font-size:\s*([^;]+);/g)]
      .map(m => m[1].trim())
      .filter(Boolean)
    expect(new Set(sizes)).toEqual(new Set(['12px', '14px', '15px', '18px']))
  })
})
