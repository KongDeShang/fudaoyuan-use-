/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * P-1：把 updater 的 progress 快照格式化成进度条可直接用的形状。
 * 主进程给的是 { percent, transferred, total, bytesPerSecond }，但 percent 可能缺失、
 * total 可能为 0（不知道总量）——这两种情况都要给出可渲染的结果，而不是 NaN。
 *
 * @param {any} progress
 * @returns {null | { percent: number, indeterminate: boolean, detail: string, speed: string }}
 */
export function formatUpdateProgress(progress) {
  if (!progress || typeof progress !== 'object') return null
  const total = Number(progress.total) || 0
  const transferred = Number(progress.transferred) || 0
  let percent = Number(progress.percent)
  if (!Number.isFinite(percent)) percent = total > 0 ? (transferred / total) * 100 : 0
  percent = Math.max(0, Math.min(100, Math.round(percent)))
  const speed = Number(progress.bytesPerSecond) || 0
  const indeterminate = total <= 0
  const mb = (/** @type {number} */ n) => (n / (1024 * 1024)).toFixed(1)
  return {
    percent,
    indeterminate,
    detail: indeterminate ? `${mb(transferred)} MB 已下载` : `${mb(transferred)} / ${mb(total)} MB`,
    speed: speed > 0 ? `${mb(speed)} MB/s` : ''
  }
}
