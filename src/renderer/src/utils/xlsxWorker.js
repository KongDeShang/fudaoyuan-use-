/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * Excel 解析 Worker 的入口（G-9）。
 *
 * 读表（readTable）走这里，解析放到 Web Worker 不卡主线程；任何一步失败
 * （没有 Worker、CSP 拦掉、消息异常）都返回 null，调用方退回主线程
 * parseExcelTable —— 离线 / 预览 / 单测都能照常工作。
 */

/** @type {Worker | null} */
let worker = null

/** 复用同一个 Worker：起来要几十毫秒，每份文件都新建纯属浪费。 */
/** @returns {Worker} */
function ensureWorker() {
  if (worker) return worker
  worker = new Worker(new URL('../workers/xlsxParse.worker.js', import.meta.url), { type: 'module' })
  return worker
}

/**
 * 在 Worker 里解析 Excel；解析失败或不可用时返回 null（调用方回退主线程）。
 *
 * @param {ArrayBuffer} buffer
 * @returns {Promise<{headers: string[], rows: any[][], lines: number[]} | null>}
 */
export function parseExcelTableInWorker(buffer) {
  return new Promise((resolve) => {
    if (typeof Worker === 'undefined') { resolve(null); return }
    let w
    try {
      w = ensureWorker()
    } catch (_) {
      resolve(null)
      return
    }

    const settle = (/** @type {any} */ result) => {
      w.removeEventListener('message', onMessage)
      w.removeEventListener('error', onError)
      resolve(result)
    }
    const onMessage = (/** @type {any} */ event) => {
      const data = event && event.data
      if (data && data.ok) settle(data.result)
      else settle(null)
    }
    const onError = () => settle(null)
    w.addEventListener('message', onMessage)
    w.addEventListener('error', onError)
    w.postMessage({ buffer })
  })
}
