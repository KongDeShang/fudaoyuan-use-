/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

export const NAV_PINNED_KEY = 'navPinnedRoutes'
export const NAV_RECENT_KEY = 'navRecentRoutes'
export const NAV_RECENT_LIMIT = 12

function cleanPath(path) {
  const p = String(path || '').trim()
  if (!p || p[0] !== '/') return ''
  return p.split('?')[0].split('#')[0]
}

function uniquePaths(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const out = []
  for (const raw of value) {
    const p = cleanPath(raw)
    if (!p || seen.has(p)) continue
    seen.add(p)
    out.push(p)
  }
  return out
}

function sameList(a, b) {
  if (a.length !== b.length) return false
  return a.every((x, i) => x === b[i])
}

export function navigationPinnedRoutes(settings) {
  return uniquePaths(settings?.[NAV_PINNED_KEY])
}

export function navigationRecentRoutes(settings) {
  return uniquePaths(settings?.[NAV_RECENT_KEY])
}

export function navigationPrefsOf(settings) {
  const pinned = navigationPinnedRoutes(settings)
  const recent = navigationRecentRoutes(settings)
  return {
    pinned,
    recent,
    pinnedSet: new Set(pinned),
    recentSet: new Set(recent),
    pinnedRank: new Map(pinned.map((p, i) => [p, i])),
    recentRank: new Map(recent.map((p, i) => [p, i]))
  }
}

function decorateItem(item, prefs) {
  const path = cleanPath(item?.path)
  return {
    ...item,
    pin: prefs.pinnedSet.has(path),
    recent: prefs.recentSet.has(path),
    recentRank: prefs.recentRank.has(path) ? prefs.recentRank.get(path) : -1
  }
}

function flattenMenuGroups(groups) {
  const out = []
  for (const group of groups || []) {
    for (const item of group.items || []) {
      out.push(item)
    }
  }
  return out
}

function rankBy(list, fallbackMap) {
  return (item) => {
    const path = cleanPath(item?.path)
    if (list.has(path)) return list.get(path)
    return fallbackMap.get(path) ?? 9999
  }
}

export function menuPathSet(groups) {
  return new Set(flattenMenuGroups(groups).map(item => cleanPath(item?.path)).filter(Boolean))
}

export function groupMenusForSidebar(groups, settings) {
  const prefs = navigationPrefsOf(settings)
  const originalItems = flattenMenuGroups(groups)
  const originalRank = new Map(originalItems.map((item, i) => [cleanPath(item?.path), i]))
  const decoratedGroups = (groups || []).map(group => ({
    ...group,
    // sidebarHidden：只从侧栏拿掉，命令面板/Alt+数字/标题仍由 getMenus 提供。
    items: (group.items || [])
      .filter(item => !item?.sidebarHidden)
      .map(item => decorateItem(item, prefs))
  }))
  const decoratedItems = flattenMenuGroups(decoratedGroups)
  const picked = new Set()

  // 侧栏的位置稳定性优先：只认真正的手动置顶。navRecentRoutes 仍供 Ctrl+K
  // 与 Alt+数字使用，但绝不能因为一次普通点击把入口抽到侧栏顶部。
  const pinned = decoratedItems
    .filter(item => prefs.pinnedSet.has(cleanPath(item?.path)))
    .sort((a, b) => rankBy(prefs.pinnedRank, originalRank)(a) - rankBy(prefs.pinnedRank, originalRank)(b))
  for (const item of pinned) picked.add(cleanPath(item?.path))

  const rest = decoratedGroups
    .map(group => ({
      ...group,
      items: group.items.filter(item => !picked.has(cleanPath(item?.path)))
    }))
    .filter(group => group.items.length > 0)

  return [
    pinned.length ? { name: '置顶', items: pinned } : null,
    ...rest
  ].filter(Boolean)
}

export function groupMenusByNavigationPreference(groups, settings) {
  const prefs = navigationPrefsOf(settings)
  const originalItems = flattenMenuGroups(groups)
  const originalRank = new Map(originalItems.map((item, i) => [cleanPath(item?.path), i]))
  const decoratedGroups = (groups || []).map(group => ({
    ...group,
    items: (group.items || []).map(item => decorateItem(item, prefs))
  }))
  const decoratedItems = flattenMenuGroups(decoratedGroups)
  const picked = new Set()

  const pinned = decoratedItems
    .filter(item => prefs.pinnedSet.has(cleanPath(item?.path)))
    .sort((a, b) => rankBy(prefs.pinnedRank, originalRank)(a) - rankBy(prefs.pinnedRank, originalRank)(b))
  for (const item of pinned) picked.add(cleanPath(item?.path))

  const recent = decoratedItems
    .filter(item => !picked.has(cleanPath(item?.path)) && prefs.recentSet.has(cleanPath(item?.path)))
    .sort((a, b) => rankBy(prefs.recentRank, originalRank)(a) - rankBy(prefs.recentRank, originalRank)(b))
  for (const item of recent) picked.add(cleanPath(item?.path))

  const rest = decoratedGroups
    .map(group => ({
      ...group,
      items: group.items.filter(item => !picked.has(cleanPath(item?.path)))
    }))
    .filter(group => group.items.length > 0)

  return [
    pinned.length ? { name: '置顶', items: pinned } : null,
    recent.length ? { name: '最近访问', items: recent } : null,
    ...rest
  ].filter(Boolean)
}

export function flattenMenusByNavigationPreference(groups, settings) {
  return flattenMenuGroups(groupMenusByNavigationPreference(groups, settings))
}

export function navigationShortcutItems(groups, settings, limit = 9) {
  const max = Math.max(1, Number(limit) || 9)
  return flattenMenusByNavigationPreference(groups, settings).slice(0, max)
}

function writeSettings(store, patch) {
  store.settings = { ...(store.settings || {}), ...patch }
  store.markDirty('settings')
}

export function setNavigationPinned(store, path, pinned) {
  const p = cleanPath(path)
  if (!p) return false
  const current = navigationPinnedRoutes(store.settings)
  const next = pinned
    ? [p, ...current.filter(x => x !== p)]
    : current.filter(x => x !== p)
  if (sameList(current, next)) return false
  writeSettings(store, { [NAV_PINNED_KEY]: next })
  return true
}

export function recordNavigationVisit(store, path, allowedPaths, limit = NAV_RECENT_LIMIT) {
  const p = cleanPath(path)
  if (!p) return false
  if (allowedPaths && !allowedPaths.has(p)) return false
  const current = navigationRecentRoutes(store.settings)
  const max = Math.max(1, Number(limit) || NAV_RECENT_LIMIT)
  const next = [p, ...current.filter(x => x !== p)].slice(0, max)
  if (sameList(current, next)) return false
  writeSettings(store, { [NAV_RECENT_KEY]: next })
  return true
}
