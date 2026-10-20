/**
 * 页面级滚动位置记忆。
 *
 * 应用的滚动容器是 `.app-main`，不是 window，所以 vue-router 的 scrollBehavior
 * 帮不上忙。离开页面时记住 scrollTop，回来时恢复；内存态即可 —— 重启后回到顶部
 * 是合理的新会话语义。
 */

/** @type {Map<string, number>} */
const positions = new Map()

/**
 * @param {string} key 页面路径（不含 query）
 * @param {number} value 滚动位置
 */
export function rememberScrollPosition(key, value) {
  const path = String(key || '')
  const top = Number(value)
  if (!path || !Number.isFinite(top)) return
  positions.set(path, Math.max(0, top))
}

/**
 * @param {string} key 页面路径（不含 query）
 * @returns {number}
 */
export function scrollPositionFor(key) {
  return positions.get(String(key || '')) || 0
}

export function clearScrollPositions() {
  positions.clear()
}
