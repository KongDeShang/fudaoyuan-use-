import { describe, it, expect, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useTierStore } from '../src/renderer/src/features/tierStore'

/**
 * 1.2 试用钩子单测。
 * 覆盖验收点：生命周期（首启/到期/提前结束）、防刷（换机不继承）、
 * 时间防护（回拨/快进）、转正（激活即关试用）、浏览器模式降级。
 */
const DAY = 86400000

function setupLocalStorage(seed) {
  const ls = {}
  if (seed) Object.assign(ls, seed)
  global.localStorage = {
    getItem: (k) => (k in ls ? ls[k] : null),
    setItem: (k, v) => { ls[k] = String(v) },
    removeItem: (k) => { delete ls[k] }
  }
  return ls
}

function freshStore(seed, electronAPI) {
  setupLocalStorage(seed)
  // tierStore 通过 window.electronAPI 拿主进程通道；node 测试环境需要 window 桩
  global.window = { electronAPI }
  setActivePinia(createPinia())
  return useTierStore()
}

/** 造一个指定到期天数的试用记录 JSON */
function seedTrial({ endInDays, deviceId = 'dev-A', maxSeen = null, startAt = null }) {
  const now = Date.now()
  return {
    'edu-workbench:trial': JSON.stringify({
      startAt: startAt || new Date(now).toISOString(),
      endAt: new Date(now + endInDays * DAY).toISOString(),
      used: true,
      everStartedAt: new Date(now).toISOString(),
      maxSeenTime: maxSeen == null ? now : maxSeen,
      deviceId
    })
  }
}

