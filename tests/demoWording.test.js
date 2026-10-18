import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

/**
 * Phase 4 · 4.4：演示数据命名统一。
 *
 * 用户可见入口此前混用「示例数据 / 演示数据」，而"清除示例数据"与"生成示例数据
 * 会清空当前数据"是两种破坏性不同的操作，混词会加重误解。统一为用户可见的
 * 「演示数据」，内部 source:'demo' 标记不变。
 */

describe('演示数据命名统一', () => {
  it('首页、命令面板、首次引导、快捷键帮助都用「演示数据」', () => {
    const home = read('src/renderer/src/components/home/DemoWorkspaceCard.vue')
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    const onboarding = read('src/renderer/src/components/startup/Onboarding.vue')
    const help = read('src/renderer/src/components/ShortcutHelp.vue')

    expect(home).toContain('生成演示数据')
    expect(home).toContain('清除演示数据')
    expect(palette).toContain('生成演示数据')
    expect(palette).toContain('清除演示数据')
    expect(onboarding).toContain('先生成演示数据看看')
    expect(help).toContain('生成演示数据')
  })

  it('清除演示数据的命令文案不再暗示会清空全部数据', () => {
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    expect(palette).toContain('只删除演示数据')
  })
})
