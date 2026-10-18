import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 批次 7 · 下一步建议极致极简（源码级守卫）。
 *
 * 用户口径：不要按钮森林 —— 追问/换视角合成一条淡字；相关页面缩成右下角一个 ↗。
 * 这里钉住旧的三个按钮排已经不在了、新的两条路（ans-next / ans-refs-hover）接上了。
 */

const root = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(root, '../src/renderer/src/components/ai/AiChatPanel.vue'), 'utf8')
const tpl = panel.slice(0, panel.lastIndexOf('</template>'))

describe('下一步建议：一条淡字 + 更多', () => {
  it('旧的 lenses / refs / suggest 三排按钮已移除', () => {
    expect(tpl).not.toContain('class="ans-lenses"')
    expect(tpl).not.toContain('class="ans-refs"')
    expect(tpl).not.toContain('class="ans-suggest"')
  })

  it('默认只露第 1 条，其余收进「更多」', () => {
    expect(tpl).toContain('class="ans-next"')
    expect(tpl).toContain('↳ {{ nextStepsOf(msg)[0].label }}')
    expect(tpl).toContain('v-if="nextStepsOf(msg).length > 1"')
    expect(tpl).toContain('nextStepsOf(msg).slice(1)')
    expect(tpl).toContain('更多')
  })

  it('相关页面收成右下角一个带 aria-label 的 ↗，hover 才展开', () => {
    expect(tpl).toContain('class="ans-refs-hover"')
    expect(tpl).toContain('aria-label="相关页面"')
    expect(panel).toMatch(/\.ans-refs-hover__list\s*\{[\s\S]*?display:\s*none/)
    expect(panel).toContain('.ans-refs-hover:hover .ans-refs-hover__list')
    expect(panel).toContain('.ans-refs-hover:focus-within .ans-refs-hover__list')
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
})
