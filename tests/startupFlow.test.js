// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  initialStage, stageAfterGate, nextStageAfterUnlock,
  readStartupAnimPref, readBootPlayed, markBootPlayed,
  STARTUP_ANIM_KEY, BOOT_PLAYED_KEY, readLastBootId, markLastBootId, shouldPlayBoot
} from '../src/renderer/src/utils/startupFlow.js'

/**
 * 启动链路的小决策（J1/J2）——纯函数层。
 *
 * 对应三条用户抱怨的"回击点"：
 *   · 开机动画每次都出现 → 播过一次（played）之后一律静态遮罩，不重播；
 *   · 每次启动必过锁屏 → 没设 PIN / 关了「启动时要求解锁」就不出；
 *   · 运行期触发（休眠 / 离开）在主进程，见 tests/lockTriggers.test.js。
 */

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init))
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v))
  }
}

describe('initialStage（冷启动第一幕）', () => {
  it('从未播过 + 开关允许 → 播开机动画', () => {
    expect(initialStage({ played: false, animOn: true })).toBe('boot')
  })
  it('播过 / 开关被关 → 静态遮罩（不重播）', () => {
    expect(initialStage({ played: true, animOn: true })).toBe('cover')
    expect(initialStage({ played: false, animOn: false })).toBe('cover')
  })
})

describe('stageAfterGate（要不要过锁屏）', () => {
  it('没看完首次引导 → 锁屏（这是引导链路的一部分）', () => {
    expect(stageAfterGate({ onboarded: false, pinSet: false, policy: null })).toBe('lock')
  })
  it('已引导 + 没设 PIN → 直接进（不再有"点击进入"那一页）', () => {
    expect(stageAfterGate({ onboarded: true, pinSet: false, policy: null })).toBe('done')
  })
  it('已引导 + 有 PIN：默认要求启动解锁', () => {
    expect(stageAfterGate({ onboarded: true, pinSet: true, policy: null })).toBe('lock')
    expect(stageAfterGate({ onboarded: true, pinSet: true, policy: { startupLock: true } })).toBe('lock')
  })
  it('已引导 + 有 PIN + 关掉启动解锁 → 直接进', () => {
    expect(stageAfterGate({ onboarded: true, pinSet: true, policy: { startupLock: false, idleMinutes: 10 } })).toBe('done')
  })
})

describe('nextStageAfterUnlock（解锁后去哪）', () => {
  it('辅导员端首次引导 → onboarding；班干部端跳过 → done', () => {
    expect(nextStageAfterUnlock({ onboarded: false, isCadre: false })).toBe('onboarding')
    expect(nextStageAfterUnlock({ onboarded: false, isCadre: true })).toBe('done')
  })
  it('已引导一律 done', () => {
    expect(nextStageAfterUnlock({ onboarded: true, isCadre: false })).toBe('done')
    expect(nextStageAfterUnlock({ onboarded: true, isCadre: true })).toBe('done')
  })
})

describe('bootId：完全退出才重播，后台/重载不重播', () => {
  it('新进程（bootId 变了）→ 播', () => {
    expect(shouldPlayBoot({ bootId: 'pid-2', animOn: true, lastBootId: 'pid-1' })).toBe(true)
  })

  it('同一进程（后台还原 / reload）→ 不播', () => {
    expect(shouldPlayBoot({ bootId: 'pid-1', animOn: true, lastBootId: 'pid-1' })).toBe(false)
  })

  it('用户关掉动画 / 浏览器没有 bootId → 不播', () => {
    expect(shouldPlayBoot({ bootId: 'pid-2', animOn: false, lastBootId: '' })).toBe(false)
    expect(shouldPlayBoot({ bootId: '', animOn: true, lastBootId: '' })).toBe(false)
  })

  it('lastBootId 能写能读，坏存储不抛', () => {
    const s = fakeStorage()
    expect(readLastBootId(s)).toBe('')
    markLastBootId('pid-9', s)
    expect(readLastBootId(s)).toBe('pid-9')
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(readLastBootId(broken)).toBe('')
    expect(() => markLastBootId('x', broken)).not.toThrow()
  })
})

describe('localStorage 读写（缺省与坏存储都要安全）', () => {
  it('默认允许动画；off 明确关掉', () => {
    expect(readStartupAnimPref(fakeStorage())).toBe(true)
    expect(readStartupAnimPref(fakeStorage({ [STARTUP_ANIM_KEY]: 'off' }))).toBe(false)
  })
  it('播出标记：写完读回为 true', () => {
    const s = fakeStorage()
    expect(readBootPlayed(s)).toBe(false)
    markBootPlayed(s)
    expect(readBootPlayed(s)).toBe(true)
    expect(s.getItem(BOOT_PLAYED_KEY)).toBe('1')
  })
  it('存储不可用时退回安全默认（不抛错）', () => {
    const broken = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') }
    }
    expect(readStartupAnimPref(broken)).toBe(true)
    expect(readBootPlayed(broken)).toBe(false)
    expect(() => markBootPlayed(broken)).not.toThrow()
    // node 环境没有 localStorage：走默认参数也不该炸
    expect(readStartupAnimPref(undefined)).toBe(true)
  })
})
