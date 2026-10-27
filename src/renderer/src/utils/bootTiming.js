/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 启动耗时打点（J6）——"启动慢"要有数据结论，而不是一句感觉。
 *
 * 打三个点（都是 Date.now()，与 performance.timeOrigin 同为 epoch 毫秒）：
 *   · 导航层：DOM 就绪 / load 完成（从 performance navigation entry 读）；
 *   · vueMounted：App 外壳挂载完成；
 *   · dbReady：本地数据装载完成（这一项常常才是"看起来卡住"的真凶）。
 * 结果随诊断导出（诊断报告与诊断包共用同一份排版，见 main/diagnostics.js）。
 *
 * 只在第一次调用时记值：HMR / 二次挂载不覆盖真实首启时间。
 */

/** @type {Record<string, number>} */
const marks = {}

/** @param {string} name */
export function markBoot(name, t = Date.now()) {
  if (marks[name] == null) marks[name] = t
}

export function bootTiming() {
  /** @type {Record<string, any>} */
  const out = {}
  try {
    if (typeof performance === 'undefined') return out
    const origin = performance.timeOrigin || 0
    if (typeof performance.getEntriesByType === 'function') {
      /** @type {PerformanceNavigationTiming | undefined} */
      const nav = /** @type {any} */ (performance.getEntriesByType('navigation')[0])
      if (nav) {
        if (nav.domContentLoadedEventEnd) out.domMs = Math.round(nav.domContentLoadedEventEnd)
        if (nav.loadEventEnd) out.loadMs = Math.round(nav.loadEventEnd)
      }
    }
    if (marks.vueMounted && origin) out.vueMountedMs = Math.round(marks.vueMounted - origin)
    if (marks.dbReady && origin) out.dbReadyMs = Math.round(marks.dbReady - origin)
  } catch (_) {
    /* 打点失败不影响诊断导出 */
  }
  return out
}
