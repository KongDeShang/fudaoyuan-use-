/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 本地模型的档位闸门（评审 0.8）。
 *
 * 为什么要放在**主进程**：渲染层的档位是 localStorage 里的一个偏好值
 * （features/tierStore.js），devtools 改一下就能下 8B —— 4.7GB 的下载，
 * 是这条产品线上最贵的一项能力。唯一改不动的档位来源，是主进程里验过签的
 * license.json（license.js）。所以闸门必须落在这里，而不是只靠界面隐藏按钮。
 *
 * ## 未激活时按试用额度算
 *
 * 30 天试用的记录由渲染层创建，并通过 `license:syncTrial` 同步到主进程的
 * trial.json。未激活时只有 `trialActive === true` 才给标准版额度；
 * 试用过期、从未开始或状态读不到，都干净回落到基础版，不能继续下载 8B。
 *
 * 主进程只信同步过来的**试用时间窗**，不信 `license.tier` —— 后者在未激活
 * 时可以手改，不能作为额度依据。
 *
 * 本文件**不 import electron**（照 netGuard.js 的做法）：它要能在 node 里直接测。
 */

/** 与 renderer/features/featureFlags.js 的 TIER_IDS 同序（高包含低）；两档收敛 */
/** @type {Record<string, number>} */
const TIER_RANK = { basic: 0, standard: 1 }
/** @type {Record<string, string>} */
const TIER_NAME = {
  basic: '基础版', standard: '标准版'
}
/** @type {Record<string, string>} */
const LEGACY_TIER_ALIAS = { team: 'standard', pro: 'standard', flagship: 'standard' }

/**
 * 每个模型档位要求的最低授权档位 —— 与开关表里的 ai.modelTier 同口径
 * （档位 id 与体积/文件名见 ModelRegistry 的 TIERS，这里只写"哪一档能下"）。
 * 这里写死一张小表而不是去 require ModelRegistry：Registry 只描述「模型是什么」，
 * 不描述「哪一档能下」，把定价策略塞进模型清单会让两件事以后互相绊住。
 */
/** @type {Record<string, string>} */
// 2026-11-03 补 smart：批 1 漏入此表——缺 key 会被 checkModelAccess 默认放行，
// 基础版也能下 17GB 智能档。要求与 strong 一致：标准版起可下。
const MODEL_REQUIRES = { plus: 'standard', strong: 'standard', smart: 'standard' }

/**
 * 未激活时的额度：与 30 天体验版一致（`tierService.TRIAL_TIER` = 标准版）。
 * 见文件头「未激活时按试用额度算」——含那条如实记下的残留。
 */
const UNACTIVATED_TIER = 'standard'

/** @param {string} tier */
function rankOf(tier) {
  const id = LEGACY_TIER_ALIAS[tier] || tier
  return Object.prototype.hasOwnProperty.call(TIER_RANK, id) ? TIER_RANK[id] : 0
}

/**
 * 这次下载该按哪个档位判。
 * @param {{activated?:boolean, tier?:string, trialActive?:boolean}} license 主进程 licenseStatus() 的结果
 */
function effectiveTier(license) {
  // 入参容错：调用方可能传 null/undefined（licenseStatus 读失败就是这么回来的）。
  // 默认参数只在 undefined 时生效，null 会直接穿过去 —— 这一行不能省。
  const l = (license && typeof license === 'object') ? license : {}
  // 未激活时**完全不看** license.tier：那个字段躺在 userData 下的 license.json 里，
  // 手改一下就能写成 'pro'。激活状态才是验签的结论 —— 没验过签，它说什么都不算数。
  if (l.activated !== true) {
    // 试用记录由主进程同步；只有明确 trialActive 才给标准额度。
    // 试用过期/从未开始时回基础版，避免“过期仍能下 8B”。
    return l.trialActive === true ? UNACTIVATED_TIER : 'basic'
  }
  const tier = String(l.tier || 'basic')
  return LEGACY_TIER_ALIAS[tier] || tier
}

/**
 * 这个档位能不能下这个模型。
 *
 * @param {string} modelId 模型档位 id（plus / strong）
 * @param {{activated?:boolean, tier?:string, trialActive?:boolean}} license
 * 返回写成带可选字段的**单一形状**（本项目定式：这一版 TS 不对 JSDoc 联合做收窄，
 * 写成联合时调用方 `access.requires` 会报"另一支没有这个字段"）。
 *
 * @returns {{ok:boolean, tier?:string, requires?:string, error?:string}}
 *   认不出的 id 一律放行 —— 那不是这条闸门该管的事（下载那一侧会如实报「未知档位」）。
 */
function checkModelAccess(modelId, license) {
  const need = MODEL_REQUIRES[modelId]
  if (!need) return { ok: true }
  const tier = effectiveTier(license)
  if (rankOf(tier) >= rankOf(need)) return { ok: true }
  return {
    ok: false,
    tier,
    requires: need,
    error: '这个模型需要' + (TIER_NAME[need] || need) + '或更高档位才能下载（当前 ' + (TIER_NAME[tier] || tier) + '）'
  }
}

module.exports = {
  checkModelAccess, effectiveTier, rankOf,
  TIER_RANK, TIER_NAME, MODEL_REQUIRES, UNACTIVATED_TIER
}
