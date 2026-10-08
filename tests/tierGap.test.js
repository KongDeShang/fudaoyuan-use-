import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  tierGapLines, tierGapKind, buildHelp
} from '../src/renderer/src/utils/ai/answerBuilders.js'
import { answerQuestion, helpText } from '../src/renderer/src/utils/ai/answer.js'
import { extractNumbers } from '../src/renderer/src/utils/ai/narrateValidators.js'
import { TIER_IDS, TIER_NAMES, FEATURE_FLAGS } from '../src/renderer/src/features/featureFlags.js'
import { levelOf } from '../src/renderer/src/features/tierService.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 答不上来时的「档位」话术（2026-10-08 · 用户口径）。
 *
 * 用户的原话是"回答不了的问题，可以说目前档位回复不了太复杂的问题，需要升级档位"。
 * 落到代码里，真正会出错的地方**不是"话好不好听"，而是三件很容易写错的事**：
 *
 *   ① 把"模型还在加载"也说成"档位不够" —— 那种情况等两秒就好，说成档位问题是**指错路**；
 *   ② 把 `ai.modelTier.upgradeHint`（原文「…（3B/7B）」）抄进来 —— 兜底回答有一条
 *      既存的硬约束"不许出现阿拉伯数字"（tests/eval.test.js），抄进来就破；
 *   ③ 用 `requiredTierFor('ai.modelTier')` 算升级目标 —— 它对"逐档深浅"的功能会返回
 *      'basic'，拼出来是「升级到**基础版**」这种反向话术。
 *
 * 这三件事**现有测试一条都抓不到**（老用例调 answerQuestion 时不传档位，
 * 这段文案压根不生成），所以这一组守门测试是它们唯一的防线。
 */

/** 三档各一个代表，外加两个"不该说话"的 */
const STATES = ['noModel', 'failed', 'loading', 'idle', 'ready', 'generating', 'unavailable']

/** 从一句话里抠出「升级到X就能…」点的那一档名 */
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

  it('没装 / 加载失败 → 指路"去设置里下载或启用"，顺带提档位', () => {
    for (const s of ['noModel', 'failed']) {
      const lines = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: s })
      expect(lines.join(''), s).toContain('本地模型还没就绪')
      expect(lines.join(''), s).toContain('本地模型')
      expect(tierGapKind(s), s).toBe('missing')
    }
  })

  it('模型就绪还是答不了 → 那才是"太复杂，当前档位回复不了"', () => {
    for (const s of ['ready', 'generating']) {
      const lines = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: s })
      const all = lines.join('')
      // 「还答不了」这句由兜底原文出（这也是上面那条 assertion 存在的本意），
      // **追加的这两行不再重复它** —— 打包截图里同一段话印了两遍，像出了故障。
      // 所以这里改验"追加的是哪句话"，而不要求它重复兜底第一行的措辞。
      expect(all, s).toContain('回复不了')
      expect(all, s).toContain('当前档位（基础版）')
      expect(all, s).toContain('档位')
      expect(all, s).toContain('升级到')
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

  it('档位中文名缺了也不崩：退回"当前档位"这个不带名字的说法', () => {
    const lines = tierGapLines({ tierId: 'basic', modelState: 'ready' })
    expect(lines.join('')).toContain('当前档位回复不了')
    expect(lines.join('')).not.toContain('undefined')
  })
})

describe('档位话术：三条硬约束', () => {
  const combos = []
  for (const t of TIER_IDS) {
    for (const s of STATES) {
      combos.push({ tierId: t, tierLabel: TIER_NAMES[t], modelState: s })
    }
  }

  it('五个档位 × 七种状态：**一个阿拉伯数字都不许有**（守住 eval.test.js 那条既有判据）', () => {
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

  it('不说"没权限"，只说"升级就能"（与 featureFlags 各条 upgradeHint 同口径）', () => {
    for (const c of combos) {
      const all = tierGapLines(c).join('')
      expect(all, `${c.tierId}/${c.modelState}`).not.toMatch(/无权|没有权限|权限不足|禁止|不支持/)
    }
  })

  it('升级目标永远是**比当前更高的档**，绝不出现「升级到基础版」', () => {
    const bad = []
    for (const c of combos) {
      const name = upgradeTargetName(tierGapLines(c).join(''))
      if (!name) continue
      const to = TIER_IDS.findIndex(id => TIER_NAMES[id] === name)
      const from = TIER_IDS.indexOf(c.tierId)
      if (to <= from) bad.push(`${c.tierId} → ${name}`)
    }
    expect(bad).toEqual([])
    // 基础版点名的就是标准版；已到顶/认不出的档位不点名（宁可不点名，也不点错）
    const basicReady = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: 'ready' }).join('')
    expect(basicReady).toContain(`升级到${TIER_NAMES.standard}`)
    expect(basicReady).not.toContain(`升级到${TIER_NAMES.basic}`)
  })

  it('每一档能往上走时都必须点名（2026-10-08 打包实测：标准版那一档只会说"升级档位后"）', () => {
    // 这条是**打包 exe 探针逼出来的**：真机上试用期整期都是标准版，
    // 而当时的推导从基础版那一头开始找"级别不同的档"，标准版撞上基础版后
    // 被"下标必须更大"否掉 —— 于是最常见的那一档只印一句不点名的话。
    // 单测当时只验了基础版，正好绕开。这里逐档钉死"该点名的点名、到顶的不点名"。
    const named = (tierId) => upgradeTargetName(tierGapLines({ tierId, tierLabel: TIER_NAMES[tierId], modelState: 'ready' }).join(''))
    expect(named('basic')).toBe(TIER_NAMES.standard)
    expect(named('standard')).toBe(TIER_NAMES.pro)
    // 专业版往上：团队版/旗舰版同级别（都不限），没有"更大的模型"这回事 → 不点名
    expect(named('pro')).toBe('')
    expect(named('team')).toBe('')
    expect(named('flagship')).toBe('')
    // 认不出的档位 id 也不猜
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
    const src = readFileSync(new URL('../src/renderer/src/utils/ai/answerBuilders.js', import.meta.url), 'utf8')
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

describe('接线：这面旗子只有"规则层答不了"那条路会置', () => {
  it('跑题（"今天天气怎么样"）→ tierGap 为真，正文里那句老话仍在', () => {
    const a = answerQuestion('今天天气怎么样', makeStore())
    expect(a.id).toBe('help')
    expect(a.tierGap).toBe(true)
    expect(a.text).toContain('还答不了')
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

  it('helpText() 与兜底回答仍然一字不差（档位话术是**接线时**追加的，不在规则层）', () => {
    expect(helpText()).toBe(answerQuestion('随便说点什么', makeStore()).text)
    expect(buildHelp().tierGap).toBeFalsy()
  })
})
