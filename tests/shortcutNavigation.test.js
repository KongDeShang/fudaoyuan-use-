import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8')

const APP = read('src/renderer/src/App.vue')
const HELP = read('src/renderer/src/components/ShortcutHelp.vue')

describe('N3 · 快捷键体系升级', () => {
  it('Alt+数字走导航偏好前九项，不再维护硬编码 routes 数组', () => {
    // 2026-12-03：getMenus 接入身份守卫后多传 access: canAccessDomain；
    // 守"走同一份导航偏好清单"的契约，不锁参数个数。
    expect(APP).toMatch(/navigationShortcutItems\(getMenus\(\{\s*allow:\s*visibleByTier\b/)
    expect(APP).not.toContain("const routes = ['/home'")
    expect(APP).not.toContain("'/students', '/tasks', '/talks'")
  })

  it('页面级快捷键带输入态保护：/ 聚焦搜索，N 触发新增类按钮', () => {
    expect(APP).toContain('if (isTypingTarget(e.target)) return')
    expect(APP).toContain("e.key === '/'")
    expect(APP).toContain('focusPageSearch()')
    expect(APP).toContain("e.key === 'n' || e.key === 'N'")
    expect(APP).toContain('triggerPageNewAction()')
    expect(APP).toContain('/^(新增|新建|添加|登记|录入)/')
  })

  it('快捷键帮助面板动态读取同一份导航清单，并说明本页快捷键', () => {
    expect(HELP).toMatch(/navigationShortcutItems\(getMenus\(\{\s*allow:\s*visibleByTier\b/)
    expect(HELP).toContain("keys: '/'")
    expect(HELP).toContain("keys: 'N'")
    expect(HELP).toContain('页面导航（Alt + 数字，按侧栏顺序）')
    expect(HELP).not.toContain('首页工作台')
    expect(HELP).not.toContain('Alt 9')
  })
})
