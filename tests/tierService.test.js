import { describe, it, expect } from 'vitest'
import {
  TIER_RANK, DEFAULT_TIER, TRIAL_TIER, isTierId, tierName,
  levelOf, hasFeature, requiredTierFor, bestLevelOf, checkFeature, featureMatrix,
  MODEL_TIER_ORDER, MODEL_TIER_NAMES, MODEL_TIER_BY_LEVEL, maxModelTierFor,
  modelTierIndex, modelTierName
} from '../src/renderer/src/features/tierService'
// 主进程那道"未激活能下多大模型"的闸门。跨进程 import 一个 CommonJS 模块
// 在这里是刻意的：这两处常量必须一致，而它们之间没有别的连接点。
import { UNACTIVATED_TIER } from '../src/main/llm/modelAccess'
// 模型档位的**唯一真源**（主进程）：下面要拿它验渲染层那张映射表没有抄歪。
import { TIERS } from '../src/main/llm/ModelRegistry'
import { FEATURE_FLAGS, TIER_IDS } from '../src/renderer/src/features/featureFlags'

/**
 * 档位判定 —— 这里逐行钉住《下一阶段总计划》里那张「核心开关一览」表。
 *
 * 为什么要逐行抄一遍：那张表是**定价合同**，而代码里它是 15 行配置。
 * 抄一遍的意义不在于防手滑，而在于**任何一次改档位归属都得同时改两处** ——
 * 改完这里红了，人就得回去看"这是改错了还是产品真的要调档"。
 * 没有这道闸，把 `ai.precisionJump` 从标准版挪到专业版是一次无声的调价。
 */

describe('档位序', () => {
  it('序号即档次高低，高版本包含低版本', () => {
    expect(TIER_RANK).toEqual({ basic: 0, standard: 1, pro: 2, flagship: 3 })
  })

  it('没有授权时算基础版；体验版（30 天试用）给旗舰版全开 —— 含强力档 8B 模型', () => {
    expect(DEFAULT_TIER).toBe('basic')
    // 产品决策：试用期的任务是让用户体验到"真正智能"的那一档，而那一档就是
    // 强力档（Qwen3-8B + agent + RAG）。收成标准版会连 `ai.nlWrite` 一起失效。
    expect(TRIAL_TIER).toBe('flagship')
    // 与**主进程**那道下载闸门必须逐字一致：两处不同步的表现是
    // "界面上「下载」能点，主进程把它拒掉"，而用户只看到一句话。
    // 这条断言是这两处唯一的连接点 —— 改一处忘另一处，这里就红。
    expect(TRIAL_TIER).toBe(UNACTIVATED_TIER)
  })

  it('认不出的档位 id 不当成合法值（否则会算出一个"什么都没有"的幽灵档位）', () => {
    expect(isTierId('basic')).toBe(true)
    expect(isTierId('free')).toBe(false)
    expect(isTierId('')).toBe(false)
    expect(tierName('nope')).toBe('nope')
  })
})

describe('核心开关一览：逐行核对', () => {
  /** [key, 最低含它的档位] */
  const FROM_TIER = [
    ['ai.advancedQuery', 'standard'],
    ['ai.htmlReport', 'standard'],
    ['ai.smartRecommend', 'standard'],
    ['ai.precisionJump', 'standard'],
    ['ai.selectionAsk', 'standard'],
    ['ai.nlWrite', 'pro'],
    ['ai.rag', 'basic'],
    ['ai.modelTier', 'basic'],
    ['student.profile', 'standard'],
    ['policy.library', 'standard'],
    ['policy.autoFetch', 'basic'],
    ['logs.audit', 'basic'],
    ['update.auto', 'standard'],
    ['sync.lan', 'pro'],
    ['role.cadre', 'pro'],
    ['sync.mobile', 'pro'],
    ['server.model', 'flagship']
  ]

  it.each(FROM_TIER)('%s 从「%s」起有', (key, min) => {
    expect(requiredTierFor(key)).toBe(min)
    for (const t of ['basic', 'standard', 'pro', 'flagship']) {
      const expected = TIER_RANK[t] >= TIER_RANK[min]
      expect(hasFeature(t, key), `${key} @ ${t}`).toBe(expected)
    }
  })

  it('同一功能分档深浅的四条，级别逐档对得上', () => {
    // 模型档位上限：不是"有没有"，是"能到多大"。
    // 级别的字面量与档位表里的参数量一致（v2.4 换成 Qwen3-4B/8B 之后是 '4b'；
    // 这里曾经是 '3b' —— 与 featureFlags / tierDoc 一起由 tests/tierNamingDrift.test.js 对账）
    expect(levelOf('basic', 'ai.modelTier')).toBe('0.5b')
    expect(levelOf('standard', 'ai.modelTier')).toBe('4b')
    expect(levelOf('pro', 'ai.modelTier')).toBe('unlimited')
    expect(bestLevelOf('ai.modelTier')).toBe('unlimited')
    // 政策采集：基础版手动，标准版起自动
    expect(levelOf('basic', 'policy.autoFetch')).toBe('manual')
    expect(levelOf('standard', 'policy.autoFetch')).toBe('full')
    // 知识库：基础版关键词模式
    expect(levelOf('basic', 'ai.rag')).toBe('keyword')
    expect(levelOf('standard', 'ai.rag')).toBe('full')
    // 操作日志：基础版只有基础列表
    expect(levelOf('basic', 'logs.audit')).toBe('basic')
    expect(levelOf('standard', 'logs.audit')).toBe('full')
  })
})