describe('试用钩子（1.2）', () => {
  it('首启：无试用记录 → 创建 30 天标准版试用', () => {
    const s = freshStore()
    s.ensureTrial('dev-A')
    expect(s.trial).toBe(true)
    expect(s.trialDaysLeft).toBe(30)
    expect(s.trialInfo.used).toBe(true)
    expect(s.trialInfo.everStartedAt).toBeTruthy()
    expect(s.trialInfo.deviceId).toBe('dev-A')
  })

  it('浏览器模式（无主进程）：占位指纹照常发 30 天试用', async () => {
    const s = freshStore()
    const r = await s.refreshLicense()
    expect(s.trial).toBe(true)
    expect(r.daysLeft).toBe(30)
    expect(s.trialInfo.deviceId).toBe('local-browser')
  })

  it('已有记录且同设备：沿用原记录，不重复发（startAt 不变）', () => {
    const s = freshStore(seedTrial({ endInDays: 20, deviceId: 'dev-A' }))
    const before = s.trialInfo.startAt
    s.ensureTrial('dev-A')
    expect(s.trialInfo.startAt).toBe(before)
    expect(s.trialDaysLeft).toBe(20)
  })

  it('换机（指纹不一致且本地 used）：不继承试用，也不重新发', () => {
    const s = freshStore(seedTrial({ endInDays: 20, deviceId: 'dev-A' }))
    s.ensureTrial('dev-B')
    expect(s.trial).toBe(false)
    expect(s.trialInfo.expired).toBe(true)
    // 再次启动仍然是过期态，不会因为换机拿到新 30 天
    expect(s.trialDaysLeft).toBe(0)
  })

  it('到期回落：档位回基础版、标 expired、数据零触碰', () => {
    const s = freshStore(seedTrial({ endInDays: -1, deviceId: 'dev-A' }))
    const r = s.checkTrialNow()
    expect(r.expired).toBe(true)
    expect(r.notice).toBe('expired-today')
    expect(s.trial).toBe(false)
    expect(s.tier).toBe('basic')
    // used 历史保留（防再开）
    expect(s.trialInfo.used).toBe(true)
  })

  it('时间回拨：判过期用 maxSeenTime，回拨不能续命', () => {
    // maxSeenTime 在 2 天后（用户把系统时间调回去），endAt 在 1 天后
    const now = Date.now()
    const s = freshStore({
      'edu-workbench:trial': JSON.stringify({
        startAt: new Date(now).toISOString(),
        endAt: new Date(now + 1 * DAY).toISOString(),
        used: true,
        everStartedAt: new Date(now).toISOString(),
        maxSeenTime: now + 2 * DAY,
        deviceId: 'dev-A'
      })
    })
    const r = s.checkTrialNow()
    expect(r.expired).toBe(true)
    expect(s.trial).toBe(false)
  })

  it('快进超 endAt：直接回落（不等"到期当天"再判定）', () => {
    const s = freshStore(seedTrial({ endInDays: -40, deviceId: 'dev-A' }))
    const r = s.checkTrialNow()
    expect(r.expired).toBe(true)
    expect(r.notice).toBe('expired-today')
    expect(s.tier).toBe('basic')
  })

  it('节点提醒：剩 7 / 3 / 1 天分别给 notice', () => {
    for (const [left, notice] of [[7, 'left-7'], [3, 'left-3'], [1, 'left-1']]) {
      const s = freshStore(seedTrial({ endInDays: left, deviceId: 'dev-A' }))
      const r = s.checkTrialNow()
      expect(r.notice).toBe(notice)
      expect(r.daysLeft).toBe(left)
    }
  })

  it('普通日子不打扰：剩 15 天无 notice', () => {
    const s = freshStore(seedTrial({ endInDays: 15, deviceId: 'dev-A' }))
    const r = s.checkTrialNow()
    expect(r.notice).toBeNull()
    expect(r.expired).toBe(false)
  })

  it('提前结束试用：二次确认后 endTrial → 回落基础版，历史 used 保留', () => {
    const s = freshStore(seedTrial({ endInDays: 20, deviceId: 'dev-A' }))
    expect(s.endTrial()).toBe(true)
    expect(s.trial).toBe(false)
    expect(s.tier).toBe('basic')
    expect(s.trialInfo.used).toBe(true)
    expect(s.trialInfo.expired).toBe(true)
  })

  it('setTrial(false) 兼容旧调用 = 结束试用', () => {
    const s = freshStore(seedTrial({ endInDays: 20, deviceId: 'dev-A' }))
    s.setTrial(false)
    expect(s.trial).toBe(false)
  })

  it('转正：激活成功 → 关试用、isPaid=true、档位 = 授权档位', async () => {
    const api = {
      license: {
        status: vi.fn().mockResolvedValue({ activated: true, tier: 'pro', licenseInfo: { lic: 'EW-TEST', exp: '2027-01-01' } }),
        activate: vi.fn().mockResolvedValue({ ok: true, activated: true, tier: 'pro', licenseInfo: { lic: 'EW-TEST', exp: '2027-01-01' } }),
        device: vi.fn().mockResolvedValue({ ok: true, fingerprint: 'dev-A' })
      }
    }
    const s = freshStore(seedTrial({ endInDays: 20, deviceId: 'dev-A' }), api)
    const r = await s.activate('FAKE-CODE')
    expect(r.ok).toBe(true)
    expect(s.activated).toBe(true)
    expect(s.isPaid).toBe(true)
    expect(s.trial).toBe(false)
    expect(s.trialInfo.expired).toBe(true) // 转正后剩余天数作废，历史 used 保留
    expect(s.tier).toBe('pro')
  })

  it('已激活（isPaid）状态下再检查：不再进入到期判定', () => {
    const s = freshStore(seedTrial({ endInDays: 20, deviceId: 'dev-A' }))
    s.setLicense({ ok: true, tier: 'standard', lic: 'EW-TEST' })
    expect(s.isPaid).toBe(true)
    const r = s.checkTrialNow()
    expect(r.notice).toBeNull()
    expect(s.trial).toBe(false)
    expect(s.effectiveTier).toBe('standard')
  })
})
