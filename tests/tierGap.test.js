import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  tierGapLines, tierGapKind, tierGapRemedy, buildHelp
} from '../src/renderer/src/utils/ai/answerBuilders.js'
import { answerQuestion, helpText } from '../src/renderer/src/utils/ai/answer.js'
import { extractNumbers } from '../src/renderer/src/utils/ai/narrateValidators.js'
import { TIER_IDS, TIER_NAMES, FEATURE_FLAGS } from '../src/renderer/src/features/featureFlags.js'
import { levelOf } from '../src/renderer/src/features/tierService.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 答不上来时的「模型 / 能力」话术（2026-10-08 立 · 2026-10-20 改口径）。
 *
 * 用户 2026-10-20 的新要求：**AI 回答里不再出现"升级模型/升级档位"的话语**。
 * 此前的口径是"可以说目前档位回复不了太复杂的问题，需要升级档位"，现在全部移除 ——
 * 能力边界如实交代，但不把用户往升级/换模型上引。
 *
 * 这一组守门测试真正防的是三件容易写错的事：
 *
 *   ① 把"模型还在加载"说成"档位不够" —— 那种情况等两秒就好，说成档位问题是**指错路**；
 *   ② 把 `ai.modelTier.upgradeHint`（原文「…（3B/7B）」）抄进来 —— 兜底回答有一条
 *      既存的硬约束"不许出现阿拉伯数字"（tests/eval.test.js），抄进来就破；
 *   ③ 话术里重新出现"档位 / 升级 / 换更强模型" —— 2026-10-20 起**一律不许**，
 *      这一条由 upgradeTargetName 全组合扫描兜底。
 */

/** 三档各一个代表，外加两个"不该说话"的 */
const STATES = ['noModel', 'failed', 'loading', 'idle', 'ready', 'generating', 'unavailable']

/** 从一句话里抠出「升级到X就能…」点的那一档名（2026-10-20 起任何话术都不该有） */
function upgradeTargetName (text) {
  const m = /升级到(.+?)就能/.exec(text)
  return m ? m[1] : ''
}

describe('档位话术：三种"答不了"说三种话，第四种一个字不说', () => {
  it('模型还在加载 → 只说"等一下"，**不说档位**（这时说档位不够是指错路）', () => {
    for (const s of ['loading', 'idle']) {
      const lines = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: s })
      expect(lines.length, s).toBe(1)
      expect(lines[0]).toContain('还在加载')
      expect(lines[0], `${s} 不该提档位`).not.toContain('档位')
      expect(tierGapKind(s)).toBe('wait')
    }
  })

  it('没装 / 加载失败 → 指路"去设置里下载或启用"（功能性引导，非升级推销）', () => {
    for (const s of ['noModel', 'failed']) {
      const lines = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: s })
      expect(lines.join(''), s).toContain('本地模型还没就绪')
      expect(lines.join(''), s).toContain('本地模型')
      expect(lines.join(''), s).not.toContain('升级')
      expect(lines.join(''), s).not.toContain('档位')
      expect(tierGapKind(s), s).toBe('missing')
    }
  })

  it('模型就绪还是答不了 → 只如实说"没答上来"，**不出现档位/升级/换模型**', () => {
    for (const s of ['ready', 'generating']) {
      const lines = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: s })
      const all = lines.join('')
      expect(all, s).toContain('没答上来')
      expect(all, s).not.toContain('档位')
      expect(all, s).not.toContain('升级')
      expect(all, s).not.toContain('模型')
      expect(all, s).not.toContain('更强')
      expect(all, s).not.toContain('这个问题我暂时还答不了')
      expect(tierGapKind(s), s).toBe('tooHard')
    }
  })

  it('追加的话不重复兜底原文（打包截图看出来的：同一句"答不了"印两遍）', () => {
    for (const c of [{ tierId: 'basic', tierLabel: '基础版', modelState: 'ready' },
      { tierId: 'basic', tierLabel: '基础版', modelState: 'noModel' }]) {
      const all = tierGapLines(c).join('')
      expect(all, String(c.modelState)).not.toContain('这个问题我暂时还答不了')
      // 兜底原文末尾已经有"换个问法试试，或点下面的快捷按钮"，追加上来就是第二遍
      expect(all, String(c.modelState)).not.toContain('换个问法')
    }
  })

  it('网页预览（unavailable）与认不出的状态：一个字都不加', () => {
    for (const s of ['unavailable', '', null, undefined, 'wat']) {
      expect(tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: s }), String(s)).toEqual([])
      expect(tierGapKind(s), String(s)).toBe('')
    }
  })

  it('不传上下文时一个字不加（老调用点不受影响）', () => {
    expect(tierGapLines()).toEqual([])
    expect(tierGapLines({})).toEqual([])
    expect(tierGapLines({ tierId: 'basic' })).toEqual([])
  })

  it('档位中文名缺了也不崩：退回通用"没答上来"，不带档位名', () => {
    const lines = tierGapLines({ tierId: 'basic', modelState: 'ready' })
    expect(lines.join('')).toContain('没答上来')
    expect(lines.join('')).not.toContain('undefined')
    expect(lines.join('')).not.toContain('档位')
  })
})

