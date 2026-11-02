import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { TIERS } from '../src/main/llm/ModelRegistry.js'
import { FEATURE_FLAGS } from '../src/renderer/src/features/featureFlags.js'
import {
  MODEL_TIER_BY_LEVEL,
  MODEL_TIER_NAMES,
  MODEL_TIER_ORDER,
  TRIAL_TIER
} from '../src/renderer/src/features/tierService.js'
import { LEVEL_LABELS } from '../src/renderer/src/utils/tierDoc.js'
import { maxStepsFor, agentAutoTier } from '../src/renderer/src/utils/ai/agentRunner.js'

/**
 * 档位命名的漂移（审计 D1 / D2 / D5 / D6）。
 *
 * v2.4 把本地模型从 Qwen2.5-3B/7B 换成 Qwen3-4B/8B，而"3B/7B"这两个名字
 * 留在了几十处注释、提示语与一张数据表里。这类漂移在本仓库算**真缺陷**
 * （规矩是"注释就是规格"），而且其中一处是**承重的**：
 * `ai.modelTier` 的 level 字面量 `'3b'` 是数据键，用户看到的档位对比表、
 * 以及 `MODEL_TIER_BY_LEVEL` 的映射都按它取值。
 *
 * 这一份用例做四件事：
 *   ① 三处 level 名单必须一致，且与 ModelRegistry 的档位一一对应；
 *   ② README 里那两个体积必须与 TIERS 的真实字节数对得上（README 自己写着
 *      "期望值的唯一真相是 TIERS"，那就让它真的对得上）；
 *   ③ 一批**具体的错误说法**不许再出现（只有 7B 能跑 Agent、3B 只有 2048…）；
 *   ④ narrate"没有调用点"这种否定式注释不许复活（它是接线之前的旧状态）。
 */

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')

/** 档位的参数量说法：从 displayName 里抠（'Qwen3-4B-Instruct' → '4B'） */
function sizeLabelOf(tier) {
  const m = /(\d+(?:\.\d+)?B)/i.exec(tier.displayName)
  expect(m, `${tier.id} 的 displayName 里读不出参数量：${tier.displayName}`).toBeTruthy()
  return m[1].toUpperCase()
}

describe('① 三处 level 名单一致，且与档位表对得上（审计 D5）', () => {
  const flag = FEATURE_FLAGS.find(f => f.key === 'ai.modelTier')
  const levels = Object.values(flag.tiers).filter(Boolean)

  it('featureFlags 的取值与 MODEL_TIER_BY_LEVEL 的键是同一组', () => {
    expect(new Set(levels)).toEqual(new Set(Object.keys(MODEL_TIER_BY_LEVEL)))
  })

  it('每个取值都有中文说法（tierDoc 的表上不能出现空格）', () => {
    for (const lv of new Set(levels)) {
      expect(LEVEL_LABELS[lv], `深浅「${lv}」在档位对比页上没有说法`).toBeTruthy()
    }
  })

  it('档位表是 4B / 8B / 30B 三档（30B 智能档 2026-11-03 加入），模型上限统一是不限', () => {
    const sizes = TIERS.map(sizeLabelOf).map(s => s.toLowerCase())
    expect(sizes).toEqual(['4b', '8b', '30b'])
    expect(new Set(levels)).toEqual(new Set(['unlimited']))
  })

  it('映射值都是真实档位，且能覆盖最高档', () => {
    for (const id of Object.values(MODEL_TIER_BY_LEVEL)) {
      expect(MODEL_TIER_ORDER).toContain(id)
    }
    expect(new Set(Object.values(MODEL_TIER_BY_LEVEL)).has('smart')).toBe(true)
    for (const id of MODEL_TIER_ORDER) {
      const tier = TIERS.find(t => t.id === id)
      expect(tier, `档位表里没有 ${id}`).toBeTruthy()
      expect(MODEL_TIER_NAMES[id]).toBe(tier.name)
    }
  })

  it('升级话术里的参数量与档位表一致（用户按这句话决定买哪一档）', () => {
    expect(flag.upgradeHint).toContain('4B/8B')
    expect(flag.upgradeHint).toContain('30B')
    expect(flag.upgradeHint).not.toMatch(/3B|7B/)
  })
})

