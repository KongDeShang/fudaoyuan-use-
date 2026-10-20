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

describe('设置页：自适应两列', () => {
  it('基本栏用明确的主次网格；数据、关于按卡宽自动分栏；AI 栏保持单列', () => {
    expect(settings).toMatch(/activeSettingsTab === 'profile'[^>]*settings-pane--profile/)
    expect(settings).toMatch(/\.settings-pane--profile\s*\{[^}]*grid-template-columns:\s*repeat\(2/)
    expect(settings).toMatch(/#sec-lock\)\s*\{\s*grid-column:\s*2;\s*grid-row:\s*1/)
    expect(settings).toMatch(/settings-pane--profile > :deep\(#sec-class\)\s*\{[^}]*grid-column:\s*1 \/ -1/)
    expect(settings).toMatch(/activeSettingsTab === 'data'[^>]*settings-pane--grid/)
    expect(settings).toMatch(/activeSettingsTab === 'about'[^>]*settings-pane--grid/)
    expect(settings).not.toMatch(/activeSettingsTab === 'ai'[^>]*settings-pane--grid/)
    expect(settings).toContain('settings-overview')
  })

  it('按 420px 卡宽自动分栏，窄屏回落单列，卡片不跨栏断开', () => {
    expect(settings).toContain('column-width: 420px')
    expect(settings).toContain('column-gap: var(--sp-4)')
    expect(settings).toContain('break-inside: avoid')
  })
})
