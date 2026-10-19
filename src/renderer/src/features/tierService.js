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

/** 旧版本遗留的档位名。team 曾短暂存在，统一归并到 pro。 */
export const LEGACY_TIER_ALIAS = Object.freeze({ team: 'pro' })

/** 没有授权信息时算哪个档位。基础版 = 完整的运维工具，不是"什么都干不了" */
export const DEFAULT_TIER = 'basic'

/**
 * 体验版（30 天试用）给到的档位：**旗舰版全开**。
 *
 * ── 为什么是旗舰版，而不是标准版 ─────────────────────────────
 * 两条理由，第二条是这次改回来的直接原因：
 *
 *   ① **产品**：试用期的唯一任务是让用户判断"这套 AI 值不值得买"。
 *      而"值不值"全靠强力档（Qwen3-8B + agent + RAG）体现 —— 把它锁在门外，
 *      用户试到的只是"规则引擎 + 会说人话"，判断出来的当然是不值。
 *      所以体验版必须开放到**最强的那一档模型**。
 *   ② **一致性**：标准版会让「自然语言改数据」(`ai.nlWrite`，pro 档能力)
 *      在**整段试用期里失效** —— 用户能拿到确认卡，一点「确认」就报"升级到专业版"。
 *      那是"界面允许他做、主进程又不给做"的坏形态。旗舰版把这一类断裂一次消掉。
 *
 * 与本项目"基础版是完整工具、数据不分档"的两条原则也不冲突：
 * 这里只影响**试用期**，试用结束仍然干净落回已购档位（`DEFAULT_TIER`）。
 *
 * ⚠️ 改这一个常量**不足以**开放强力档下载：主进程还有一道独立闸门
 * （`src/main/llm/modelAccess.js` 的 `UNACTIVATED_TIER`），它看不到渲染层的试用记录，
 * 必须一起改。两处不同步的表现是"界面上按钮能点，下载被主进程拒掉"。
 */
export const TRIAL_TIER = 'flagship'

export function normalizeTierId(x) {
  const id = String(x || '')
  return LEGACY_TIER_ALIAS[id] || id
}

export function isTierId(x) {
  return Object.prototype.hasOwnProperty.call(TIER_RANK, normalizeTierId(x))
}

/** 档位中文名（认不出的原样吐回去，别造一个"未知档位"给用户看） */
export function tierName(id) {
  return TIER_NAMES[normalizeTierId(id)] || String(id || '')
}

/** 该档位的定义行（价格与卖点还没拍板，见计划 §20 —— 所以这里没有价格） */
export function tierInfo(id) {
  const normalized = normalizeTierId(id)
  return { id: normalized, name: tierName(normalized), rank: TIER_RANK[normalized] ?? -1 }
}

/**
 * 一个功能在某个档位上是几级。
 * @returns {string|null} null = 这一档没有这个功能
 */
export function levelOf(tier, key) {
  const flag = featureOf(key)
  if (!flag) return null
  const level = flag.tiers && flag.tiers[normalizeTierId(tier)]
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

/* ─────────────────── 模型档位（本地模型的"能下多大"）───────────────────
 *
 * 这一小节的唯一用途：判断"AI 答不了这个复杂问题时，用户该做的到底是
 * **去下载一个更大的模型**，还是**升级档位**"。这两件事给用户的东西完全不同 ——
 * 前者他现在就能自己解决（点两下、等下载），后者要花钱。
 *
 * 判据必须从 `ai.modelTier` 那一栏现算，不能另写一张表：
 *   · `MODEL_TIER_BY_LEVEL` 的**键**就是 featureFlags 里 `ai.modelTier.tiers` 的取值；
 *   · 它的**值**与中文名必须与 `src/main/llm/ModelRegistry.js` 的 `TIERS` 一致。
 * 两处各有一组测试钉着（tests/tierService.test.js 里那条跨进程序用），
 * 所以这里既不需要、也不允许再抄一份"哪一档多少参数"。
 * ------------------------------------------------------------------------- */

/** 由低到高。顺序即档次，比较大小靠它，**不要重排**（ModelRegistry 的 TIERS 同序）。 */
export const MODEL_TIER_ORDER = ['light', 'plus', 'strong']

/** `ai.modelTier` 的 level 字符串 → 那一档**能下到的最大模型档位 id** */
export const MODEL_TIER_BY_LEVEL = { '0.5b': 'light', '4b': 'plus', unlimited: 'strong' }

/** 模型档位的中文名（与 ModelRegistry.TIERS[].name 一致，见上面那条说明） */
export const MODEL_TIER_NAMES = { light: '轻量档', plus: '增强档', strong: '强力档' }

/** 模型档位在"由小到大"里的下标；认不出返回 -1（调用方据此"不猜"） */
export function modelTierIndex(id) {
  return MODEL_TIER_ORDER.indexOf(String(id == null ? '' : id))
}

/** 模型档位中文名；认不出返回空串 */
export function modelTierName(id) {
  return MODEL_TIER_NAMES[String(id == null ? '' : id)] || ''
}

/**
 * 这个授权档位**最多**能下到哪一档模型。
 * @param {string} tier 授权档位 id（basic/standard/pro/flagship；team 会归一化到 pro）
 * @returns {string|null} 'light'|'plus'|'strong'；档位认不出返回 null（调用方不猜）
 */
export function maxModelTierFor(tier) {
  const lv = levelOf(tier, 'ai.modelTier')
  if (lv == null) return null
  return MODEL_TIER_BY_LEVEL[lv] || null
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
