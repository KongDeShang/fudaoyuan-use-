import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  checkModelAccess, effectiveTier, MODEL_REQUIRES, UNACTIVATED_TIER
} from '../src/main/llm/modelAccess.js'

/**
 * 本地模型的档位闸门（评审 0.8）。
 *
 * 这条闸门存在的唯一理由：渲染层的档位是 localStorage 里的偏好值，devtools 改一下
 * 就能下强力档。判据必须来自主进程验过签的 license.json。
 *
 * 两条最容易做错的判据：
 *   · **未激活时不能相信 license.tier** —— 那字段手改得动，只认 activated；
 *   · 未激活要给到**体验版额度**（flagship，与渲染层 TRIAL_TIER 逐字一致），
 *     否则试用用户会被自己的闸门挡住 —— 而体验版必须能下到 8B，
 *     否则用户判断不了"这套 AI 值不值得买"。
 *
 * ⚠️ 由此产生一条**如实记下的产品取舍**：未激活 = 旗舰额度 ⇒ 试用过期却从未激活的
 * 机器，仍然能下载强力档（试用记录在渲染层，主进程看不到）。这是"开放 8B"的
 * 必然代价，钉死它需要把试用记录搬进主进程。下面那组用例把**现在实际成立的性质**
 * 钉住（不依赖文件里的 tier 字段），而不是钉一条已经不再成立的老承诺。
 */

const LICENSE = (tier, activated = true) => ({ tier, activated })

describe('已激活：按授权档位卡', () => {
  it('基础版：只放行 0.5B', () => {
    expect(checkModelAccess('light', LICENSE('basic')).ok).toBe(true)
    expect(checkModelAccess('plus', LICENSE('basic')).ok).toBe(false)
    expect(checkModelAccess('strong', LICENSE('basic')).ok).toBe(false)
  })

  it('标准版：放行 0.5B 与 3B，挡 7B', () => {
    expect(checkModelAccess('light', LICENSE('standard')).ok).toBe(true)
    expect(checkModelAccess('plus', LICENSE('standard')).ok).toBe(true)
    expect(checkModelAccess('strong', LICENSE('standard')).ok).toBe(false)
  })

  it('专业版及以上：7B 放行', () => {
    for (const t of ['pro', 'team', 'flagship']) {
      expect(checkModelAccess('strong', LICENSE(t)).ok, t).toBe(true)
    }
  })

  it('被拒时给出可展示的话与所需档位', () => {
    const r = checkModelAccess('strong', LICENSE('basic'))
    expect(r.ok).toBe(false)
    expect(r.requires).toBe('pro')
    expect(r.error).toContain('专业版')
    expect(r.error).toContain('基础版')
  })
})

describe('未激活：按体验版额度，且**完全不看** license.tier', () => {
  it('未激活 = 体验版额度（flagship）：三个档位都放行 —— 体验版开放 8B', () => {
    const notActivated = { activated: false, tier: 'basic' }
    expect(UNACTIVATED_TIER).toBe('flagship')
    expect(checkModelAccess('light', notActivated).ok).toBe(true)
    expect(checkModelAccess('plus', notActivated).ok).toBe(true)
    expect(checkModelAccess('strong', notActivated).ok).toBe(true)
  })

  it('**未激活时文件里写什么都没用**：写 pro 不多给、写 basic 不少给', () => {
    // 这条守的是"不相信手改字段"这个性质。UNACTIVATED_TIER 是 flagship 之后，
    // "不许越级"那半句已经不成立（产品要开放 8B），但"字段说了不算"这半句
    // 仍然是这条闸门的全部意义 —— 所以这里改验**两种改写都无效**。
    expect(effectiveTier({ activated: false, tier: 'pro' })).toBe(UNACTIVATED_TIER)
    expect(effectiveTier({ activated: false, tier: 'basic' })).toBe(UNACTIVATED_TIER)
    expect(effectiveTier({ activated: false, tier: 'flagship' })).toBe(UNACTIVATED_TIER)
  })

  it('状态整个拿不到（null/undefined/空对象）→ 同样按未激活额度', () => {
    for (const v of [null, undefined, {}, { activated: 'true', tier: 'basic' }]) {
      expect(effectiveTier(v), JSON.stringify(v)).toBe(UNACTIVATED_TIER)
    }
  })

  it('真正的付费闸门仍在**已激活**那一侧：标准版授权下不了强力档', () => {
    // 未激活被放开了，不等于闸门失效 —— 它现在拦的是"激活了但档位不够"。
    expect(checkModelAccess('strong', LICENSE('standard')).ok).toBe(false)
    expect(checkModelAccess('strong', LICENSE('pro')).ok).toBe(true)
  })
})

describe('边界', () => {
  it('认不出的模型 id 一律放行 —— 那不是这条闸门的事（下载侧会报未知档位）', () => {
    expect(checkModelAccess('ultra', LICENSE('basic')).ok).toBe(true)
    expect(checkModelAccess('', LICENSE('basic')).ok).toBe(true)
    expect(checkModelAccess(undefined, LICENSE('basic')).ok).toBe(true)
  })

  it('要求表与开关表同口径：light=basic / plus=standard / strong=pro', () => {
    expect(MODEL_REQUIRES).toEqual({ light: 'basic', plus: 'standard', strong: 'pro' })
  })
})

describe('接线：闸门必须真的挂在 models:download 上', () => {
  const manager = readFileSync(new URL('../src/main/llm/modelManager.js', import.meta.url), 'utf8')
  const index = readFileSync(new URL('../src/main/index.js', import.meta.url), 'utf8')

  it('modelManager 导入并调用了 checkModelAccess', () => {
    expect(manager).toContain("require('./modelAccess')")
    expect(manager).toContain('checkModelAccess(id, license')
  })

  it('modelManager 的下载处理器接受 getLicenseStatus（否则闸门没有判据）', () => {
    expect(manager).toContain('getLicenseStatus')
  })

  it('index.js 把主进程的 licenseStatus 注入进去（写错了闸门就空转）', () => {
    expect(index).toContain("require('./license')")
    expect(index).toContain('getLicenseStatus: () => licenseStatus(')
  })
})
