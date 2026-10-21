import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const sidebar = readFileSync(new URL('../../src/renderer/src/components/layout/AppSidebar.vue', import.meta.url), 'utf8')

/**
 * Phase 3 · 3.2：侧栏可折叠分组标题与内容区域的 ARIA 关联。
 *
 * 分组标题之前只有 aria-expanded，没有 aria-controls，读屏不知道这个按钮
 * 控制的是哪一块内容。补上稳定的 id 与 aria-controls 配对。
 */

describe('侧栏导航分组的 ARIA 关联', () => {
  it('分组标题带 aria-controls，内容区域带对应 id', () => {
    expect(sidebar).toContain('aria-controls')
    expect(sidebar).toContain('groupId')
    expect(sidebar).toContain(':id="groupId')
  })

  it('展开状态仍与实际折叠状态一致', () => {
    expect(sidebar).toContain(':aria-expanded="!collapsedGroups.has(group.name)"')
  })
})

describe('侧栏分组折叠偏好', () => {
  it('折叠状态走 useViewState 持久化，而不是组件内临时 Set', () => {
    expect(sidebar).toContain("useViewState('appSidebar', { collapsedGroups: [] })")
    expect(sidebar).toContain('toggleCollapsedGroup')
    expect(sidebar).not.toContain('const collapsedGroups = ref(new Set())')
  })

  it('路由变化时自动展开当前组，但首次进入不强制覆盖用户偏好', () => {
    expect(sidebar).toContain('watch(() => route.path')
    expect(sidebar).toContain('ensureGroupExpanded')
    const routeWatchStart = sidebar.indexOf('watch(() => route.path')
    expect(routeWatchStart).toBeGreaterThan(-1)
    expect(sidebar.slice(routeWatchStart, routeWatchStart + 240)).not.toContain('immediate')
  })
})

