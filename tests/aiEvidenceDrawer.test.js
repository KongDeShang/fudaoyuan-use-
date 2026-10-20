import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(root, '../src/renderer/src/components/ai/AiChatPanel.vue'), 'utf8')

describe('证据与过程改为回答内折叠', () => {
  it('默认收起，只有一个小三角作为展开入口', () => {
    expect(panel).toContain('class="ans-disclosure"')
    expect(panel).toContain(":aria-expanded=\"isEvidenceOpen(msg)\"")
    expect(panel).toContain('v-if="hasEvidence(msg) && isEvidenceOpen(msg)"')
    expect(panel).not.toContain('<el-drawer')
    expect(panel).not.toContain('class="ans-workbench"')
  })

  it('展开区只承载依据、执行过程和相关页面，不复制整段正文', () => {
    const start = panel.indexOf('class="ans-evidence"')
    const end = panel.indexOf('class="ans-block ans-block--authority"', start)
    const block = panel.slice(start, end)
    expect(block).toContain('依据')
    expect(block).toContain('执行过程')
    expect(block).toContain('相关页面')
    expect(block).toContain('<AgentTracePanel')
    expect(block).not.toContain('displayText(msg.authority')
  })

  it('三角按钮可展开、可收起，并有可读名称', () => {
    expect(panel).toContain('@click="toggleEvidence(msg)"')
    expect(panel).toContain('function toggleEvidence(msg)')
    expect(panel).toContain('function isEvidenceOpen(msg)')
    expect(panel).toContain("isEvidenceOpen(msg) ? '收起证据与过程' : '展开证据与过程'")
    expect(panel).not.toContain('class="ans-sources-pop__body"')
    expect(panel).toContain('function hasEvidence(msg)')
  })

  it('折叠区使用普通内容区，不再创建第二层对话框', () => {
    expect(panel).toContain('role="region"')
    expect(panel).toContain('aria-label="证据与执行过程"')
    expect(panel).toContain('class="ans-evidence__link"')
    expect(panel).not.toContain('role="dialog" aria-label="证据与执行过程"')
  })

  it('空证据不会硬造内容', () => {
    expect(panel).toContain('v-if="hasEvidence(msg) && isEvidenceOpen(msg)"')
    expect(panel).not.toContain('没有额外的证据或页面入口')
  })
})