describe('档位话术：三条硬约束 + 一条新红线', () => {
  const combos = []
  for (const t of TIER_IDS) {
    for (const s of STATES) {
      // '' = 老数据/拿不到档位，其余是两档模型的真实取值
      for (const m of ['', 'plus', 'strong']) {
        combos.push({ tierId: t, tierLabel: TIER_NAMES[t], modelState: s, modelTierId: m })
      }
    }
  }

  it('四个档位 × 七种状态：**一个阿拉伯数字都不许有**（守住 eval.test.js 那条既有判据）', () => {
    for (const c of combos) {
      const lines = tierGapLines(c)
      for (const line of lines) {
        expect(extractNumbers(line), `${c.tierId}/${c.modelState}：${line}`).toEqual([])
      }
    }
  })

  it('只写「档位」，不写「挡位」（全仓的"挡位"都在注释里，是不该扩散的错别字）', () => {
    for (const c of combos) {
      const all = tierGapLines(c).join('')
      expect(all.includes('挡位'), `${c.tierId}/${c.modelState}`).toBe(false)
    }
  })

  it('不说"没权限"，也不再说"升级就能"（2026-10-20 红线）', () => {
    for (const c of combos) {
      const all = tierGapLines(c).join('')
      expect(all, `${c.tierId}/${c.modelState}`).not.toMatch(/无权|没有权限|权限不足|禁止|不支持/)
      expect(all, `${c.tierId}/${c.modelState}`).not.toMatch(/升级|档位|更强/)
    }
  })

  it('任何档位/状态下都不再出现「升级到X就能」（升级目标推导已整体移除）', () => {
    for (const c of combos) {
      const name = upgradeTargetName(tierGapLines(c).join(''))
      expect(name, `${c.tierId}/${c.modelState}/${c.modelTierId}`).toBe('')
    }
    const basicReady = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: 'ready' }).join('')
    expect(basicReady).not.toContain('升级到')
  })

  it('所有档位都不再点名"升级到哪一档"（基础版也不点名了）', () => {
    const named = (tierId) => upgradeTargetName(tierGapLines({ tierId, tierLabel: TIER_NAMES[tierId], modelState: 'ready' }).join(''))
    for (const t of TIER_IDS) {
      expect(named(t), t).toBe('')
    }
    expect(named('trial')).toBe('')
    expect(named('')).toBe('')
  })

  it('不引用 `ai.modelTier.upgradeHint`（那条原文带「3B/7B」，抄进来就破数字闸门）', () => {
    const flag = FEATURE_FLAGS.find(f => f.key === 'ai.modelTier')
    expect(flag, '档位表里没有 ai.modelTier 这条').toBeTruthy()
    expect(flag.upgradeHint, '这条 upgradeHint 的原文变了？那上面的"不许引用"要重新审').toMatch(/\d/)
    for (const c of combos) {
      for (const line of tierGapLines(c)) {
        expect(line).not.toContain(flag.upgradeHint)
      }
    }
  })

  it('源码里不出现 requiredTierFor —— 它对逐档深浅的功能会返回 basic（反向话术）', () => {
    const src = readFileSync(new URL('../src/renderer/src/ai-core/answerBuilders.js', import.meta.url), 'utf8')
    // 只查**代码**：文件里那处 `requiredTierFor` 是注释（"不用它，理由如下"），
    // 留着它是有价值的 —— 它挡住的是下一个人把它"改回去"
    const code = src.split('\n')
      .filter(l => !/^\s*(\*|\/\/|\/\*)/.test(l))
      .join('\n')
    expect(code).not.toContain('requiredTierFor')
    // 升级目标是按档位表**推**出来的：与 featureFlags 的深浅定义同源
    expect(levelOf('basic', 'ai.modelTier')).not.toBe(levelOf('standard', 'ai.modelTier'))
  })
})

