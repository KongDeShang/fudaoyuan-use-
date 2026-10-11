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
 * （features/tierStore.js），devtools 改一下就能下 7B —— 4.7GB 的下载，
 * 是这条产品线上最贵的一项能力。唯一改不动的档位来源，是主进程里验过签的
 * license.json（license.js）。所以闸门必须落在这里，而不是只靠界面隐藏按钮。
 *
 * ## 未激活时按试用额度算
 *
 * 30 天试用的记录在渲染层（tierStore → localStorage），主进程看不到。
 * 如果这里按「未激活 = 基础版」卡，试用用户会被自己的闸门挡住（试用档是 standard）。
 * 所以未激活时给到 **standard**：与试用额度一致，且**不越过 pro** —— 7B 仍然必须
 * 持有验签过的专业版授权才能下载，而那正是这条闸门要挡的东西。
 *
 * 残留（如实记下）：试用已过期但从未激活的机器，仍能从 devtools 下 3B。
 * 要把这一格也钉死，得把试用记录搬进主进程 —— 那是独立的一项，不在本条范围内。
 *
 * 本文件**不 import electron**（照 netGuard.js 的做法）：它要能在 node 里直接测。
 */

/** 与 renderer/features/featureFlags.js 的 TIER_IDS 同序（高包含低） */
const TIER_RANK = { basic: 0, standard: 1, pro: 2, team: 3, flagship: 4 }
const TIER_NAME = {
  basic: '基础版', standard: '标准版', pro: '专业版', team: '团队版', flagship: '旗舰版'
}

/**
 * 每个模型档位要求的最低授权档位 —— 与开关表里的 ai.modelTier 同口径：
 *   basic → 0.5B（light） / standard → 3B（plus） / pro → 7B（strong）
 * 这里写死一张小表而不是去 require ModelRegistry：Registry 只描述「模型是什么」，
 * 不描述「哪一档能下」，把定价策略塞进模型清单会让两件事以后互相绊住。
 */
const MODEL_REQUIRES = { light: 'basic', plus: 'standard', strong: 'pro' }

/** 未激活时的额度：与 30 天试用（standard）一致，见文件头 */
const UNACTIVATED_TIER = 'standard'

function rankOf(tier) {
  return Object.prototype.hasOwnProperty.call(TIER_RANK, tier) ? TIER_RANK[tier] : 0
}

/**
 * 这次下载该按哪个档位判。
 * @param {{activated?:boolean, tier?:string}} license 主进程 licenseStatus() 的结果
 */
function effectiveTier(license) {
  // 入参容错：调用方可能传 null/undefined（licenseStatus 读失败就是这么回来的）。
  // 默认参数只在 undefined 时生效，null 会直接穿过去 —— 这一行不能省。
  const l = (license && typeof license === 'object') ? license : {}
  // 未激活时**完全不看** license.tier：那个字段躺在 userData 下的 license.json 里，
  // 手改一下就能写成 'pro'。激活状态才是验签的结论 —— 没验过签，它说什么都不算数。
  if (l.activated !== true) return UNACTIVATED_TIER
  return String(l.tier || 'basic')
}

/**
 * 这个档位能不能下这个模型。
 *
 * @param {string} modelId 模型档位 id（light / plus / strong）
 * @param {{activated?:boolean, tier?:string}} license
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
