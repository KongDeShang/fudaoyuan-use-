/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 虚拟滚动核心计算（2.1）
 *
 * 与 VirtualList.vue 分离成纯函数，便于单测：
 *  - buildOffsets：由各行高度（或估算值）算出每行顶部的累计偏移
 *  - rangeAt：由滚动位置算出应渲染的行区间 [start, end)
 *
 * 固定行高是动态行高的特例：heights 缺失时一律用 estimatedItemHeight，
 * 前缀和同样正确，只是多算几次——不需要单独的快路径。
 */

/** 由高度表计算每个索引的顶部偏移（前缀和，O(n)） */
/** @param {any} heights
 * @param {any} itemCount
 * @param {any} estimatedItemHeight */
export function buildOffsets(heights, itemCount, estimatedItemHeight) {
  const offsets = new Float64Array(itemCount + 1)
  let acc = 0
  for (let i = 0; i < itemCount; i++) {
    offsets[i] = acc
    const h = heights.has(i) ? heights.get(i) : estimatedItemHeight
    acc += h > 0 ? h : estimatedItemHeight
  }
  offsets[itemCount] = acc
  return offsets
}

/**
 * 滚动位置 → 渲染区间。
 * @param {Float64Array} offsets buildOffsets 的结果（长度 itemCount+1）
 * @param {number} itemCount
 * @param {number} scrollTop 容器当前滚动位置
 * @param {number} viewportHeight 容器可视高度
 * @param {number} overscan 上下额外渲染行数
 * @returns {{start:number,end:number,totalHeight:number,paddingTop:number,paddingBottom:number}}
 */
export function rangeAt(offsets, itemCount, scrollTop, viewportHeight, overscan) {
  if (itemCount <= 0) {
    return { start: 0, end: 0, totalHeight: 0, paddingTop: 0, paddingBottom: 0 }
  }
  const totalHeight = offsets[itemCount]
  const safeTop = Math.max(0, Math.min(scrollTop, totalHeight))
  const bottom = safeTop + Math.max(viewportHeight, 0)

  // 二分：第一个 offsets[i] > safeTop 的行即首可见行
  let lo = 0, hi = itemCount
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (offsets[mid] <= safeTop) lo = mid + 1
    else hi = mid
  }
  let start = Math.max(0, lo - 1 - overscan)

  // 顺序找末可见行（offsets 单调，从 start 起线性走即可）
  let end = start
  while (end < itemCount && offsets[end] < bottom) end++
  end = Math.min(itemCount, end + overscan)

  const paddingTop = offsets[start]
  const paddingBottom = totalHeight - (end < itemCount ? offsets[end] : totalHeight)
  return { start, end, totalHeight, paddingTop, paddingBottom }
}
