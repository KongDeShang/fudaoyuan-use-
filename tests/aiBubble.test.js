import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * AI 回答表面（2026-10-22 用户口径）：
 *   ① 助手回答不要再套卡片底：透明背景、无边框、无阴影；
 *   ② 依据行不再画左侧蓝线；
 *   ③ 正文里不出现「下一步建议 / 数字口径 / 换一种说法」这些标签。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')
// 消息区模板与样式已抽到 AiMessageList：两边一起读，断言原样
const panelSrc = read('../src/renderer/src/components/ai/AiChatPanel.vue')
const listSrc = read('../src/renderer/src/components/ai/AiMessageList.vue')
const panel = panelSrc + listSrc
const tpl = panelSrc.slice(0, panelSrc.lastIndexOf('</template>')) +
  listSrc.slice(0, listSrc.lastIndexOf('</template>'))

describe('AI 回答表面', () => {
  it('助手气泡透明、无边框、无阴影', () => {
    const block = panel.match(/\.chat-msg__bubble\s*\{([\s\S]*?)\}/)?.[1] || ''
    expect(block).toContain('background: transparent')
    expect(block).toMatch(/border:\s*0/)
    expect(block).toContain('box-shadow: none')
    expect(block).not.toContain('--chat-ai-bubble')
    expect(panel).not.toContain('var(--chat-ai-bubble-bg)')
  })

  it('依据行没有左侧竖线', () => {
    expect(panel).not.toContain('ans-line::before')
  })

  it('模板里不再出现三个内部标签', () => {
    expect(tpl).not.toContain('下一步建议')
    expect(tpl).not.toContain('数字口径')
    expect(tpl).not.toContain('换一种说法')
    expect(tpl).not.toContain('正在把这段说得更顺')
  })

  it('只保留一个自然追问，不再是「下一步建议」按钮组', () => {
    expect(tpl).toContain('class="ans-followup"')
    expect(tpl).toContain('followUpQuestion(msg)')
    expect(tpl).not.toContain('ans-next__label')
  })

  it('用户气泡仍有明确边界', () => {
    expect(panel).toMatch(/\.chat-msg--user \.chat-msg__text\s*\{[^}]*border-radius:\s*14px/)
    expect(panel).toMatch(/\.chat-msg--user \.chat-msg__text\s*\{[^}]*border-bottom-right-radius:\s*6px/)
  })
})
