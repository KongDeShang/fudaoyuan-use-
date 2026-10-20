import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 批次 7 · 下一步建议极致极简（源码级守卫）。
 *
 * 用户口径：不要按钮森林 —— 追问/换视角合成一条淡字；相关页面与报告、回滚、
 * 重试、继续写统一收进右下角一个“更多”动作簇。
 */

const root = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(root, '../src/renderer/src/components/ai/AiChatPanel.vue'), 'utf8')
const tpl = panel.slice(0, panel.lastIndexOf('</template>'))

describe('下一步建议：只留一条淡字', () => {
  it('旧的 lenses / refs / suggest 三排按钮已移除', () => {
    expect(tpl).not.toContain('class="ans-lenses"')
    expect(tpl).not.toContain('class="ans-refs"')
    expect(tpl).not.toContain('class="ans-suggest"')
  })

  it('只露第 1 条，不再有「更多」', () => {
    expect(tpl).toContain('class="ans-next"')
    expect(tpl).toContain('class="ans-next__label"')
    expect(tpl).toContain('下一步建议')
    expect(tpl).toContain('↳ {{ nextStepsOf(msg)[0].label }}')
    expect(tpl).not.toContain('ans-next__more')
    expect(tpl).not.toContain('nextStepsOf(msg).slice(1)')
  })

  it('相关页面与低频动作统一收进右下角动作簇', () => {
    expect(tpl).toContain('class="ans-actions"')
    expect(tpl).toContain('aria-label="更多回答操作"')
    expect(tpl).toContain('v-for="r in panelRefs(msg)"')
    expect(tpl).toContain(":command=\"{ kind: 'ref', ref: r }\"")
    expect(tpl).not.toContain('ans-refs-hover')
    expect(panel).toMatch(/\.ans-actions\s*\{[\s\S]*?position:\s*absolute/)
    expect(panel).toContain('.ans-actions:focus-within')
  })

  it('候选合并顺序：换视角在前、追问在后（后者留给批次 8 接更聪明的内容）', () => {
    expect(panel).toContain('function nextStepsOf')
    expect(panel).toMatch(/for \(const l of lensesOf\(msg\)\)/)
    // 普通回答只用 msg.suggest；兜底气泡（老会话没有 suggest）才退回当前页问法
    expect(panel).toContain('msg.isHelp ? suggestOf(msg) : []')
    expect(panel).toContain('function runNextStep')
    expect(panel).toContain("step.kind === 'lens'")
    expect(panel).toContain("step.kind === 'ask'")
  })

  it('依据入口在气泡右上角，点开进入答案工作台', () => {
    expect(tpl).toContain('ans-bubble__meta')
    expect(tpl).toContain('ans-sources-trigger')
    expect(tpl).toContain('@click="openFocus(msg)"')
    expect(tpl).toContain('`依据 ${sourceTotal(msg)} 条`')
    expect(tpl).not.toContain('class="ans-sources"')
  })

  it('数字纠正 / 数据缺口 / 无法确认用三种不同措辞', () => {
    expect(tpl).toContain('已按档案纠正')
    expect(tpl).toContain('本机暂无这类记录')
    expect(tpl).toContain('这条暂时无法确认')
    expect(tpl).toContain('ans-badge--gap')
    expect(tpl).toContain('ans-badge--unknown')
  })
})
