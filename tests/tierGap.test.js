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
  // **必须把 modelTierId 也扫进来**：新增的"去下载更大的模型"那句（本机装小了那条路）
  // 只在带 modelTierId 时才生成 —— 只扫 tierId × modelState 的话，
  // 下面三条硬约束（不许有数字 / 不许写"挡位" / 不许说没权限）会**正好绕开新文案**，
  // 而它们恰恰是最容易被一句话写破的三条。
  for (const t of TIER_IDS) {
    for (const s of STATES) {
      // '' = 老数据/拿不到档位（走"升级"那句），其余是四档模型里的三种真实取值
      for (const m of ['', 'light', 'plus', 'strong']) {
        combos.push({ tierId: t, tierLabel: TIER_NAMES[t], modelState: s, modelTierId: m })
      }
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

/**
 * 「去下载更大的模型」 vs 「升级档位」——**这是这一组里最贵的一条判据**。
 *
 * 起因是一个真实且很贵的指错路：用户装了轻量档（0.5B），问复杂问题答不了，
 * 界面说"升级到专业版就能下载更大的本地模型" —— 可他手里的档位本来就允许下载
 * 增强档/强力档，缺的只是"没下载"。一句话要么让他白花钱，要么让他以为软件就到这儿了。
 */
describe('答不了时：该"去下载"还是该"升级"', () => {
  const at = (tierId, modelTierId, modelState = 'ready') =>
    ({ tierId, tierLabel: TIER_NAMES[tierId], modelState, modelTierId })

  it('remedy：装了但装小了 → download（不用花钱）', () => {
    // 体验版/旗舰档允许下到强力档，而本机只装了轻量档
    expect(tierGapRemedy(at('flagship', 'light'))).toBe('download')
    expect(tierGapRemedy(at('pro', 'light'))).toBe('download')
    expect(tierGapRemedy(at('flagship', 'plus'))).toBe('download')
    // 标准档的上限是增强档：装了轻量档 → 也还能自己下
    expect(tierGapRemedy(at('standard', 'light'))).toBe('download')
  })

  it('remedy：已经装到这一档的上限 → upgrade（这时才该谈升级）', () => {
    expect(tierGapRemedy(at('standard', 'plus'))).toBe('upgrade')
    expect(tierGapRemedy(at('pro', 'strong'))).toBe('upgrade')
    expect(tierGapRemedy(at('flagship', 'strong'))).toBe('upgrade')
    // 基础版上限就是轻量档：装了轻量档也没得下，只能升级
    expect(tierGapRemedy(at('basic', 'light'))).toBe('upgrade')
  })

  it('remedy：认不出档位 → 一律 upgrade（宁可不点名，也不指错路）', () => {
    for (const v of ['', null, undefined, 'ultra']) {
      expect(tierGapRemedy(at('flagship', v)), String(v)).toBe('upgrade')
    }
    expect(tierGapRemedy({ tierId: 'nope', modelState: 'ready', modelTierId: 'light' })).toBe('upgrade')
  })

  it('remedy：没装模型/加载失败 → download；还在加载 → wait；认不出的状态 → 空', () => {
    expect(tierGapRemedy({ tierId: 'basic', modelState: 'noModel' })).toBe('download')
    expect(tierGapRemedy({ tierId: 'basic', modelState: 'failed' })).toBe('download')
    expect(tierGapRemedy({ tierId: 'basic', modelState: 'loading' })).toBe('wait')
    for (const s of ['unavailable', '', null, undefined, 'wat']) {
      expect(tierGapRemedy({ tierId: 'basic', modelState: s }), String(s)).toBe('')
    }
  })

  it('话术：装小了那句点的是「模型与联网」，而且**不提升级**', () => {
    const all = tierGapLines(at('flagship', 'light')).join('')
    expect(all).toContain('「轻量档」')
    expect(all).toContain('模型与联网')
    expect(all).toContain('「增强档」')
    expect(all).toContain('「强力档」')
    // 下载这条路与"升级"无关：出现「升级到…就能」会让界面把用户引到付费页
    expect(all).not.toContain('升级')
    expect(upgradeTargetName(all)).toBe('')
  })

  it('话术：只差一档时只点那一档（装了增强档就只提强力档）', () => {
    const lines = tierGapLines(at('flagship', 'plus'))
    const all = lines.join('')
    // 第一句里出现「增强档」是**对的**（在说"你现在装的是它"），
    // 要验的是**第二句给的可下载清单**：只该有强力档。
    const downloadLine = lines.find(l => l.includes('模型与联网'))
    expect(downloadLine, '没有"去下载"那句').toBeTruthy()
    expect(downloadLine).toContain('「强力档」')
    expect(downloadLine).not.toContain('「增强档」')
    expect(all).toContain('「增强档」')
  })

  it('话术：档位到顶且已是最大模型 → **不许再说"升级就能下载更大的模型"**', () => {
    const all = tierGapLines(at('flagship', 'strong')).join('')
    expect(all).toContain('回复不了')
    expect(all).toContain('最强本地模型')
    expect(all).not.toContain('更大的本地模型')
    expect(upgradeTargetName(all)).toBe('')
  })

  it('话术：基础版装了轻量档 → 仍然说"升级"（他确实没得下）', () => {
    const all = tierGapLines(at('basic', 'light')).join('')
    expect(all).toContain('升级到')
    expect(upgradeTargetName(all)).toBe(TIER_NAMES.standard)
  })

  it('不传 modelTierId 的老调用点行为一个字没变（兼容）', () => {
    const withCtx = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: 'ready' })
    const withEmpty = tierGapLines({ tierId: 'basic', tierLabel: '基础版', modelState: 'ready', modelTierId: '' })
    expect(withCtx).toEqual(withEmpty)
    expect(withCtx.join('')).toContain('当前档位（基础版）')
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
