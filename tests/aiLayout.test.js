import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * AI 助手页的宽度（2026-10-08 · 用户口径："对话页面可以布满整个页面（除了侧边栏）"）。
 *
 * 这一页原来被 `views/Ai.vue` 一句 `max-width: 900px; margin: 0 auto` 压在 900px ——
 * 比设置页还窄，宽屏上左右各空一大片（父级 `.app-main` 只有 24px 内边距，没有别的约束）。
 *
 * 铺满**不等于**一行字拉满整屏：字太长会读串行。所以口径是"**外框铺满、正文限一个
 * 较宽的上限**"，实现方式是**一层 `.chat-inner` 包住两个子块**，
 * 而不是给 `.chat-messages` / `.chat-input` 各写一遍 max-width ——
 * 分两处写会有两个可见副作用：输入区的 border-top 只跨一半，
 * 与消息区之间冒出一条"断头线"；消息区的滚动条从面板右缘跳到中间。
 *
 * 这些错都**不会报错**，只会在宽屏上看起来"有点怪" —— 所以钉在测试里。
 */

const PANEL = '../src/renderer/src/components/ai/AiChatPanel.vue'
const LIST = '../src/renderer/src/components/ai/AiMessageList.vue'
const VIEW = '../src/renderer/src/views/Ai.vue'
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8')

describe('AI 助手页：铺满内容区', () => {
  it('Ai.vue 的 .ai-view 不再限宽（只留 .app-main 那 24px 内边距）', () => {
    const src = read(VIEW)
    const block = /\.ai-view\s*\{[^}]*\}/.exec(src)
    expect(block, 'Ai.vue 里找不到 .ai-view 规则块').toBeTruthy()
    expect(block[0]).not.toContain('max-width')
  })
})

describe('聊天面板：外框铺满，正文按阅读宽度收放', () => {
  // 消息气泡的限宽样式随模板抽到了 AiMessageList：两边一起读，守卫不变
  const src = read(PANEL) + read(LIST)

  it('会话框架铺满内容区，不再用 920/880/820 固定限宽', () => {
    expect(src).toMatch(/\.chat-inner\s*\{[^}]*max-width:\s*none/)
    expect(src).toMatch(/\.chat-inner\s*\{[^}]*padding-inline:\s*clamp/)
    expect(src).not.toContain('max-width: 920px')
    expect(src).not.toContain('max-width: 880px')
    expect(src).not.toContain('max-width: 820px')
  })

  it('限宽在 .chat-inner 里且居中；flex/min-height 仍留在原块', () => {
    const blocks = [...src.matchAll(/\.chat-inner\s*\{[^}]*\}/g)].map((m) => m[0])
    expect(blocks.length, '.chat-inner 规则块数量变了？').toBeGreaterThanOrEqual(2)
    const withWidth = blocks.find((b) => /max-width:\s*none/.test(b))
    expect(withWidth, '没有一个 .chat-inner 明确声明铺满？').toBeTruthy()
    expect(withWidth).toContain('padding-inline')
    // 这两个是滚动布局，和限宽是两件事：少了它们，overflow-y 会把整列顶出面板
    const layout = blocks.find((b) => /min-height: 0/.test(b))
    expect(layout, 'flex/min-height 那块没了？').toBeTruthy()
    expect(layout).toContain('flex: 1')
  })

  it('.chat-inner 是 .ai-panel 的直接子元素，且排在两个子块之前', () => {
    const panel = src.indexOf('class="ai-panel"')
    const inner = src.indexOf('class="chat-inner"')
    expect(panel).toBeGreaterThan(-1)
    expect(inner).toBeGreaterThan(panel)
    for (const cls of ['class="chat-messages"', 'class="chat-input"']) {
      expect(src.indexOf(cls), `${cls} 不在 .chat-inner 之后`).toBeGreaterThan(inner)
    }
  })

  it('两个子块自己**不许**再有 max-width（否则就是"每处各写一遍"又回来了）', () => {
    for (const cls of ['.chat-messages', '.chat-input']) {
      const re = new RegExp(`\\${cls}\\s*\\{[^}]*\\}`)
      const m = re.exec(src)
      expect(m, `${cls} 规则块找不到`).toBeTruthy()
      expect(m[0], `${cls} 又自己限了宽`).not.toContain('max-width')
    }
  })

  it('气泡仍按消息列的百分比收窄（列宽了气泡自然变宽，不是把气泡改成满宽）', () => {
    const m = /\.chat-msg__content\s*\{[^}]*\}/.exec(src)
    expect(m).toBeTruthy()
    expect(m[0]).toContain('max-width: 88%')
  })

  it('助手正文保留舒适阅读宽度，数据宽表仍可用满宽', () => {
    expect(src).toMatch(/\.chat-msg--assistant \.chat-msg__content\s*\{[^}]*max-width:\s*min\(1040px, 92%\)/)
    expect(src).toMatch(/\.chat-msg--assistant \.chat-msg__content--data\s*\{[^}]*max-width:\s*100%/)
  })
})
