/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 档位判定（批次 0 · P-02 的纯逻辑那一半）
 *
 * 这里**不碰界面、不碰网络、不碰磁盘**：给一个档位 id 和一个功能 key，
 * 告诉你有没有、到什么级别、没有的话该降级成什么。这样它能在 node 里直接测
 * （tests/tierService.test.js 把计划里那张表逐行钉住），而 Pinia 那一层
 * （tierStore）只负责"当前是哪个档位、存哪了"。
 *
 * 授权是长期线 B1 的事（RSA 离线激活码 + 可选联网顺检）：**这一版没有验签**，
 * 档位就是本机的一个偏好值，用户自己能改。这不是漏洞，是批次划分 ——
 * B1 落地时把 licenseInfo 喂给这里的 tier 即可，本文件不用动结构。
 */
import { FEATURE_FLAGS, TIER_IDS, TIER_NAMES, featureOf } from './featureFlags'

/** 档位序号：数字大的包含数字小的（高版本包含低版本） */
export const TIER_RANK = Object.fromEntries(TIER_IDS.map((id, i) => [id, i]))

/** 没有授权信息时算哪个档位。基础版 = 完整的运维工具，不是"什么都干不了" */
export const DEFAULT_TIER = 'basic'

/**
 * 试用期给到的档位。
 *
 * 产品决策是「30 天标准版全功能试用」，可批次 0 的硬约束是**不改变任何功能行为**
 * —— 而现在的应用是全功能跑着的。所以这一版把试用期定在**旗舰版**（全开），
 * 保证开关接上去之后没有任何一个功能因此消失。
 * B3 落地试用钩子时若要收成"30 天标准版"，改这一个常量即可 ——
 * 这也是为什么它单独在这里、而不是散在 store 里。
 */
export const TRIAL_TIER = 'standard'

export function isTierId(x) {
  return Object.prototype.hasOwnProperty.call(TIER_RANK, x)
}

/** 档位中文名（认不出的原样吐回去，别造一个"未知档位"给用户看） */
export function tierName(id) {
  return TIER_NAMES[id] || String(id || '')
}

/** 该档位的定义行（价格与卖点还没拍板，见计划 §20 —— 所以这里没有价格） */
export function tierInfo(id) {
  return { id, name: tierName(id), rank: TIER_RANK[id] ?? -1 }
}

/**
 * 一个功能在某个档位上是几级。
 * @returns {string|null} null = 这一档没有这个功能
 */
export function levelOf(tier, key) {
  const flag = featureOf(key)
  if (!flag) return null
  const level = flag.tiers && flag.tiers[tier]
  return level == null ? null : level
}

/** 某个档位含不含这个功能 */
export function hasFeature(tier, key) {
  return levelOf(tier, key) != null
}

/**
 * 最低含这个功能的档位 —— 「升级到标准版」这句话里的"标准版"就是它算出来的。
 * 逐档深浅的功能（模型档位上限）也照算：基础版有'0.5b'，所以要"更大"时
 * 它算出来还是基础版，那种情况由 upgradeHint 自己说清楚。
 */
export function requiredTierFor(key) {
  for (const id of TIER_IDS) {
    if (hasFeature(id, key)) return id
  }
  return null
}

/** 这个功能在最高档上的级别 —— 界面拿它说"升级之后能到什么程度" */
export function bestLevelOf(key) {
  for (let i = TIER_IDS.length - 1; i >= 0; i -= 1) {
    const lv = levelOf(TIER_IDS[i], key)
    if (lv != null) return lv
  }
  return null
}

/**
 * 完整的判定结果。界面需要的每一样都在这里，省得各处自己拼。
 *
 * @returns {{key:string, ok:boolean, level:string|null, flag:Object|null,
 *            fallback:string, upgradeHint:string, requiredTier:string|null,
 *            requiredTierName:string}}
 */
export function checkFeature(tier, key) {
  const flag = featureOf(key)
  // 认不出的 key：**当作没有**，并把这句话写进 upgradeHint。
  // 反过来（当作有）会让打错的开关名变成"永远开着"，谁也不会发现；
  // 当作没有至少会在开发期就暴露成一个明显藏起来的功能。
  if (!flag) {
    return {
      key,
      ok: false,
      level: null,
      flag: null,
      fallback: 'hide',
      upgradeHint: '',
      requiredTier: null,
      requiredTierName: ''
    }
  }
  const level = levelOf(tier, key)
  const requiredTier = requiredTierFor(key)
  return {
    key,
    ok: level != null,
    level,
    flag,
    fallback: flag.fallback,
    upgradeHint: flag.upgradeHint,
    requiredTier,
    requiredTierName: requiredTier ? tierName(requiredTier) : ''
  }
}

/**
 * 整张表在某个档位下的样子 —— 升级引导的「能力预览页」要用
 * （风险表里那条"试用转化率低 → 能力预览页"），也是诊断包要看的东西。
 */
export function featureMatrix(tier) {
  return FEATURE_FLAGS.map(flag => ({
    key: flag.key,
    name: flag.name,
    category: flag.category,
    ok: hasFeature(tier, flag.key),
    level: levelOf(tier, flag.key)
  }))
}
