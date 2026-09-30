/**
 * 事件钩子系统（Pub/Sub）
 * 参考辅导员平台 hooks.js
 */

/**
 * 创建事件钩子实例
 */
export function createHooks() {
  const listeners = new Map()

  /**
   * 监听事件
   * @param {string} name - 事件名
   * @param {Function} fn - 回调函数
   */
  function on(name, fn) {
    if (!listeners.has(name)) listeners.set(name, new Set())
    listeners.get(name).add(fn)
  }

  /**
   * 取消监听
   * @param {string} name - 事件名
   * @param {Function} fn - 回调函数
   */
  function off(name, fn) {
    const set = listeners.get(name)
    if (set) set.delete(fn)
  }

  /**
   * 触发事件
   * @param {string} name - 事件名
   * @param {*} payload - 事件数据
   */
  function emit(name, payload) {
    const set = listeners.get(name)
    if (!set) return
    for (const fn of set) {
      try {
        fn(payload)
      } catch (error) {
        console.error(`[钩子] ${name} 回调异常：`, error)
      }
    }
  }

  /**
   * 清除所有监听
   */
  function clear() {
    listeners.clear()
  }

  return { on, off, emit, clear }
}

/**
 * 全局钩子实例
 */
export const hooks = createHooks()