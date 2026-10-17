import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const palette = readFileSync(new URL('../src/renderer/src/components/CommandPalette.vue', import.meta.url), 'utf8')

/**
 * Phase 6 · 6.1：768px 最小窗口下命令面板的留白。
 *
 * 固定 580px 在 768px 窗口里几乎顶到两边；改成 min() 后大屏仍 580，小屏自动留出
 * 左右空隙，不贴边。
 */

describe('窄屏弹层尺寸', () => {
  it('命令面板宽度在大屏保持 580、小屏留白', () => {
    expect(palette).toContain('min(580px, calc(100vw - 32px))')
  })
})
