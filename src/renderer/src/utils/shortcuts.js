/**
 * 键盘快捷键管理
 * 参考辅导员平台 shortcuts.js
 */

const handlers = new Map()
let enabled = true

/**
 * 注册快捷键
 * @param {string} key - 如 'ctrl+s', 'ctrl+z', 'escape'
 * @param {Function} handler - 处理函数
 * @param {string} description - 描述
 */
export function registerShortcut(key, handler, description = '') {
  handlers.set(key.toLowerCase(), { handler, description })
}

/**
 * 注销快捷键
 */
export function unregisterShortcut(key) {
  handlers.delete(key.toLowerCase())
}

/**
 * 启用/禁用快捷键
 */
export function setShortcutsEnabled(state) {
  enabled = state
}

/**
 * 初始化快捷键监听
 */
export function initShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (!enabled) return

    // 忽略输入框内的快捷键
    const tag = e.target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) {
      // 只处理 Escape
      if (e.key !== 'Escape') return
    }

    const parts = []
    if (e.ctrlKey || e.metaKey) parts.push('ctrl')
    if (e.shiftKey) parts.push('shift')
    if (e.altKey) parts.push('alt')
    parts.push(e.key.toLowerCase())

    const combo = parts.join('+')
    const entry = handlers.get(combo)

    if (entry) {
      e.preventDefault()
      entry.handler(e)
    }
  })
}

/**
 * 获取所有已注册快捷键
 */
export function getShortcuts() {
  return [...handlers.entries()].map(([key, { description }]) => ({ key, description }))
}