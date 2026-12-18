import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  flattenMenusByNavigationPreference,
  groupMenusByNavigationPreference,
  groupMenusForSidebar,
  menuPathSet,
  navigationShortcutItems,
  recordNavigationVisit,
  setNavigationPinned
} from '../src/renderer/src/utils/navigationPrefs.js'

const baseGroups = [
  {
    name: '工作台',
    items: [
      { path: '/home', label: '今日概览', icon: 'House' },
      { path: '/tasks', label: '工作任务', icon: 'Calendar' }
    ]
  },
  {
    name: '学业',
    items: [
      { path: '/students', label: '学生档案', icon: 'User' },
      { path: '/scores', label: '成绩管理', icon: 'DataLine' }
    ]
  }
]

const read = (path) => readFileSync(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8')
const pathsOf = (groups) => groups.flatMap(g => g.items.map(i => i.path))

describe('侧边栏导航偏好：只认真实置顶，不自动抽取最近访问', () => {
  it('侧边栏只生成置顶组与原始固定分组，点击访问造成的最近访问不移动位置', () => {
    const groups = groupMenusForSidebar(baseGroups, {
      navPinnedRoutes: ['/scores'],
      navRecentRoutes: ['/tasks', '/scores', '/missing']
    })

    expect(groups.map(g => g.name)).toEqual(['置顶', '工作台', '学业'])
    expect(groups[0].items.map(i => i.path)).toEqual(['/scores'])
    expect(groups[0].items[0].pin).toBe(true)
    expect(pathsOf(groups)).toEqual(['/scores', '/home', '/tasks', '/students'])
  })

  it('sidebarHidden 只从侧栏移除，命令面板与快捷键仍保留', () => {
    const groups = [
      ...baseGroups,
      {
        name: '系统',
        items: [
          { path: '/settings', label: '设置', icon: 'Setting', sidebarHidden: true },
          { path: '/logs', label: '操作日志', icon: 'List' }
        ]
      }
    ]

    const sidebar = groupMenusForSidebar(groups, {})
    expect(pathsOf(sidebar)).not.toContain('/settings')
    expect(pathsOf(sidebar)).toContain('/logs')
    // 命令面板/Alt+数字读的是不筛 sidebarHidden 的那一份
    expect(flattenMenusByNavigationPreference(groups, {}).map(i => i.path)).toContain('/settings')
    expect(navigationShortcutItems(groups, {}, 6).map(i => i.path)).toContain('/settings')
  })

  it('取消置顶后入口回到 registry 原分组，顺序不被最近访问改写', () => {
    const groups = groupMenusForSidebar(baseGroups, {
      navPinnedRoutes: [],
      navRecentRoutes: ['/scores', '/tasks']
    })

    expect(groups.map(g => g.name)).toEqual(['工作台', '学业'])
    expect(pathsOf(groups)).toEqual(['/home', '/tasks', '/students', '/scores'])
  })

  it('命令面板和 Alt+数字仍保留置顶 + 最近访问偏好', () => {
    const settings = {
      navPinnedRoutes: ['/students'],
      navRecentRoutes: ['/scores', '/tasks']
    }

    expect(flattenMenusByNavigationPreference(baseGroups, settings).map(i => i.path))
      .toEqual(['/students', '/scores', '/tasks', '/home'])
    expect(navigationShortcutItems(baseGroups, settings, 4).map(i => i.path))
      .toEqual(['/students', '/scores', '/tasks', '/home'])
  })
})

describe('导航偏好：置顶与最近访问', () => {
  it('侧栏排序是 置顶 > 最近访问 > 原始分组顺序，且不重复展示', () => {
    const groups = groupMenusByNavigationPreference(baseGroups, {
      navPinnedRoutes: ['/scores'],
      navRecentRoutes: ['/tasks', '/scores', '/missing']
    })

    expect(groups.map(g => g.name)).toEqual(['置顶', '最近访问', '工作台', '学业'])
    expect(groups[0].items.map(i => i.path)).toEqual(['/scores'])
    expect(groups[0].items[0].pin).toBe(true)
    expect(groups[1].items.map(i => i.path)).toEqual(['/tasks'])
    expect(groups[1].items[0].recent).toBe(true)
    expect(pathsOf(groups)).toEqual(['/scores', '/tasks', '/home', '/students'])
  })

  it('命令面板用同一套扁平顺序', () => {
    const items = flattenMenusByNavigationPreference(baseGroups, {
      navPinnedRoutes: ['/students'],
      navRecentRoutes: ['/scores', '/tasks']
    })

    expect(items.map(i => i.path)).toEqual(['/students', '/scores', '/tasks', '/home'])
  })

  it('Alt+数字快捷项取导航偏好的前九项', () => {
    const items = navigationShortcutItems(baseGroups, {
      navPinnedRoutes: ['/students'],
      navRecentRoutes: ['/scores', '/tasks']
    }, 3)

    expect(items.map(i => i.path)).toEqual(['/students', '/scores', '/tasks'])
  })

  it('置顶偏好写进 settings，并通过 markDirty 持久化', () => {
    const store = { settings: { navPinnedRoutes: ['/home'] }, markDirty: vi.fn() }

    expect(setNavigationPinned(store, '/students', true)).toBe(true)
    expect(store.settings.navPinnedRoutes).toEqual(['/students', '/home'])
    expect(store.markDirty).toHaveBeenCalledWith('settings')

    store.markDirty.mockClear()
    expect(setNavigationPinned(store, '/students', true)).toBe(false)
    expect(store.markDirty).not.toHaveBeenCalled()

    expect(setNavigationPinned(store, '/students', false)).toBe(true)
    expect(store.settings.navPinnedRoutes).toEqual(['/home'])
  })

  it('最近访问会去重、限长、忽略不可见路径，并标脏 settings', () => {
    const store = { settings: { navRecentRoutes: ['/tasks', '/home'] }, markDirty: vi.fn() }
    const allowed = menuPathSet(baseGroups)

    expect(recordNavigationVisit(store, '/scores?from=cmd', allowed)).toBe(true)
    expect(store.settings.navRecentRoutes).toEqual(['/scores', '/tasks', '/home'])
    expect(store.markDirty).toHaveBeenCalledWith('settings')

    store.markDirty.mockClear()
    expect(recordNavigationVisit(store, '/scores', allowed)).toBe(false)
    expect(store.markDirty).not.toHaveBeenCalled()

    expect(recordNavigationVisit(store, '/hidden', allowed)).toBe(false)
    expect(store.settings.navRecentRoutes).toEqual(['/scores', '/tasks', '/home'])

    expect(recordNavigationVisit(store, '/students', allowed, 2)).toBe(true)
    expect(store.settings.navRecentRoutes).toEqual(['/students', '/scores'])
  })

  it('三个消费方都接到同一份导航偏好', () => {
    const sidebar = read('src/renderer/src/components/layout/AppSidebar.vue')
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    const app = read('src/renderer/src/App.vue')

    expect(sidebar).toContain('groupMenusForSidebar')
    expect(sidebar).not.toContain('groupMenusByNavigationPreference')
    expect(sidebar).toContain('setNavigationPinned')
    expect(sidebar).toContain('nav-pin-btn')
    expect(palette).toContain('flattenMenusByNavigationPreference')
    expect(app).toContain('recordNavigationVisit')
    // 2026-12-03：getMenus 接入身份守卫后多传 access: canAccessDomain；守"调了
    // 同一份 getMenus({ allow: visibleByTier, ... })"这个契约，不锁参数个数。
    expect(app).toMatch(/menuPathSet\(getMenus\(\{\s*allow:\s*visibleByTier\b/)
  })
})
