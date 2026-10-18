import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

describe('演示数据生成器按需加载', () => {
  it('首页只挂载轻量管理块，管理块静态拉入工作流但不直接拉入大生成器', () => {
    const home = read('src/renderer/src/views/Home.vue')
    const card = read('src/renderer/src/components/home/DemoWorkspaceCard.vue')

    expect(home).toContain("import DemoWorkspaceCard from '../components/home/DemoWorkspaceCard.vue'")
    expect(home).not.toContain("from '../utils/demo'")
    expect(card).toContain("from '../../utils/demoWorkspaceFlow'")
    expect(card).not.toMatch(/from\s*['"]\.\.\/\.\.\/utils\/demo['"]/)
  })

  it('工作流只有用户确认并完成备份检查后才动态加载 demo.js', () => {
    const flow = read('src/renderer/src/utils/demoWorkspaceFlow.js')

    expect(flow).not.toMatch(/from\s*['"]\.\/demo(?:\.js)?['"]/)
    expect(flow).toMatch(/const \{ generateDemoData \} = await import\(['"]\.\/demo\.js['"]\)/)
    expect(flow).toMatch(/const \{ clearDemoData \} = await import\(['"]\.\/demo\.js['"]\)/)
  })

  it('命令面板与首次引导只静态引用工作流，打开面板/引导时不拉入生成器', () => {
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    const onboarding = read('src/renderer/src/components/startup/Onboarding.vue')

    expect(palette).toContain("from '../utils/demoWorkspaceFlow'")
    expect(palette).not.toMatch(/from\s*['"]\.\.\/utils\/demo['"]/)
    expect(onboarding).toContain("from '../../utils/demoWorkspaceFlow'")
    expect(onboarding).not.toMatch(/from\s*['"]\.\.\/\.\.\/utils\/demo['"]/)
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
