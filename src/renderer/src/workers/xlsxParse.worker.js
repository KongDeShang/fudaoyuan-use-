/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * Excel 解析 Worker（G-9）。
 *
 * SheetJS 的 `XLSX.read` 是同步调用，在几十 MB 的表上会阻塞主线程几十上百毫秒；
 * 把解析搬到这里，导入时 UI 不卡。代价是 xlsx 会被打进 Worker chunk 一份、
 * 打进 vendor-xlsx 一份（主线程写表 + 失败 fallback 仍要它）——体积约 +0.5MB，
 * 对整体安装包可忽略，换来大表导入不再卡界面。
 */
import { xlsxBufferToTable } from '../utils/xlsxTable'

let xlsxModule = null

/** @type {any} */
self.onmessage = async (/** @type {any} */ event) => {
  const buffer = event && event.data && event.data.buffer
  try {
    if (!xlsxModule) xlsxModule = await import('xlsx')
    const result = xlsxBufferToTable(xlsxModule, buffer)
    ;(/** @type {any} */ (self)).postMessage({ ok: true, result })
  } catch (err) {
    ;(/** @type {any} */ (self)).postMessage({ ok: false, error: String((err && err.message) || err) })
  }
}
