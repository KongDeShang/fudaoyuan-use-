import { describe, it, expect } from 'vitest'
import {
  TIER_RANK, DEFAULT_TIER, TRIAL_TIER, isTierId, tierName,
  levelOf, hasFeature, requiredTierFor, bestLevelOf, checkFeature, featureMatrix
} from '../src/renderer/src/features/tierService'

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
    expect(TIER_RANK).toEqual({ basic: 0, standard: 1, pro: 2, team: 3, flagship: 4 })
  })

  it('没有授权时算基础版；试用期给标准版全功能（1.2 关键修正：30 天标准版试用）', () => {
    expect(DEFAULT_TIER).toBe('basic')
    expect(TRIAL_TIER).toBe('standard')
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
    ['sync.lan', 'team'],
    ['role.cadre', 'team']
  ]

  it.each(FROM_TIER)('%s 从「%s」起有', (key, min) => {
    expect(requiredTierFor(key)).toBe(min)
    for (const t of ['basic', 'standard', 'pro', 'team', 'flagship']) {
      const expected = TIER_RANK[t] >= TIER_RANK[min]
      expect(hasFeature(t, key), `${key} @ ${t}`).toBe(expected)
    }
  })

  it('同一功能分档深浅的四条，级别逐档对得上', () => {
    // 模型档位上限：不是"有没有"，是"能到多大"
    expect(levelOf('basic', 'ai.modelTier')).toBe('0.5b')
    expect(levelOf('standard', 'ai.modelTier')).toBe('3b')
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
