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
 *   · STARTUP_ANIM_KEY：用户在设置里的"要不要开机动画"（历史键，沿用）；
 *   · LAST_BOOT_ID_KEY：上一次播过动画的主进程 bootId —— 同一个进程内重载/后台
 *     还原不重播，完全退出后再启动（新 bootId）才重播。
 */
export const STARTUP_ANIM_KEY = 'edu-workbench:startupAnim'
/** 旧版"只播一次"标志：保留读写函数兼容旧数据/旧测试，新链路不再依赖它 */
export const BOOT_PLAYED_KEY = 'edu-workbench:bootAnimPlayed'

/** 设置里是否允许播放开机动画（缺省允许；'off' 表示用户明确关掉） */
export function readStartupAnimPref(storage = globalThis.localStorage) {
  try { return storage.getItem(STARTUP_ANIM_KEY) !== 'off' } catch (_) { return true }
}

/** @deprecated 旧版一次性标志；新链路用 shouldPlayBoot + LAST_BOOT_ID_KEY */
export function readBootPlayed(storage = globalThis.localStorage) {
  try { return storage.getItem(BOOT_PLAYED_KEY) === '1' } catch (_) { return false }
}

/** @deprecated 旧版一次性标志；新链路用 markLastBootId */
export function markBootPlayed(storage = globalThis.localStorage) {
  try { storage.setItem(BOOT_PLAYED_KEY, '1') } catch (_) { /* 写不进：本次会话仍算播过 */ }
}

/** 上一次已播过动画的主进程启动 id */
export const LAST_BOOT_ID_KEY = 'edu-workbench:lastBootId'

export function readLastBootId(storage = globalThis.localStorage) {
  try { return String(storage.getItem(LAST_BOOT_ID_KEY) || '') } catch (_) { return '' }
}

/** @param {string} id @param {Storage} [storage] */
export function markLastBootId(id, storage = globalThis.localStorage) {
  try {
    if (id) storage.setItem(LAST_BOOT_ID_KEY, String(id))
  } catch (_) { /* 写不进：下次启动会多播一次，不影响功能 */ }
}

/**
 * 是否播开机动画（新的真实语义）：
 *   · 同一次主进程内重载 / 后台还原 → 不播（bootId 没变）；
 *   · 完全退出后重新打开、或更新后重启 → 播（新进程 = 新 bootId）；
 *   · 用户关掉了动画 → 不播；浏览器预览没有 bootId → 不播。
 */
/** @param {{bootId?:string, animOn?:boolean, lastBootId?:string}} input */
export function shouldPlayBoot({ bootId, animOn, lastBootId }) {
  if (!bootId || animOn === false) return false
  return String(lastBootId || '') !== String(bootId)
}

/**
 * 冷启动第一幕（旧版纯函数，保留兼容/测试）：只有"从未播过 且 用户没有关掉"
 * 才播动画；否则用静态遮罩（cover）。新链路用 shouldPlayBoot + bootInfo。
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

/**
 * 解锁后的下一幕：两端都先看首次引导，但内容按产品分开。
 * 辅导员进入任务式引导；班干部进入单班协作介绍，看完后再绑定固定班级。
 * 返回 'done'、'onboarding' 或 'cadre-onboarding'。
 * @param {{onboarded:boolean, isCadre:boolean}} input
 */
export function nextStageAfterUnlock({ onboarded, isCadre }) {
  if (onboarded) return 'done'
  return isCadre ? 'cadre-onboarding' : 'onboarding'
}
