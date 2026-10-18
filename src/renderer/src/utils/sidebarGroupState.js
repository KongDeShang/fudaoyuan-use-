/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 侧栏分组折叠状态的纯函数。
 *
 * useViewState 负责把字符串数组落到 settings.viewState；这里只负责数组本身的
 * 增删与清洗。刻意不存 Set：Set 不能直接 JSON 序列化，也容易把临时 UI 状态
 * 和需要跨重启恢复的用户偏好混在一起。
 */

/** @param {unknown} value @returns {string[]} */
function normalizeNames(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const out = []
  for (const raw of value) {
    const name = typeof raw === 'string' ? raw.trim() : ''
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

/**
 * 切换一个分组的折叠状态，返回新数组。
 * @param {unknown} current 当前持久化的分组名数组
 * @param {unknown} name 要切换的分组名
 * @returns {string[]}
 */
export function toggleCollapsedGroup(current, name) {
  const list = normalizeNames(current)
  const nextName = typeof name === 'string' ? name.trim() : ''
  if (!nextName) return list
  return list.includes(nextName) ? list.filter(x => x !== nextName) : [...list, nextName]
}

/**
 * 路由进入某个分组时，确保该分组展开；其他折叠偏好保持不变。
 * @param {unknown} current 当前持久化的分组名数组
 * @param {unknown} name 需要展开的分组名
 * @returns {string[]}
 */
export function ensureGroupExpanded(current, name) {
  const nextName = typeof name === 'string' ? name.trim() : ''
  if (!nextName) return normalizeNames(current)
  return normalizeNames(current).filter(x => x !== nextName)
}

/**
 * 删除已经不存在的分组名（功能档位变化、域隐藏或分组改名后的旧持久化值）。
 * @param {unknown} current 当前持久化的分组名数组
 * @param {unknown} allowed 当前实际可见的分组名集合
 * @returns {string[]}
 */
export function pruneCollapsedGroups(current, allowed) {
  const allowedNames = new Set(
    (Array.isArray(allowed) ? allowed : []).map(x => (typeof x === 'string' ? x.trim() : '')).filter(Boolean)
  )
  return normalizeNames(current).filter(name => allowedNames.has(name))
}
