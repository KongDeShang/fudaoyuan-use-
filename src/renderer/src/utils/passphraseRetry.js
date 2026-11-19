/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 恢复口令的重试文案（「最后一厘米」批次 5.3）。
 *
 * 恢复加密备份时口令输错，原实现只弹一句「解密失败」就放弃整次恢复 ——
 * 用户很容易以为自己把备份弄坏了。加密备份**没有找回通道**（这是产品约定），
 * 所以要把三件事说清楚：
 *   ① 是口令错了（不是文件坏了）；
 *   ② 可以再试；
 *   ③ 连续错到第 5 次就建议换一条路（更早的明文备份 / 新建备份）。
 *
 * 纯函数：只有文案，不做弹窗、不碰 IO，便于单测钉住"第几次说什么"。
 */

/** 单次恢复最多试几次口令（含第一次） */
export const PASSPHRASE_MAX_ATTEMPTS = 5

/**
 * 第 N 次提示时给用户看的话。
 *
 * @param {string} base 第一次的提示语（原样保留，不重复造第二套措辞）
 * @param {number} wrongCount 此前已连续输错的次数（第一次输入时为 0）
 * @param {number} [maxAttempts]
 * @returns {string}
 */
export function passphraseRetryText(base, wrongCount, maxAttempts = PASSPHRASE_MAX_ATTEMPTS) {
  const text = String(base == null ? '' : base)
  const wrong = Number.isFinite(wrongCount) ? Math.max(0, Math.floor(/** @type {number} */ (wrongCount))) : 0
  const max = Number.isFinite(maxAttempts) ? Math.max(1, Math.floor(/** @type {number} */ (maxAttempts))) : PASSPHRASE_MAX_ATTEMPTS
  if (wrong <= 0) return text
  if (wrong >= max - 1) {
    return `${text}\n\n已连续错误 ${wrong} 次。建议先取消：改用更早的明文备份恢复，或换一台记得口令的电脑再新建一份备份。`
  }
  return `${text}\n\n口令连续错误 ${wrong} 次：加密备份没有找回通道，请确认口令后再试。`
}
