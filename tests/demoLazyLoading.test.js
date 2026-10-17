import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

describe('演示数据生成器按需加载', () => {
  it('首页只静态读取轻量状态，生成和清空均动态导入 demo.js', () => {
    const home = read('src/renderer/src/views/Home.vue')

    expect(home).toContain("import { hasDemoData } from '../utils/demoState'")
    expect(home).not.toMatch(/import\s*\{[^}]*generateDemoData[^}]*\}\s*from\s*['"]\.\.\/utils\/demo['"]/)
    expect(home).toMatch(/const \{ generateDemoData \} = await import\(['"]\.\.\/utils\/demo['"]\)/)
    expect(home).toMatch(/const \{ clearDemoData \} = await import\(['"]\.\.\/utils\/demo['"]\)/)
  })

  it('命令面板打开时不拉入生成器，只有执行命令才动态加载', () => {
    const palette = read('src/renderer/src/components/CommandPalette.vue')

    expect(palette).not.toMatch(/from\s*['"]\.\.\/utils\/demo['"]/)
    expect(palette).toMatch(/const \{ generateDemoData \} = await import\(['"]\.\.\/utils\/demo['"]\)/)
    expect(palette).toMatch(/const \{ clearDemoData \} = await import\(['"]\.\.\/utils\/demo['"]\)/)
  })

  it('首次引导点击“生成示例数据”时才动态加载生成器', () => {
    const onboarding = read('src/renderer/src/components/startup/Onboarding.vue')

    expect(onboarding).not.toMatch(/from\s*['"]\.\.\/\.\.\/utils\/demo['"]/)
    expect(onboarding).toMatch(/const \{ generateDemoData \} = await import\(['"]\.\.\/\.\.\/utils\/demo['"]\)/)
  })

  it('demoState 不依赖学校常量或生成器，demo.js 继续兼容旧导出', () => {
    const state = read('src/renderer/src/utils/demoState.js')
    const demo = read('src/renderer/src/utils/demo.js')

    expect(state).not.toContain("from './constants/school'")
    expect(state).not.toContain("from './constants/status'")
    expect(state).not.toContain("from './dates'")
    expect(demo).toContain("from './demoState'")
    expect(demo).toContain('hasDemoData')
    expect(demo).toContain('DEMO_COLLECTION_PARTITION')
  })
})
