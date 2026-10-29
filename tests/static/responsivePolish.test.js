import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (p) => readFileSync(fileURLToPath(new URL('../../src/renderer/src/' + p, import.meta.url)), 'utf8')

/** P-5：宽窄屏适配的静态契约（不靠人眼看截图，钉住容器限宽与换行规则）。 */
describe('P-5 宽窄屏适配契约', () => {
  it('AI 空态容器限宽 720px 并居中', () => {
    const css = read('components/ai/AiChatWelcome.vue')
    expect(css).toContain('width: min(720px, 100%)')
    expect(css).toContain('margin: 0 auto')
  })

  it('班内协作页限宽 1120px、行允许换行、窄屏按钮竖排', () => {
    const css = read('apps/cadre/CadreCollab.vue')
    expect(css).toContain('max-width: 1120px')
    expect(css).toContain('flex-wrap: wrap')
    expect(css).toContain('@media (max-width: 1180px)')
    expect(css).toContain('@media (max-width: 720px)')
    expect(css).toContain('flex-direction: column')
  })
})
