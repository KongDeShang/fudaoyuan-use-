import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  checkModelAccess, effectiveTier, MODEL_REQUIRES, UNACTIVATED_TIER
} from '../src/main/llm/modelAccess.js'

/**
 * 本地模型的档位闸门（评审 0.8）。
 *
 * 这条闸门存在的唯一理由：渲染层的档位是 localStorage 里的偏好值，devtools 改一下
 * 就能下 7B。判据必须来自主进程验过签的 license.json。
 *
 * 两条最容易做错的判据：
 *   · **未激活时不能相信 license.tier** —— 那字段手改得动，只认 activated；
 *   · 未激活要给到试用额度（standard），否则试用用户被自己的闸门挡住。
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

describe('未激活：按试用额度，且不相信 license.tier', () => {
  it('未激活 = 试用额度（standard）：0.5B/3B 放行，7B 挡住', () => {
    const notActivated = { activated: false, tier: 'basic' }
    expect(checkModelAccess('light', notActivated).ok).toBe(true)
    expect(checkModelAccess('plus', notActivated).ok).toBe(true)
    expect(checkModelAccess('strong', notActivated).ok).toBe(false)
  })

  it('**未激活时哪怕 license.json 里写着 pro，也不给 7B**（那字段手改得动）', () => {
    const tampered = { activated: false, tier: 'pro' }
    expect(effectiveTier(tampered)).toBe(UNACTIVATED_TIER)
    expect(checkModelAccess('strong', tampered).ok).toBe(false)
  })

  it('状态整个拿不到（null/undefined/空对象）也不能放行 7B', () => {
    for (const v of [null, undefined, {}, { activated: 'true', tier: 'pro' }]) {
      expect(checkModelAccess('strong', v).ok, JSON.stringify(v)).toBe(false)
    }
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
