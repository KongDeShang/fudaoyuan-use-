import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * AI 助手页的宽度（2026-10-08 · 用户口径："对话页面可以布满整个页面（除了侧边栏）"）。
 *
 * 这一页原来被 `views/Ai.vue` 一句 `max-width: 900px; margin: 0 auto` 压在 900px ——
 * 比设置页还窄，宽屏上左右各空一大片（父级 `.app-main` 只有 24px 内边距，没有别的约束）。
 *
 * 铺满**不等于**一行字拉满整屏：字太长会读串行。所以口径是"**外框铺满、正文限一个
 * 较宽的上限**"（用户选定 900–1100px），实现方式是**一层 `.chat-inner` 包住三个子块**，
 * 而不是给 `.chat-messages` / `.chat-quick` / `.chat-input` 各写一遍 max-width ——
 * 分三处写会有两个可见副作用：`.chat-quick` 那条 border-top（输入区上方唯一的分隔线）
 * 只跨 1080，与输入区之间冒出一条"断头线"；消息区的滚动条从面板右缘跳到 1080 处。
 *
 * 这些错都**不会报错**，只会在宽屏上看起来"有点怪" —— 所以钉在测试里。
 */

const PANEL = '../src/renderer/src/components/ai/AiChatPanel.vue'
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

describe('聊天面板：正文限宽只有**一处**', () => {
  const src = read(PANEL)

  it('max-width: 820px 恰好一次（分三处写就会出现"断头线"和跳动的滚动条）', () => {
    // 收窄到 820 是「参照豆包」那一版定的（中文长文最好读的宽度）；
    // 不变的是**只能有一处**：分三处写就会出现断头线。
    expect((src.match(/max-width:\s*820px/g) || []).length).toBe(1)
  })

  it('限宽那一处在 .chat-inner 里且居中；flex/min-height 仍留在原块', () => {
    const blocks = [...src.matchAll(/\.chat-inner\s*\{[^}]*\}/g)].map((m) => m[0])
    expect(blocks.length, '.chat-inner 规则块数量变了？').toBe(2)
    const withWidth = blocks.find((b) => /max-width:/.test(b))
    expect(withWidth, '没有一个 .chat-inner 写限宽了？').toBeTruthy()
    expect(withWidth).toContain('max-width: 820px')
    expect(withWidth).toContain('margin: 0 auto')
    // 这两个是滚动布局，和限宽是两件事：少了它们，overflow-y 会把整列顶出面板
    const layout = blocks.find((b) => /min-height: 0/.test(b))
    expect(layout, 'flex/min-height 那块没了？').toBeTruthy()
    expect(layout).toContain('flex: 1')
  })

  it('.chat-inner 是 .ai-panel 的直接子元素，且排在三个子块之前', () => {
    const panel = src.indexOf('class="ai-panel"')
    const inner = src.indexOf('class="chat-inner"')
    expect(panel).toBeGreaterThan(-1)
    expect(inner).toBeGreaterThan(panel)
    for (const cls of ['class="chat-messages"', 'class="chat-quick"', 'class="chat-input"']) {
      expect(src.indexOf(cls), `${cls} 不在 .chat-inner 之后`).toBeGreaterThan(inner)
    }
  })

  it('三个子块自己**不许**再有 max-width（否则就是"每处各写一遍"又回来了）', () => {
    for (const cls of ['.chat-messages', '.chat-quick', '.chat-input']) {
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
})