describe('② README 的体积与 TIERS 对得上（审计 D2）', () => {
  const readme = read('../README.md')
  const bytesOf = (id) => TIERS.find(t => t.id === id).sizeBytes
  const toMB = (b) => b / 1024 / 1024

  it('README 那一行点名的就是当前三档', () => {
    const m = /(\d+(?:\.\d+)?B) \/ (\d+(?:\.\d+)?B) \/ (\d+(?:\.\d+)?B) 三档/.exec(readme)
    expect(m, 'README 里找不到"三档"那一行，锚点失效了').toBeTruthy()
    expect([m[1], m[2], m[3]]).toEqual(TIERS.map(sizeLabelOf))
  })

  it('三个体积数字与 sizeBytes 的误差都在 2% 以内', () => {
    const m = /分别约 ([\d.]+)GB \/ ([\d.]+)GB \/ ([\d.]+)GB/.exec(readme)
    expect(m, 'README 里读不出三个体积').toBeTruthy()
    const pairs = [
      [Number(m[1]) * 1024, toMB(bytesOf('plus'))],
      [Number(m[2]) * 1024, toMB(bytesOf('strong'))],
      [Number(m[3]) * 1024, toMB(bytesOf('smart'))]
    ]
    for (const [said, real] of pairs) {
      expect(Math.abs(said - real), `README 写 ${said}MB，实际 ${real.toFixed(1)}MB`).toBeLessThan(real * 0.02)
    }
  })
})

describe('③ 那几句已经被证伪的说法不许复活（审计 D1/D2）', () => {
  /** 只有这些文件里的"档位"话题才由本用例盯着（其余地方的 3B/7B 多是批次号或历史） */
  const FILES = [
    '../src/main/llm/ModelRegistry.js',
    '../src/renderer/src/utils/ai/chatSession.js',
    '../src/renderer/src/utils/ai/complexity.js',
    '../src/renderer/src/ai-core/agentLoop.js',
    '../src/renderer/src/views/Settings.vue',
    '../src/renderer/src/components/startup/Onboarding.vue',
    '../src/renderer/src/components/ai/AiChatPanel.vue',
    '../src/renderer/src/components/ai/AiMessageList.vue',
    '../src/renderer/src/components/ai/AiEvidencePanel.vue',
    '../src/renderer/src/ai-core/answerBuilders.js'
  ]
  const BANNED = [
    /只有 7B/, /只有 7B 尝试/, /低于 7B/, /档位 ≥3B/, /3B\/7B 挡位/,
    /3B 只有 2048/, /3B 默认 3 轮/, /0\.5B \/ 3B \/ 7B/, /可跑 3B/,
    /标准版 3b/, /模型档位 3b/
  ]

  for (const rel of FILES) {
    it(`${rel.split('/').pop()} 里没有已被证伪的档位说法`, () => {
      const src = read(rel)
      for (const re of BANNED) {
        expect(src, `${rel} 命中了 ${re}`).not.toMatch(re)
      }
    })
  }

  it('narrate 的"没有调用点"这类否定式注释不许复活（接线早已完成）', () => {
    const reg = read('../src/main/llm/ModelRegistry.js')
    expect(reg).not.toMatch(/没有\s*\n?\s*\*?\s*调用点/)
    expect(reg).not.toContain('并不会真的改写')
    // 正面确认：接线确实在（chatSession 调 narrateMessage，narrate.js 出 narrateConclusion）
    expect(read('../src/renderer/src/utils/ai/chatSession.js')).toContain('narrateMessage')
    expect(read('../src/renderer/src/utils/ai/narrate.js')).toContain('export async function narrateConclusion')
  })
})

describe('④ 「只有强档跑 Agent」这个说法与代码相反（审计 D2）', () => {
  it('agentAutoTier 对 plus / strong / smart 都放行', () => {
    expect(agentAutoTier('plus')).toBe(true)
    expect(agentAutoTier('strong')).toBe(true)
    expect(agentAutoTier('smart')).toBe(true)
    expect(agentAutoTier('nope')).toBe(false)
  })

  it('三档的步数也与文档里那张表一致（4B 5 步 / 8B 8 步 / 30B 8 步）', () => {
    expect(maxStepsFor('plus')).toBe(5)
    expect(maxStepsFor('strong')).toBe(8)
    expect(maxStepsFor('smart')).toBe(8)
    expect(maxStepsFor('nope')).toBe(0)
  })

})

describe('⑤ 试用文案与真实试用档位一致', () => {
  it('试用徽章从 TRIAL_TIER 派生档位名，不再硬编码旗舰版', () => {
    const badge = read('../src/renderer/src/components/layout/TrialBadge.vue')
    expect(TRIAL_TIER).toBe('standard')
    expect(badge).toContain('tierName(TRIAL_TIER)')
    expect(badge).toContain('{{ trialOfferTitle }}')
    expect(badge).not.toMatch(/30 天(?:旗舰版|标准版)全功能试用/)
  })
})
