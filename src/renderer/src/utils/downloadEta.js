/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 下载进度 → 预计剩余时间（「最后一厘米」批次 5.1）。
 *
 * 模型档位动辄 2.3–17GB，下载十几分钟很常见。此前只显示「已下载 x / y」，
 * 用户不知道还要等多久，往往反复回来点开看。
 *
 * 口径（刻意保守）：只取**最近 10 秒**的样本算平均速度；样本不足 2 个、
 * 速度 ≤ 0、总量未知时返回 null —— 宁可先不显示，也不要给一个乱跳的数字。
 * 纯函数，便于单测钉住边界。
 */

/**
 * 把一次进度回调并入样本队列：只保留 `windowMs` 内的样本（默认 10 秒）。
 *
 * @param {Array<{t:number, received:number}>} samples 旧样本（时间升序）
 * @param {{t:number, received:number}} sample 新样本
 * @param {number} [windowMs]
 * @returns {Array<{t:number, received:number}>}
 */
export function pushEtaSample(samples, sample, windowMs = 10000) {
  const list = Array.isArray(samples) ? samples : []
  if (!sample || !Number.isFinite(sample.t) || !Number.isFinite(sample.received)) return list
  const next = [...list, sample]
  const cutoff = sample.t - windowMs
  return next.filter((s) => s.t >= cutoff)
}

/**
 * 估算剩余秒数；条件不足返回 null。
 *
 * @param {Array<{t:number, received:number}>} samples
 * @param {number} totalBytes 该档位总字节数（未知时为 0）
 * @param {number} [now] 当前时间（默认取最后样本时间，避免时钟漂移）
 * @returns {number|null} 剩余秒数（向上取整，最少 1 秒）；不可估算时为 null
 */
export function estimateEtaSeconds(samples, totalBytes, now) {
  const list = Array.isArray(samples) ? samples : []
  const total = Number(totalBytes)
  if (list.length < 2 || !Number.isFinite(total) || total <= 0) return null
  const first = list[0]
  const last = list[list.length - 1]
  const end = Number.isFinite(now) ? /** @type {number} */ (now) : last.t
  const dt = (end - first.t) / 1000
  const received = last.received - first.received
  if (dt <= 0 || received <= 0) return null
  const remaining = total - last.received
  if (remaining <= 0) return 0
  return Math.max(1, Math.ceil(remaining / (received / dt)))
}

/**
 * 剩余秒数 → 文案。null/NaN 返回空串（调用方据此不显示）。
 * @param {number|null} seconds
 * @returns {string}
 */
export function formatEtaText(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return ''
  if (seconds <= 0) return '即将完成'
  if (seconds < 60) return `约剩余 ${seconds} 秒`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest ? `约剩余 ${minutes} 分 ${rest} 秒` : `约剩余 ${minutes} 分钟`
}
