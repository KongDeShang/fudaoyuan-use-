// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useResponsiveNav, __resetResponsiveNav } from '../src/renderer/src/components/layout/useResponsiveNav'

/**
 * 窄屏导航状态（Phase 1 · 1.1）。
 *
 * 桌面端手动折叠（响应式展开宽度 ↔ 64px）与窄屏抽屉开关是两件不同的事：
 * 桌面端用户把侧栏折成 64px，不代表他想要窄屏抽屉关闭；反过来，
 * 窄屏抽屉开着时也不该污染桌面端的折叠偏好。这里钉住这份分离。
 */

function installMatchMedia(initialMatches = false) {
  let matches = initialMatches
  const listeners = new Set()
  const mql = {
    get matches() { return matches },
    media: '(max-width: 768px)',
    addEventListener(type, cb) { listeners.add(cb) },
    removeEventListener(type, cb) { listeners.delete(cb) },
    setMatches(v) { matches = v },
    fire() { listeners.forEach(cb => cb({ matches })) }
  }
  window.matchMedia = () => mql
  return mql
}

beforeEach(() => {
  __resetResponsiveNav()
  delete window.matchMedia
})

afterEach(() => {
  __resetResponsiveNav()
  delete window.matchMedia
})

describe('响应式导航状态', () => {
  it('没有 matchMedia 时按桌面端处理：默认使用响应式展开宽度', () => {
    const nav = useResponsiveNav()
    expect(nav.isMobile.value).toBe(false)
    expect(nav.collapsed.value).toBe(false)
    expect(nav.width.value).toBe('var(--sidebar-expanded-width)')
  })

  it('桌面端折叠/展开切换，不碰移动抽屉状态', () => {
    const nav = useResponsiveNav()
    nav.toggleCollapse()
    expect(nav.collapsed.value).toBe(true)
    expect(nav.width.value).toBe('var(--sidebar-collapsed-width)')
    nav.toggleCollapse()
    expect(nav.collapsed.value).toBe(false)
    expect(nav.mobileNavOpen.value).toBe(false)
  })

  it('窄屏默认关闭抽屉：collapsed 为 true，内容不遮挡主区', () => {
    installMatchMedia(true)
    const nav = useResponsiveNav()
    expect(nav.isMobile.value).toBe(true)
    expect(nav.collapsed.value).toBe(true)
    expect(nav.mobileNavOpen.value).toBe(false)
  })

  it('窄屏打开/关闭抽屉', () => {
    installMatchMedia(true)
    const nav = useResponsiveNav()
    nav.openMobileNav()
    expect(nav.collapsed.value).toBe(false)
    expect(nav.mobileNavOpen.value).toBe(true)
    nav.closeMobileNav()
    expect(nav.collapsed.value).toBe(true)
  })

  it('窄屏下 toggleCollapse 只切换抽屉，不写桌面折叠偏好', () => {
    installMatchMedia(true)
    const nav = useResponsiveNav()
    nav.openMobileNav()
    nav.toggleCollapse()
    expect(nav.mobileNavOpen.value).toBe(false)
    expect(nav.desktopCollapsed.value).toBe(false)
  })

  it('从窄屏切回宽屏：移动抽屉复位，桌面折叠偏好保留', () => {
    const mql = installMatchMedia(true)
    const nav = useResponsiveNav()
    nav.openMobileNav()
    expect(nav.desktopCollapsed.value).toBe(false)
    mql.setMatches(false)
    mql.fire()
    expect(nav.isMobile.value).toBe(false)
    expect(nav.mobileNavOpen.value).toBe(false)
    expect(nav.desktopCollapsed.value).toBe(false)
    expect(nav.collapsed.value).toBe(false)
    expect(nav.width.value).toBe('var(--sidebar-expanded-width)')
  })
})
