import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(root, '../src/renderer/src/components/ai/AiChatPanel.vue'), 'utf8')

describe('B5 聚焦模式与证据抽屉', () => {
  it('宽屏右侧、窄屏底部，关闭后不离开原会话', () => {
    expect(panel).toContain("focusDrawerDirection.value = narrow ? 'btt' : 'rtl'")
    expect(panel).toContain("focusDrawerSize.value = narrow ? '78%' : '720px'")
    expect(panel).toContain('v-model="focusOpen"')
  })

  it('抽屉只承载依据、执行过程和相关页面，不复制整段正文', () => {
    const start = panel.indexOf('<div class="ans-workbench"')
    const end = panel.indexOf('</el-drawer>', start)
    const block = panel.slice(start, end)
    expect(block).toContain('依据')
    expect(block).toContain('执行过程')
    expect(block).toContain('相关页面')
    expect(block).toContain('<AgentTracePanel')
    expect(block).not.toContain('displayText(focusMsg')
    expect(block).not.toContain('focusMsg.authority')
  })

  it('依据入口从弹层改为一个按钮，打开工作台', () => {
    expect(panel).toContain('@click="openFocus(msg)"')
    expect(panel).not.toContain('class="ans-sources-pop__body"')
    expect(panel).toContain('function hasEvidence(msg)')
    expect(panel).toContain('aria-label="打开证据与执行过程"')
  })

  it('抽屉使用 Element Plus 的焦点管理，并提供关闭与页面入口', () => {
    expect(panel).toContain('append-to-body')
    expect(panel).toContain('destroy-on-close')
    expect(panel).toContain('role="dialog" aria-label="证据与执行过程"')
    expect(panel).toContain('aria-label="关闭证据面板"')
    expect(panel).toContain('class="ans-workbench__link"')
  })

  it('空证据不会硬造内容', () => {
    expect(panel).toContain('这条回答没有额外的证据或页面入口。')
    expect(panel).toContain('v-if="!hasEvidence(focusMsg)"')
  })
})
