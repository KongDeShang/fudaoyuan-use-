/**
 * 虚拟列表工具
 * 参考辅导员平台 virtual-list.js
 */

/**
 * 计算可见范围
 * @param {number} scrollTop - 当前滚动位置
 * @param {number} height - 容器高度
 * @param {number} rowHeight - 每行高度
 * @param {number} totalCount - 总数据量
 * @param {number} [overscan=5] - 额外渲染行数
 * @returns {{ start: number, end: number }}
 */
export function visibleRange(scrollTop, height, rowHeight, totalCount, overscan = 5) {
  if (!rowHeight || totalCount <= 0) return { start: 0, end: 0 }
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
  const visible = Math.ceil(height / rowHeight)
  const end = Math.min(totalCount, start + visible + overscan * 2)
  return { start, end }
}

/**
 * 创建虚拟列表控制器
 * @param {Object} options
 * @param {number} options.rowHeight - 每行高度
 * @param {number} options.overscan - 额外渲染行数
 */
export function createVirtualList(options = {}) {
  const { rowHeight = 48, overscan = 5 } = options
  let container = null
  let totalCount = 0
  let rafId = null

  function setContainer(el) {
    container = el
  }

  function setCount(count) {
    totalCount = count
  }

  function getRange() {
    if (!container) return { start: 0, end: 0 }
    return visibleRange(
      container.scrollTop,
      container.clientHeight,
      rowHeight,
      totalCount,
      overscan
    )
  }

  function getTotalHeight() {
    return totalCount * rowHeight
  }

  function getOffsetY(start) {
    return start * rowHeight
  }

  /**
   * 绑定滚动事件（带 requestAnimationFrame 节流）
   */
  function onScroll(callback) {
    if (!container) return () => {}
    const handler = () => {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        callback(getRange())
      })
    }
    container.addEventListener('scroll', handler, { passive: true })
    return () => {
      container.removeEventListener('scroll', handler)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }

  return {
    setContainer, setCount, getRange,
    getTotalHeight, getOffsetY, onScroll,
    get rowHeight() { return rowHeight }
  }
}