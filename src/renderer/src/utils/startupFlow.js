/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 启动链路的小决策（J1/J2）——纯函数 + localStorage 读写。
 *
 * 这些判断原来散在 StartupGate 的 setup 里，没有任何测试钉得住它们；而它们
 * 恰好是用户抱怨的三件事的交汇处：开机动画每次都出、锁屏时机不对、启动闪主页面。
 * 抽成纯函数后（tests/startupFlow.test.js）改行为先改测试。
 *
 * 两个键：
 *   · STARTUP_ANIM_KEY：用户在设置里的"要不要那一次开机动画"（历史键，沿用）；
 *   · BOOT_PLAYED_KEY：动画**是否已经播过**（J1）——播过一次就永久跳过，
 *     之后冷启动直接用静态遮罩盖住判定期的几十毫秒，不闪主页面、也不重播。
 */

export const STARTUP_ANIM_KEY = 'edu-workbench:startupAnim'
export const BOOT_PLAYED_KEY = 'edu-workbench:bootAnimPlayed'

/** 设置里是否允许播放开机动画（缺省允许；'off' 表示用户明确关掉） */
export function readStartupAnimPref(storage = globalThis.localStorage) {
  try { return storage.getItem(STARTUP_ANIM_KEY) !== 'off' } catch (_) { return true }
}

/** 动画是否已经播过（J1 的"只播一次"标志） */
export function readBootPlayed(storage = globalThis.localStorage) {
  try { return storage.getItem(BOOT_PLAYED_KEY) === '1' } catch (_) { return false }
}

export function markBootPlayed(storage = globalThis.localStorage) {
  try { storage.setItem(BOOT_PLAYED_KEY, '1') } catch (_) { /* 写不进：本次会话仍算播过 */ }
}

/**
 * 冷启动第一幕：只有"从未播过 且 用户没有关掉"才播动画；否则用静态遮罩（cover）。
 * cover 不是空窗 —— 它盖住主进程回答"要不要锁屏"的那几十毫秒，防止闪主页面。
 */
/** @param {{played:any, animOn:any}} input */
export function initialStage({ played, animOn }) {
  return (!played && animOn) ? 'boot' : 'cover'
}

/**
 * 门控判定（等 lock:get 回来之后）：
 *   · 还没看完首次引导 → 出锁屏（setup1 / 输 PIN；这是引导链路的一部分）；
 *   · 已引导 + 设了 PIN + 「启动时要求解锁」开着 → 出锁屏（enter）；
 *   · 其余（没设 PIN / 关了启动解锁）→ 直接进 —— 不再有"未设置 PIN 点击进入"那一页。
 */
/** @param {{onboarded:any, pinSet:any, policy:any}} input */
export function stageAfterGate({ onboarded, pinSet, policy }) {
  if (!onboarded) return 'lock'
  const startupLock = !(policy && policy.startupLock === false)
  if (pinSet && startupLock) return 'lock'
  return 'done'
}
