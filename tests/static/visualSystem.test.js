import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const tokens = readFileSync(join(root, 'src/renderer/src/styles/tokens.css'), 'utf8')
const layout = readFileSync(join(root, 'src/renderer/src/styles/layout.css'), 'utf8')
const sidebar = readFileSync(join(root, 'src/renderer/src/components/layout/AppSidebar.vue'), 'utf8')
const responsiveNav = readFileSync(join(root, 'src/renderer/src/components/layout/useResponsiveNav.js'), 'utf8')

describe('视觉系统 V1：画布、品牌与外壳', () => {
  it('浅色画布和主色使用冷蓝灰 / 深海蓝，而不是纯白 + 亮蓝', () => {
    expect(tokens).toContain('--bg: #F3F6FA;')
    expect(tokens).toContain('--bg-sunken: #EAF0F6;')
    expect(tokens).toContain('--accent: #1F4F7A;')
    expect(tokens).toContain('--text-1: #142033;')
  })

  it('深色画布有独立层级，不继续使用近黑紫底', () => {
    expect(tokens).toContain('--bg: #111722;')
    expect(tokens).toContain('--card: #18212C;')
    expect(tokens).toContain('--surface-overlay: #1D2733;')
  })

  it('侧栏悬停不再横向移动，选中条不再发光', () => {
    expect(layout).not.toMatch(/\.nav-item:hover\s*\{[^}]*translateX/)
    expect(layout).not.toMatch(/\.nav-item\.active\s*\{[^}]*translateX/)
    expect(layout).not.toMatch(/\.nav-active-bar\s*\{[^}]*box-shadow/)
  })

  it('侧栏分组有稳定的柔和色带，并且容器宽度保持紧凑', () => {
    expect(sidebar).toContain('groupTone(group.name)')
    expect(layout).toContain('.nav-group-title.is-tone-blue')
    expect(layout).toContain('.nav-group-title.is-tone-teal')
    expect(layout).toContain('padding: 24px 28px 48px;')
  })
})

describe('侧边栏尺寸：随窗口变化而不是固定宽度', () => {
  it('展开宽度使用 208–236px 的响应式区间，折叠宽度为 64px', () => {
    expect(tokens).toContain('--sidebar-expanded-width: clamp(208px, 12.6vw, 236px)')
    expect(tokens).toContain('--sidebar-collapsed-width: 64px')
    expect(responsiveNav).toContain("'var(--sidebar-expanded-width)'")
    expect(responsiveNav).toContain("'var(--sidebar-collapsed-width)'")
  })
})
