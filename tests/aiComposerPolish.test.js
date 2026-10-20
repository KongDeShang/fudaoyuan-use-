import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * AI 助手输入区极简化（v2.8）：
 *   · 页面背景不再做渐变；
 *   · 输入框上方不再堆范围/长度/模型状态文字；
 *   · 只有一个圆角输入框，发送图标并入右下角；
 *   · 回答结束后自动把焦点还给输入框，不要求用户再点一次。
 */

const PANEL = readFileSync(
  new URL('../src/renderer/src/components/ai/AiChatPanel.vue', import.meta.url),
  'utf8'
)
const TEMPLATE = PANEL.slice(PANEL.indexOf('<template>'), PANEL.lastIndexOf('</template>'))

describe('AI 助手输入区', () => {
  it('不再显示页面级本机说明，只保留一个搜索入口', () => {
    expect(TEMPLATE).not.toContain('回答都由本机数据算出')
    expect(TEMPLATE).not.toContain('默认不联网、不上传')
    expect(TEMPLATE).toContain('class="chat-toolbar"')
    expect(TEMPLATE).not.toContain('chat-authority-note')
  })

  it('输入框上方没有范围、长度、模型状态三排文字', () => {
    expect(TEMPLATE).not.toContain('class="chat-context"')
    expect(TEMPLATE).not.toContain('class="chat-input__status"')
    expect(TEMPLATE).not.toContain('class="chat-input__length"')
  })

  it('只有一个圆角输入框，发送键是右下角图标', () => {
    expect(TEMPLATE).toContain('class="chat-composer"')
    expect(TEMPLATE).toContain('class="chat-composer__send"')
    expect(TEMPLATE).toMatch(/aria-label="发送"/)
    // 按钮里只有图标，不再写“发送”两个字
    const sendBlock = TEMPLATE.slice(
      TEMPLATE.indexOf('class="chat-composer__send"'),
      TEMPLATE.indexOf('</button>', TEMPLATE.indexOf('class="chat-composer__send"'))
    )
    expect(sendBlock).not.toMatch(/<\/el-icon>\s*发送/)
    expect(sendBlock).toContain('Promotion')
  })

  it('对话背景是纯色，不再加渐变', () => {
    expect(PANEL).toMatch(/\.chat-messages\s*\{\s*background:\s*transparent;/)
    expect(PANEL).not.toMatch(/\.chat-messages\s*\{[^}]*linear-gradient/)
  })

  it('回答完成后自动聚焦输入框', () => {
    expect(PANEL).toContain('function keepFocusWhile')
    expect(PANEL).toContain('keepComposerFocus = true')
    expect(PANEL).toContain('focusComposer()')
    expect(PANEL).toMatch(/watch\(busy,[\s\S]*?else if \(waitClock\)[\s\S]*?focusComposer\(\)/)
  })
})
