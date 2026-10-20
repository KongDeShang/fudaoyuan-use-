import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * AI 回答周边层级：
 *   · 每条正常回答只有一个右下角动作簇；
 *   · 复制与“更多”在里面，相关页面/报告/回滚/重试/继续写不再各占一排；
 *   · 失败态只保留失败块里的一个主操作。
 */

const PANEL = readFileSync(
  new URL('../src/renderer/src/components/ai/AiChatPanel.vue', import.meta.url),
  'utf8'
)
const TEMPLATE = PANEL.slice(PANEL.indexOf('<template>'), PANEL.lastIndexOf('</template>'))
const CODE = PANEL.replace(/<!--[\s\S]*?-->/g, '')

describe('AI 回答动作层级', () => {
  it('只有一个回答动作簇，旧的独立工具栏已移除', () => {
    expect((TEMPLATE.match(/class="ans-actions"/g) || []).length).toBe(1)
    expect(TEMPLATE).not.toContain('chat-msg__foot')
    expect(TEMPLATE).not.toContain('chat-msg__tools')
    expect(TEMPLATE).not.toContain('ans-copy-btn')
    expect(TEMPLATE).not.toContain('ans-refs-hover')
    expect(TEMPLATE).not.toContain('chat-msg__avatar')
  })

  it('复制与更多在同一簇，低频动作都进入菜单', () => {
    expect(TEMPLATE).toContain('aria-label="复制"')
    expect(TEMPLATE).toContain('aria-label="更多回答操作"')
    for (const action of ['report', 'rollback', 'retry', 'continue']) {
      expect(TEMPLATE).toContain(`command="${action}"`)
    }
    expect(TEMPLATE).toContain('v-for="r in panelRefs(msg)"')
  })

  it('失败态不显示复制、更多、下一步建议或证据入口', () => {
    const meta = TEMPLATE.slice(
      TEMPLATE.indexOf('class="ans-bubble__meta"') - 200,
      TEMPLATE.indexOf('class="ans-bubble__meta"') + 20
    )
    expect(meta).toContain('!msg.failure')
    expect(TEMPLATE).toMatch(/v-if="!msg\.failure && \(msg\.shown \|\| msg\.authority \|\| hasAnswerMenu\(msg\)\)"/)
    expect(TEMPLATE).toMatch(/nextStepsOf\(msg\)\.length && !msg\.failure/)
  })

  it('空结果不强行给下一步，小样本和空结果保持安静', () => {
    expect(TEMPLATE).toMatch(/!msg\.isEmpty/)
    expect(TEMPLATE).toContain('!msg.partial')
    expect(TEMPLATE).toContain('!msg.tierGap')
  })

  it('动作簇靠 CSS 分层，不再为每条工具单独留常驻按钮', () => {
    expect(CODE).toMatch(/\.ans-actions\s*\{[\s\S]*?position:\s*absolute/)
    expect(CODE).toContain('.chat-msg__bubble:hover .ans-actions')
    expect(CODE).toContain('.ans-actions:focus-within')
    expect(CODE).toMatch(/\.ans-actions\s*\{[\s\S]*?opacity:\s*0/)
    expect(CODE).toContain('@media (hover: none)')
    expect(CODE).toMatch(/\.ans-next\s*\{[\s\S]*?padding-right:\s*52px/)
  })
})
