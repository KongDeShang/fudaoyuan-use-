import { describe, it, expect } from 'vitest'
import {
  FEATURE_FLAGS, TIER_IDS, TIER_NAMES, FALLBACKS, featureOf, featureKeys
} from '../src/renderer/src/features/featureFlags'

/**
 * 开关表本身的**结构不变量**。
 *
 * 这张表是产品定价体系的代码形态：哪个功能属于哪一档就是合同。合同写错
 * （某个功能的旗舰版关着、专业版开着）不会有任何报错，只会表现为
 * "有人买了更贵的版本反而少一个功能"，而发现它要靠用户来投诉。
 * 所以这里把几条**一旦违反就是定价塌了**的性质钉死，而不是逐行抄一遍表
 * （逐行抄在 tierService.test.js 里，那是"值对不对"；这里是"形状对不对"）。
 */

describe('开关表：形状', () => {
  it('key 唯一 —— 重复的 key 会让后一条静默顶掉前一条', () => {
    const keys = featureKeys()
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('每个开关都写得下人话（name/desc 不能空）', () => {
    for (const f of FEATURE_FLAGS) {
      expect(f.name, f.key).toBeTruthy()
      expect(f.desc.length, f.key).toBeGreaterThan(6)
      expect(f.category, f.key).toBeTruthy()
    }
  })

  it('降级策略只能是白名单里的那几个 —— 界面按它分支，写错一个字符串就是一块空白', () => {
    for (const f of FEATURE_FLAGS) {
      expect(FALLBACKS, f.key).toContain(f.fallback)
    }
  })

  it('tiers 必须把四个档位都写全（缺一档 = 那一档的行为没人定义）', () => {
    for (const f of FEATURE_FLAGS) {
      for (const t of TIER_IDS) {
        expect(Object.prototype.hasOwnProperty.call(f.tiers, t), `${f.key} 缺 ${t}`).toBe(true)
      }
    }
  })

  /**
   * 档位三原则之一：**高版本包含低版本**。
   * 所以每一行的"有"必须是**后缀**：一旦某档有，它上面每一档都得有。
   * 这条一破，定价体系就不成立了（买贵的反而少东西）。
   */
  it('高版本包含低版本：每一行的可用档位是后缀', () => {
    for (const f of FEATURE_FLAGS) {
      const has = TIER_IDS.map(t => f.tiers[t] != null)
      const firstOn = has.indexOf(true)
      expect(firstOn, `${f.key} 一档都没有`).toBeGreaterThanOrEqual(0)
      for (let i = firstOn; i < has.length; i += 1) {
        expect(has[i], `${f.key} 在 ${TIER_IDS[i]} 断了（高版本必须包含低版本）`).toBe(true)
      }
    }
  })

  /**
   * 档位名与升级文案的口吻：**不说"没权限"，说"升级"**。
   * 这是产品规矩，不是文案偏好 —— "你无权使用"是把人堵在门外，
   * 而用户看不懂"为什么用不了"时，最省事的结论是"这软件不行"。
   */
  it('升级文案说升级、不说没权限', () => {
    for (const f of FEATURE_FLAGS) {
      expect(f.upgradeHint, f.key).toBeTruthy()
      expect(f.upgradeHint, f.key).toContain('版')
      expect(f.upgradeHint, f.key).not.toMatch(/无权|没有权限|权限不足|禁止/)
    }
  })

  it('四个档位都有中文名（用户拍板的那套）', () => {
    expect(TIER_IDS).toEqual(['basic', 'standard', 'pro', 'flagship'])
    expect(Object.values(TIER_NAMES)).toEqual(['基础版', '标准版', '专业版', '旗舰版'])
    for (const t of TIER_IDS) expect(TIER_NAMES[t], t).toBeTruthy()
  })

  it('基础版缺的只有 AI 与高级功能 —— 它是完整工具，不是 Demo', () => {
    const missing = FEATURE_FLAGS.filter(f => f.tiers.basic == null).map(f => f.key)
    // 这几条必须归属"高级功能"，不能出现"档案导出"这种基础能力
    expect(missing.sort()).toEqual([
      'ai.advancedQuery', 'ai.chat', 'ai.htmlReport', 'ai.modelTier', 'ai.nlWrite', 'ai.precisionJump',
      'ai.rag', 'ai.selectionAsk', 'ai.smartRecommend', 'policy.library', 'role.cadre',
      'server.model', 'student.profile', 'sync.lan', 'sync.mobile', 'update.auto'
    ])
  })

  it('计划里砍掉的 logs.sensitive 不在表里（留一个永远为假的开关只会让人去查为什么）', () => {
    expect(featureOf('logs.sensitive')).toBeNull()
  })

  it('认不出的 key 返回 null，而不是一个"看起来有"的默认值', () => {
    expect(featureOf('nope.nope')).toBeNull()
    expect(featureOf('')).toBeNull()
    expect(featureOf(undefined)).toBeNull()
  })
})
