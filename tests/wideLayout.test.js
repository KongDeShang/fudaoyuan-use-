import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 宽屏布局（v2.8 收尾）：
 * AI 助手与设置页的外框都铺满侧边栏之外的空间。
 * 页面变宽不等于正文一行拉满屏幕：AI 回答仍保留舒适阅读宽度，
 * 设置页用自适应两列排列卡片，窄屏自动回落单列。
 */

const read = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
const settings = read('src/renderer/src/views/Settings.vue')
const aiView = read('src/renderer/src/views/Ai.vue')

describe('宽屏：外框铺满', () => {
  it('设置页不再固定 920px 居中', () => {
    expect(settings).toMatch(/\.settings-view\s*\{[^}]*max-width:\s*none/)
    expect(settings).not.toContain('max-width: 920px')
  })

  it('AI 页面外框仍为满宽，没有额外限宽', () => {
    expect(aiView).toMatch(/\.ai-view\s*\{[^}]*width:\s*100%/)
    expect(aiView).not.toMatch(/\.ai-view\s*\{[^}]*max-width/)
  })
})

describe('设置页：设置中心布局', () => {
  it('设置页改成左侧竖导航 + 右侧单块内容画布', () => {
    expect(settings).toContain('class="settings-sidebar"')
    expect(settings).toContain('class="settings-content"')
    expect(settings).toContain('grid-template-columns: 210px minmax(0, 1fr)')
    expect(settings).toMatch(/\.settings-content\s*\{[^}]*background:\s*var\(--card\)/)
    expect(settings).toContain('settings-overview')
  })

})
