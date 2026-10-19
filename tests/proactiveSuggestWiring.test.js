import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(root, '../src/renderer/src/components/ai/AiChatPanel.vue'), 'utf8')

describe('主动建议接线', () => {
  it('只出现在欢迎块，最多三条', () => {
    expect(panel).toContain('v-if="proactiveItems.length"')
    expect(panel).toContain('今天值得关注')
    expect(panel).toContain('v-for="item in proactiveItems"')
    expect(panel).toContain('buildProactiveSuggestions(store')
  })

  it('点击即问，并可单独“不再提醒”', () => {
    expect(panel).toContain('@click="ask(item.ask)"')
    expect(panel).toContain('@click="dismissProactive(item.id)"')
    expect(panel).toContain('proactiveDismissed')
    expect(panel).toContain("markDirty('settings')")
  })

  it('没有红点和多入口扩张（本批只做欢迎块）', () => {
    expect(panel).not.toContain('proactive-badge')
    expect(panel).not.toContain('ProactiveDot')
  })
})