describe('答不了时：数据层仍能区分"去下载"与"升级"，但话术不再出现', () => {
  const at = (tierId, modelTierId, modelState = 'ready') =>
    ({ tierId, tierLabel: TIER_NAMES[tierId], modelState, modelTierId })

  it('remedy：装了但装小了 → download（数据层判据保留）', () => {
    expect(tierGapRemedy(at('standard', 'plus'))).toBe('download')
    expect(tierGapRemedy(at('pro', 'plus'))).toBe('download')
    expect(tierGapRemedy(at('flagship', 'plus'))).toBe('download')
    // 2026-11-03 起 smart 才是最大档：装到 strong 仍给"去下载"出口
    expect(tierGapRemedy(at('standard', 'strong'))).toBe('download')
  })

  it('remedy：已经装到最大模型 → 不再给模型下载/升级出口', () => {
    expect(tierGapRemedy(at('standard', 'smart'))).toBe('')
    expect(tierGapRemedy(at('pro', 'smart'))).toBe('')
    expect(tierGapRemedy(at('flagship', 'smart'))).toBe('')
    expect(tierGapRemedy(at('basic', 'smart'))).toBe('upgrade')
  })

  it('remedy：模型档位认不出但授权允许模型 → download', () => {
    for (const v of ['', null, undefined, 'ultra']) {
      expect(tierGapRemedy(at('flagship', v)), String(v)).toBe('download')
    }
    expect(tierGapRemedy({ tierId: 'nope', modelState: 'ready', modelTierId: 'plus' })).toBe('')
  })

  it('remedy：标准版没装模型 → download；基础版 → upgrade；还在加载 → wait', () => {
    expect(tierGapRemedy({ tierId: 'standard', modelState: 'noModel' })).toBe('download')
    expect(tierGapRemedy({ tierId: 'standard', modelState: 'failed' })).toBe('download')
    expect(tierGapRemedy({ tierId: 'basic', modelState: 'noModel' })).toBe('upgrade')
    expect(tierGapRemedy({ tierId: 'basic', modelState: 'loading' })).toBe('wait')
    for (const s of ['unavailable', '', null, undefined, 'wat']) {
      expect(tierGapRemedy({ tierId: 'basic', modelState: s }), String(s)).toBe('')
    }
  })

  it('话术：模型正常答不了 → 不再点名模型档位、不再指向"模型与联网"', () => {
    const all = tierGapLines(at('flagship', 'plus')).join('')
    expect(all).toContain('没答上来')
    expect(all).not.toContain('档位')
    expect(all).not.toContain('升级')
    expect(all).not.toContain('模型与联网')
    expect(all).not.toContain('增强档')
    expect(all).not.toContain('强力档')
    expect(upgradeTargetName(all)).toBe('')
  })

  it('话术不再点名任何模型档位（增强档/强力档都从对话回答里消失）', () => {
    const all = tierGapLines(at('flagship', 'plus')).join('')
    expect(all).not.toContain('增强档')
    expect(all).not.toContain('强力档')
    expect(all).toContain('没答上来')
  })

  it('话术：档位到顶且已是最大模型 → 也只有一句如实的"没答上来"', () => {
    const all = tierGapLines(at('flagship', 'strong')).join('')
    expect(all).toContain('没答上来')
    expect(all).not.toContain('升级')
    expect(all).not.toContain('最强本地模型')
    expect(all).not.toContain('更大的本地模型')
    expect(upgradeTargetName(all)).toBe('')
  })

  it('话术：基础版也不再提升级（他确实没得下，但不把用户往升级上引）', () => {
    const all = tierGapLines(at('basic', 'plus')).join('')
    expect(all).not.toContain('升级到')
    expect(all).not.toContain('档位')
    expect(upgradeTargetName(all)).toBe('')
  })

  it('不传 modelTierId 的老调用点行为一个字没变（兼容），且不含档位话术', () => {
    const withCtx = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: 'ready' })
    const withEmpty = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: 'ready', modelTierId: '' })
    expect(withCtx).toEqual(withEmpty)
    expect(withCtx.join('')).toContain('没答上来')
    expect(withCtx.join('')).not.toContain('档位')
  })
})

describe('接线：这面旗子只有"规则层答不了"那条路会置', () => {
  it('跑题（"今天天气怎么样"）→ tierGap 为真，正文里那句老话仍在', () => {
    const a = answerQuestion('今天天气怎么样', makeStore())
    expect(a.id).toBe('help')
    expect(a.tierGap).toBe(true)
    expect(a.text).toContain('不在本机工作台的数据范围里')
  })

  it('泛问（"我该怎么办"）也算答不了，同样带旗子', () => {
    const a = answerQuestion('我该怎么办', makeStore())
    expect(a.id).toBe('help')
    expect(a.tierGap).toBe(true)
  })

  it('"你说的是哪位学生"的反问**不带**旗子（该说的是"说全名"，不是介绍档位）', () => {
    const store = {
      students: [
        { id: 'a', name: '杨杰', class: '24机械1班', gender: '男' },
        { id: 'b', name: '杨彬', class: '24机械2班', gender: '男' }
      ],
      scores: [], talks: [], tasks: []
    }
    const a = answerQuestion('杨同学最近怎么样', store, {})
    expect(a.id).toBe('help')
    expect(a.clarify).toBe(true)
    expect(a.tierGap).toBeFalsy()
  })

  it('正常答得出来的问法不带旗子（别把"答案"也挂上"我答不了"的出口）', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore())
    expect(a.id).not.toBe('help')
    expect(a.tierGap).toBeFalsy()
  })

  it('helpText() 保留静态说明；动态兜底改由失败引导生成', () => {
    expect(helpText()).toContain('我能直接答')
    expect(answerQuestion('随便说点什么', makeStore()).text).toContain('不在本机工作台的数据范围里')
    expect(buildHelp().tierGap).toBeFalsy()
  })
})
