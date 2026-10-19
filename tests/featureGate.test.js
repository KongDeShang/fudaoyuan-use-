import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

/**
 * 门控的三块**行为**：档位状态、路由守卫、升级提示的 24 小时节流。
 *
 * 这一层的每一块都对应界面上一种具体样子，用例名就按那个样子写：
 *   · 默认状态下**没有一个功能消失**（批次 0 的硬约束是"不改变任何功能行为"）；
 *   · 直接敲 hash 进不去的页面会被拦下来、且拦的时候说得出是哪一档的事；
 *   · 同一个功能 24 小时内只打扰一次 —— 反复弹同一个框只会训练用户闭眼点确定。
 */

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: {
    alert: vi.fn(() => Promise.resolve()),
    confirm: vi.fn(() => Promise.resolve())
  }
}))

import { useTierStore } from '../src/renderer/src/features/tierStore'
import { featureGuardDecision } from '../src/renderer/src/features/routeGuard'
import {
  shouldPrompt, markPrompted, clearPrompted, promptUpgrade, UPGRADE_PROMPT_MS
} from '../src/renderer/src/features/upgradeGuide'
import { ElMessageBox } from 'element-plus'

/** 一份够用的 localStorage 替身（node 环境没有） */
function fakeStorage() {
  const map = new Map()
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    _size: () => map.size
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('档位状态', () => {
  it('体验版（30 天试用）给旗舰版全开 —— 含强力档 8B 与专业档能力', () => {
    const store = useTierStore()
    expect(store.trial).toBe(true)
    expect(store.effectiveTier).toBe('flagship')
    expect(store.tierLabel).toBe('旗舰版')
    expect(store.can('ai.precisionJump')).toBe(true)
    expect(store.can('ai.advancedQuery')).toBe(true)
    // 体验版全开：连专业版能力也在试用范围内
    expect(store.can('sync.lan')).toBe(true)
    // 「自然语言改数据」是 pro 档能力。标准版试用时它在**整段试用期里失效**
    // （用户拿得到确认卡，一点「确认」就报"升级到专业版"）—— 旗舰版把这一处断裂消掉
    expect(store.can('ai.nlWrite')).toBe(true)
    // 模型档位上限：unlimited ⇒ 强力档（8B）可下载，这正是"体验版开放 8B"的判据
    expect(store.levelOf('ai.modelTier')).toBe('unlimited')
    expect(store.check('ai.advancedQuery').ok).toBe(true)
  })

  it('关掉试用 = 落回已购档位（不是把 tier 改掉再改回来）', () => {
    const store = useTierStore()
    store.setTrial(false)
    expect(store.effectiveTier).toBe('basic')
    expect(store.tierLabel).toBe('基础版')
    expect(store.can('ai.precisionJump')).toBe(false)
    // 基础版仍然是个完整工具
    expect(store.can('logs.audit')).toBe(true)
    expect(store.levelOf('logs.audit')).toBe('basic')
    // 提前结束后不可再开试用（1.2 防刷：endTrial 标 expired，不复活）
    store.setTrial(true)
    expect(store.effectiveTier).toBe('basic')
  })

  it('setTier 认得出合法档位、挡得住乱写的，并落盘', () => {
    const storage = fakeStorage()
    globalThis.localStorage = storage
    try {
      const store = useTierStore()
      expect(store.setTier('pro')).toBe(true)
      expect(store.tier).toBe('pro')
      expect(storage.getItem('edu-workbench:tier')).toBe('pro')
      expect(store.setTier('免费')).toBe(false)
      expect(store.tier).toBe('pro')
    } finally {
      delete globalThis.localStorage
    }
  })

  it('旧本地档位 team 读取时归一化为 pro', () => {
    const storage = fakeStorage()
    storage.setItem('edu-workbench:tier', 'team')
    globalThis.localStorage = storage
    try {
      setActivePinia(createPinia())
      const store = useTierStore()
      expect(store.tier).toBe('pro')
    } finally {
      delete globalThis.localStorage
    }
  })

  it('授权信息喂进来就切档位（B1 验签后由主进程调这一脚）', () => {
    const store = useTierStore()
    store.setLicense({ ok: true, tier: 'pro' })
    store.setTrial(false)
    expect(store.activated).toBe(true)
    expect(store.effectiveTier).toBe('pro')
    store.setLicense(null)
    expect(store.activated).toBe(false)
  })
})

describe('路由守卫', () => {
  it('没挂 featureFlag 的路由一律放行（批次 0 全部路由都是这种）', () => {
    const check = key => useTierStore().check(key)
    expect(featureGuardDecision({ meta: {} }, check).allow).toBe(true)
    expect(featureGuardDecision({}, check).allow).toBe(true)
  })

  it('试用期里挂了标准版开关也放行', () => {
    const store = useTierStore()
    const d = featureGuardDecision({ meta: { featureFlag: 'ai.htmlReport' } }, k => store.check(k))
    expect(d.allow).toBe(true)
  })

  it('基础版直接敲 hash 进不去，拦下来说得清是哪一档的事、去哪', () => {
    const store = useTierStore()
    store.setTrial(false)
    store.setTier('basic')
    const d = featureGuardDecision({ meta: { featureFlag: 'student.profile' } }, k => store.check(k))
    expect(d.allow).toBe(false)
    expect(d.key).toBe('student.profile')
    expect(d.requiredTierName).toBe('标准版')
    expect(d.redirect).toBe('/home')
  })
})

describe('升级提示：24 小时只打扰一次', () => {
  it('第一次提示，记下之后 24 小时内不再提示', () => {
    const storage = fakeStorage()
    const t0 = 1_700_000_000_000
    expect(shouldPrompt('ai.precisionJump', t0, storage)).toBe(true)
    markPrompted('ai.precisionJump', t0, storage)
    expect(shouldPrompt('ai.precisionJump', t0 + 60 * 1000, storage)).toBe(false)
    expect(shouldPrompt('ai.precisionJump', t0 + UPGRADE_PROMPT_MS - 1, storage)).toBe(false)
    // 差一分钟就该放行 —— 边界用 >=，刚好满 24 小时算新的一天
    expect(shouldPrompt('ai.precisionJump', t0 + UPGRADE_PROMPT_MS, storage)).toBe(true)
  })

  it('节流按功能各算各的（提过 A 不该把 B 一起噤声）', () => {
    const storage = fakeStorage()
    const t0 = 1_700_000_000_000
    markPrompted('ai.precisionJump', t0, storage)
    expect(shouldPrompt('student.profile', t0, storage)).toBe(true)
  })

  it('存不下（隐私模式）时宁可不节流，也不要永远不提示', () => {
    expect(shouldPrompt('ai.precisionJump', 0, null)).toBe(true)
    expect(() => markPrompted('ai.precisionJump', 0, null)).not.toThrow()
  })

  it('clearPrompted 之后可以再提示（"我已升级"或用户主动去看）', () => {
    const storage = fakeStorage()
    const t0 = 1_700_000_000_000
    markPrompted('ai.precisionJump', t0, storage)
    clearPrompted('ai.precisionJump', storage)
    expect(shouldPrompt('ai.precisionJump', t0 + 1000, storage)).toBe(true)
  })

  it('已经有的功能不弹；没有的弹，并且讲的是"升级"不是"没权限"', async () => {
    const store = useTierStore()
    store.setTrial(false)
    store.setTier('basic')
    expect(await promptUpgrade('logs.audit')).toBe(false) // 基础版就有
    expect(ElMessageBox.alert).not.toHaveBeenCalled()

    expect(await promptUpgrade('ai.precisionJump')).toBe(true)
    expect(ElMessageBox.alert).toHaveBeenCalledTimes(1)
    const [body, title] = ElMessageBox.alert.mock.calls[0]
    expect(title).toBe('升级到标准版')
    expect(body).toContain('精准跳转')
    expect(body).not.toMatch(/无权|没有权限|权限不足/)
  })

  it('24 小时内第二次调用不弹', async () => {
    const storage = fakeStorage()
    globalThis.localStorage = storage
    try {
      const store = useTierStore()
      store.setTrial(false)
      store.setTier('basic')
      expect(await promptUpgrade('ai.precisionJump')).toBe(true)
      expect(await promptUpgrade('ai.precisionJump')).toBe(false)
      expect(ElMessageBox.alert).toHaveBeenCalledTimes(1)
    } finally {
      delete globalThis.localStorage
    }
  })

  it('还没有升级入口时只给一个「知道了」，不摆按下去没反应的按钮', async () => {
    const store = useTierStore()
    store.setTrial(false)
    store.setTier('basic')
    await promptUpgrade('ai.precisionJump', { force: true })
    const opts = ElMessageBox.alert.mock.calls[0][2]
    expect(opts.confirmButtonText).toBe('知道了')
    expect(ElMessageBox.confirm).not.toHaveBeenCalled()

    // 有了入口（B1 之后）才长出第二个按钮
    const onUpgrade = vi.fn()
    await promptUpgrade('ai.precisionJump', { force: true, onUpgrade })
    expect(ElMessageBox.confirm).toHaveBeenCalledTimes(1)
    expect(onUpgrade).toHaveBeenCalledWith('ai.precisionJump')
  })
})
