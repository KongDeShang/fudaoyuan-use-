/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { formatBytes } from './formatBytes'

/**
 * 长路径的「中间截断」文案（「最后一厘米」批次 5.2）。
 *
 * 备份成功提示要带落盘路径，方便用户去文件夹里找；但 Windows 的
 * `C:\Users\某某\AppData\Roaming\...\备份-2026-11-20.json` 往往上百字符，
 * 整条塞进 toast 会换行、把后面的建议挤没。这里保留头部（盘符/用户目录）
 * 与尾部（文件名），中间用 `…`，让"存到哪儿了"和"叫什么"都还能看出来。
 */

/**
 * @param {string} path 原始路径
 * @param {number} [max] 最大字符数（含省略号）
 * @returns {string} 路径不长时原样返回
 */
export function shortenPathForToast(path, max = 56) {
  const raw = String(path == null ? '' : path)
  const limit = Number.isFinite(max) ? Math.max(16, Math.floor(/** @type {number} */ (max))) : 56
  if (raw.length <= limit) return raw
  const headLen = Math.floor((limit - 1) * 0.45)
  const tailLen = limit - 1 - headLen
  return raw.slice(0, headLen) + '…' + raw.slice(-tailLen)
}

/**
 * 备份成功提示的统一文案（路径截断 + 体积 + 一句"再存一份"的建议）。
 *
 * 体积口径复用 `utils/formatBytes.js`（与设置页「数据与存储」同一套数字），
 * 不在 toast 里另算一份。
 *
 * @param {string} path 落盘路径
 * @param {number} bytes 字节数（未知时传 NaN）
 * @returns {string}
 */
export function backupSavedText(path, bytes) {
  const shown = shortenPathForToast(path)
  const size = Number.isFinite(Number(bytes)) ? formatBytes(Number(bytes)) : '体积未知'
  return `备份已保存到：${shown}（${size}）。建议复制到 U 盘或网盘另存一份。`
}
