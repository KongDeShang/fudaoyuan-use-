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
 *   · 未激活时只有试用仍有效才给标准版额度（与渲染层 TRIAL_TIER 一致），
 *     否则回落基础版 —— 既不挡住试用用户，也不让过期试用继续下载 8B。
 */

const LICENSE = (tier, activated = true) => ({ tier, activated })

describe('已激活：按授权档位卡', () => {
  it('基础版：只放行 0.5B', () => {
    expect(checkModelAccess('light', LICENSE('basic')).ok).toBe(true)
    expect(checkModelAccess('plus', LICENSE('basic')).ok).toBe(false)
    expect(checkModelAccess('strong', LICENSE('basic')).ok).toBe(false)
  })

  it('标准版：4B/8B 都放行', () => {
    expect(checkModelAccess('light', LICENSE('standard')).ok).toBe(true)
    expect(checkModelAccess('plus', LICENSE('standard')).ok).toBe(true)
    expect(checkModelAccess('strong', LICENSE('standard')).ok).toBe(true)
  })

  it('专业版及以上：7B 放行', () => {
    for (const t of ['pro', 'flagship']) {
      expect(checkModelAccess('strong', LICENSE(t)).ok, t).toBe(true)
    }
  })

  it('被拒时给出可展示的话与所需档位', () => {
    const r = checkModelAccess('strong', LICENSE('basic'))
    expect(r.ok).toBe(false)
    expect(r.requires).toBe('standard')
    expect(r.error).toContain('标准版')
    expect(r.error).toContain('基础版')
  })
})

describe('未激活：按体验版额度，且**完全不看** license.tier', () => {
  it('未激活 + 试用有效 = 标准版额度：4B/8B 放行', () => {
    const notActivated = { activated: false, trialActive: true, tier: 'basic' }
    expect(UNACTIVATED_TIER).toBe('standard')
    expect(checkModelAccess('light', notActivated).ok).toBe(true)
    expect(checkModelAccess('plus', notActivated).ok).toBe(true)
    expect(checkModelAccess('strong', notActivated).ok).toBe(true)
  })

  it('**未激活时文件里写什么都没用**：试用有效时统一按标准版额度', () => {
    // 这条守的是"不相信手改字段"这个性质。UNACTIVATED_TIER 是 standard 之后，
    // "不许越级"那半句已经不成立（产品要开放 8B），但"字段说了不算"这半句
    // 仍然是这条闸门的全部意义 —— 所以这里改验**两种改写都无效**。
    expect(effectiveTier({ activated: false, trialActive: true, tier: 'pro' })).toBe(UNACTIVATED_TIER)
    expect(effectiveTier({ activated: false, trialActive: true, tier: 'basic' })).toBe(UNACTIVATED_TIER)
    expect(effectiveTier({ activated: false, trialActive: true, tier: 'flagship' })).toBe(UNACTIVATED_TIER)
  })

  it('状态拿不到或试用未开启 → 回基础版额度', () => {
    for (const v of [null, undefined, {}, { activated: 'true', tier: 'basic' }]) {
      expect(effectiveTier(v), JSON.stringify(v)).toBe('basic')
    }
  })

  it('真正的付费闸门仍在：基础版下不了强力档，标准版可以', () => {
    expect(checkModelAccess('strong', LICENSE('basic')).ok).toBe(false)
    expect(checkModelAccess('strong', LICENSE('standard')).ok).toBe(true)
  })
})

describe('边界', () => {
  it('认不出的模型 id 一律放行 —— 那不是这条闸门的事（下载侧会报未知档位）', () => {
    expect(checkModelAccess('ultra', LICENSE('basic')).ok).toBe(true)
    expect(checkModelAccess('', LICENSE('basic')).ok).toBe(true)
    expect(checkModelAccess(undefined, LICENSE('basic')).ok).toBe(true)
  })

  it('要求表与开关表同口径：light=basic / plus=standard / strong=standard', () => {
    expect(MODEL_REQUIRES).toEqual({ light: 'basic', plus: 'standard', strong: 'standard' })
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