describe('checkFeature：界面拿到的每一样都在一处拼好', () => {
  it('基础版问 AI 聚合：没得用，降级策略与升级话术一并给出', () => {
    const c = checkFeature('basic', 'ai.advancedQuery')
    expect(c.ok).toBe(false)
    expect(c.level).toBeNull()
    expect(c.fallback).toBe('disabled')
    expect(c.requiredTierName).toBe('标准版')
    expect(c.upgradeHint).toContain('标准版')
  })

  it('标准版问同一个：能用，级别 full', () => {
    const c = checkFeature('standard', 'ai.advancedQuery')
    expect(c.ok).toBe(true)
    expect(c.level).toBe('full')
  })

  it('认不出的开关名当作**没有**，不是当作有', () => {
    const c = checkFeature('flagship', 'ai.不存在的功能')
    expect(c.ok).toBe(false)
    expect(c.flag).toBeNull()
    // 反过来说：打错的开关名会表现为"这个功能在最高档也没开" ——
    // 开发期一眼看得见，比"永远开着、谁也没发现"好
  })

  it('基础版不是"什么都干不了"：日志、政策采集、关键词检索都在', () => {
    const basic = featureMatrix('basic')
    const on = basic.filter(x => x.ok).map(x => x.key)
    expect(on).toEqual(['ai.rag', 'ai.modelTier', 'policy.autoFetch', 'logs.audit'])
  })

  it('旗舰版全开', () => {
    expect(featureMatrix('flagship').every(x => x.ok)).toBe(true)
  })
})

/**
 * 模型档位映射（渲染层新增的那张表）。
 *
 * 它的用途是回答"答不了这个问题时，用户该去**下载**还是该去**升级**"——
 * 点错的表现是一句指错路的话（让本来就够用的用户去花钱），所以两件事都要钉住：
 *   ① 渲染层的 id 与中文名必须与主进程 ModelRegistry.TIERS **逐字一致**；
 *   ② `ai.modelTier` 那一栏的每个 level 都必须能映射到真实档位，且映射表里
 *      不许留没人用的 level —— 那意味着有人改了开关表而这里没跟上。
 */
describe('模型档位映射：与主进程 ModelRegistry 同源', () => {
  it('id 顺序与中文名逐字对齐', () => {
    expect(MODEL_TIER_ORDER).toEqual(TIERS.map(t => t.id))
    for (const t of TIERS) {
      expect(MODEL_TIER_NAMES[t.id], `缺少 ${t.id} 的中文名`).toBe(t.name)
    }
    expect(modelTierIndex('light')).toBe(0)
    expect(modelTierIndex('strong')).toBe(2)
    expect(modelTierIndex('nope')).toBe(-1)
    expect(modelTierName('plus')).toBe('增强档')
    expect(modelTierName('nope')).toBe('')
  })

  it('ai.modelTier 的每个 level 都能映射，且没有多余的 level', () => {
    const flag = FEATURE_FLAGS.find(f => f.key === 'ai.modelTier')
    expect(flag, '档位表里没有 ai.modelTier').toBeTruthy()
    for (const tierId of TIER_IDS) {
      const lv = flag.tiers[tierId]
      if (lv == null) continue
      expect(MODEL_TIER_BY_LEVEL[lv], `${tierId} → 未登记的 level「${lv}」`).toBeTruthy()
    }
    const used = new Set(Object.values(flag.tiers).filter(Boolean))
    for (const lv of Object.keys(MODEL_TIER_BY_LEVEL)) {
      expect(used.has(lv), `映射表里的「${lv}」已经没人用了`).toBe(true)
    }
  })

  it('这一档最多能下到哪一档模型', () => {
    expect(maxModelTierFor('basic')).toBe('light')
    expect(maxModelTierFor('standard')).toBe('plus')
    for (const t of ['pro', 'flagship']) expect(maxModelTierFor(t), t).toBe('strong')
    // 认不出就不猜
    expect(maxModelTierFor('nope')).toBe(null)
    expect(maxModelTierFor('')).toBe(null)
  })
})
