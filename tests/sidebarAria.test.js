import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const sidebar = readFileSync(new URL('../src/renderer/src/components/layout/AppSidebar.vue', import.meta.url), 'utf8')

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
