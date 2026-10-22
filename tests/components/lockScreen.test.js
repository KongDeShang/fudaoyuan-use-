// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal } from './helpers/mountView.js'

/**
 * 界面锁屏（审计 §1 的修复）。
 *
 * 这个组件**此前一条测试都没有** —— 主进程那半边有 11 条（lockStore.test.js），
 * 而用户真正会碰到的这一侧全是空白。于是三件事一直没被发现：
 *   · 「跳过后随时可在『设置 → 应用锁』里再开」是句**没人实现过的承诺**；
 *   · 主进程返回的 `lockedFor`（退避）被整个丢掉，退避期里输对也显示"PIN 不正确"；
 *   · 设 PIN 之后没有任何找回方式（`shake` 那段动画也是死代码，模板里没绑定）。
 *
 * 这组用例盯的就是"用户此刻看到什么、点了会发生什么"：
 *   ① 首启必须先把**找回码**交给用户才算设成功（直接放进去等于把码丢了）；
 *   ② 退避期说的是"等 N 秒"而不是"密码错了"；
 *   ③ 忘记 PIN 的两条路都通（找回码 / 重置），且说明写在界面上。
 */

vi.mock('../../src/renderer/src/utils/ebridge', () => ({
  setLockPin: (...a) => globalThis.__lock.setLockPin(...a),
  verifyLockPin: (...a) => globalThis.__lock.verifyLockPin(...a),
  verifyLockRecovery: (...a) => globalThis.__lock.verifyLockRecovery(...a),
  resetLock: (...a) => globalThis.__lock.resetLock(...a)
}))

vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__store
}))

import LockScreen from '../../src/renderer/src/components/startup/LockScreen.vue'

let wrapper = null

beforeEach(() => {
  globalThis.__store = { settings: {}, markDirty: vi.fn() }
  globalThis.__lock = {
    setLockPin: async () => ({ ok: true, pinSet: true }),
    verifyLockPin: async () => ({ ok: false }),
    verifyLockRecovery: async () => ({ ok: false, reason: 'wrong' }),
    resetLock: async () => ({ ok: true, pinSet: false })
  }
})

afterEach(() => {
  // 倒计时用的是 setInterval：不卸载会把它留在 jsdom 里
  if (wrapper) wrapper.unmount()
  wrapper = null
})

const PIN_LABEL = 'PIN（4~6 位数字）'
const inputBy = (w, label) => w.findAll('input').find(i => i.attributes('aria-label') === label)
const buttonBy = (w, re) => w.findAll('button').find(b => re.test(b.text()))

async function reachPinSetup(wrapper) {
  await inputBy(wrapper, '称呼').setValue('孔德尚')
  await buttonBy(wrapper, /^继续$/).trigger('click')
  await wrapper.vm.$nextTick()
}

describe('界面锁屏：首启设置必须先交出找回码', () => {
  it('设 PIN 成功 → 先显示找回码，**确认抄下之后**才进入', async () => {
    globalThis.__lock.setLockPin = async () => ({ ok: true, pinSet: true, recoveryCode: 'K7M2P9QR' })
    wrapper = mount(LockScreen, {
      props: { hasPin: false, onboarded: false, hasRecovery: false },
      global: appGlobal()
    })

    await reachPinSetup(wrapper)
    await inputBy(wrapper, PIN_LABEL).setValue('1357')
    await buttonBy(wrapper, /^继续$/).trigger('click')
    await wrapper.vm.$nextTick()
    const again = wrapper.findAll('input').find(i => i.attributes('aria-label') === '再输一次 PIN')
    await again.setValue('1357')
    await buttonBy(wrapper, /启用界面锁并继续/).trigger('click')
    await wrapper.vm.$nextTick()

    // 找回码上了屏，而且**还没**放行
    expect(wrapper.text()).toContain('K7M2P9QR')
    expect(wrapper.text()).toContain('只显示这一次')
    expect(globalThis.__store.settings.lockName).toBe('孔德尚')
    expect(wrapper.emitted('unlocked'), '没确认抄下就放行 = 把找回码丢了').toBeUndefined()

    await buttonBy(wrapper, /我已保存/).trigger('click')
    expect(wrapper.emitted('unlocked')).toBeTruthy()
  })

  it('两次 PIN 不一致 → 按钮保持不可点，且不发请求', async () => {
    const setLockPin = vi.fn(async () => ({ ok: true }))
    globalThis.__lock.setLockPin = setLockPin
    wrapper = mount(LockScreen, {
      props: { hasPin: false, onboarded: false, hasRecovery: false },
      global: appGlobal()
    })
    await reachPinSetup(wrapper)
    await inputBy(wrapper, PIN_LABEL).setValue('1357')
    await buttonBy(wrapper, /^继续$/).trigger('click')
    await wrapper.vm.$nextTick()
    await wrapper.findAll('input').find(i => i.attributes('aria-label') === '再输一次 PIN').setValue('2468')
    await wrapper.vm.$nextTick()

    // 这一条的保证是"按钮根本按不下去"（canEnable 为假），而不是"按下去之后报错" ——
    // confirmSetup 里那道不一致校验是纵深防御，从界面走不到
    const btn = wrapper.find('button.primary')
    expect(btn.attributes('disabled')).toBeDefined()
    await btn.trigger('click')
    expect(setLockPin).not.toHaveBeenCalled()
    expect(wrapper.emitted('unlocked')).toBeUndefined()
  })

  it('找回码可以复制，并在按钮上给出短暂反馈', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    })
    wrapper = mount(LockScreen, {
      props: { hasPin: false, onboarded: false, hasRecovery: false },
      global: appGlobal()
    })
    wrapper.vm.recoveryCode = 'K7M2-P9QR'
    wrapper.vm.mode = 'issued'
    await wrapper.vm.$nextTick()

    await buttonBy(wrapper, /^复制$/).trigger('click')
    await wrapper.vm.$nextTick()
    await Promise.resolve()

    expect(writeText).toHaveBeenCalledWith('K7M2-P9QR')
    expect(buttonBy(wrapper, /已复制/)).toBeTruthy()
    delete navigator.clipboard
    delete window.isSecureContext
  })
})

describe('界面锁屏：退避期说"等 N 秒"，不说"密码错了"', () => {
  it('已设 PIN 时使用单个胶囊，数字输入显示为圆点', async () => {
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })

    const entry = wrapper.find('[data-testid="enter-pin-capsule"]')
    expect(entry.exists()).toBe(true)
    expect(entry.findAll('.pin-cell')).toHaveLength(0)

    await inputBy(wrapper, PIN_LABEL).setValue('1357x90')
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.pin).toBe('135790')
    expect(entry.findAll('.pin-dots i')).toHaveLength(6)

    await inputBy(wrapper, PIN_LABEL).setValue('1357')
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.pin).toBe('1357')
    expect(entry.findAll('.pin-dots i')).toHaveLength(4)
  })

  it('Enter 可直接解锁，仍走主进程 PIN 校验', async () => {
    const verifyLockPin = vi.fn(async () => ({ ok: true }))
    globalThis.__lock.verifyLockPin = verifyLockPin
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })

    await inputBy(wrapper, PIN_LABEL).setValue('1357')
    await inputBy(wrapper, PIN_LABEL).trigger('keyup.enter')
    await wrapper.vm.$nextTick()

    expect(verifyLockPin).toHaveBeenCalledWith('1357')
    expect(wrapper.emitted('unlocked')).toBeTruthy()
  })

  it('主进程返回 lockedFor → 显示倒计时且禁用输入（原先这句被整个丢掉）', async () => {
    globalThis.__lock.verifyLockPin = async () => ({ ok: false, lockedFor: 30 })
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })
    await inputBy(wrapper, PIN_LABEL).setValue('1357')
    await buttonBy(wrapper, /解锁/).trigger('click')
    await wrapper.vm.$nextTick()

    const text = wrapper.text()
    expect(text).toContain('请等待 30 秒')
    expect(text, '退避期里说"PIN 不正确"会把用户推向"我记错了"').not.toContain('PIN 不正确')
    expect(inputBy(wrapper, PIN_LABEL).attributes('disabled')).toBeDefined()
  })
})

describe('界面锁屏：身份问候', () => {
  it('优先使用 lockName，并展示学校与学院', () => {
    globalThis.__store = {
      settings: {
        userName: '普通称呼',
        lockName: '孔老师',
        school: '石家庄铁道大学',
        department: '机械工程学院'
      },
      markDirty: vi.fn()
    }
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })

    expect(wrapper.text()).toContain('欢迎回来，孔老师')
    expect(wrapper.text()).toContain('石家庄铁道大学 · 机械工程学院')
  })

  it('普通姓名统一追加老师，已有老师时不重复', async () => {
    globalThis.__store = {
      settings: { lockName: '孔德尚', school: '石家庄铁道大学' },
      markDirty: vi.fn()
    }
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })
    expect(wrapper.text()).toContain('欢迎回来，孔德尚老师')
    expect(wrapper.text()).not.toContain('孔德尚老师老师')
    wrapper.unmount()

    globalThis.__store = {
      settings: { lockName: '孔德尚老师', school: '石家庄铁道大学' },
      markDirty: vi.fn()
    }
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })
    expect(wrapper.text()).toContain('欢迎回来，孔德尚老师')
    expect(wrapper.text()).not.toContain('孔德尚老师老师')
  })

  it('没有身份资料时使用产品名兜底', () => {
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })

    expect(wrapper.text()).toContain('欢迎回来')
    expect(wrapper.text()).toContain('辅导员工作平台')
  })
})

describe('界面锁屏：忘记 PIN 的两条出路', () => {
  it('用找回码 → 直接放行（这条是"忘记 PIN"的正式解法）', async () => {
    globalThis.__lock.verifyLockRecovery = async (code) => ({ ok: code.replace(/-/g, '') === 'K7M2P9QR' })
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })
    await buttonBy(wrapper, /忘记 PIN/).trigger('click')
    await wrapper.vm.$nextTick()

    await inputBy(wrapper, '找回码').setValue('K7M2-P9QR')
    await buttonBy(wrapper, /用找回码解锁/).trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('unlocked')).toBeTruthy()
  })

  it('找回码不对 → 留在原地并提示', async () => {
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: true },
      global: appGlobal()
    })
    await buttonBy(wrapper, /忘记 PIN/).trigger('click')
    await wrapper.vm.$nextTick()
    await inputBy(wrapper, '找回码').setValue('WRONG123')
    await buttonBy(wrapper, /用找回码解锁/).trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('unlocked')).toBeUndefined()
    expect(wrapper.text()).toContain('找回码不正确')
  })

  it('旧锁没有找回码 → 明说，并指到重置那条路', async () => {
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: false },
      global: appGlobal()
    })
    await buttonBy(wrapper, /忘记 PIN/).trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('没有找回码')
  })

  it('"我也没有找回码" → 先把后果讲清楚，确认后才重置', async () => {
    const resetLock = vi.fn(async () => ({ ok: true, pinSet: false }))
    globalThis.__lock.resetLock = resetLock
    wrapper = mount(LockScreen, {
      props: { hasPin: true, onboarded: true, hasRecovery: false },
      global: appGlobal()
    })
    await buttonBy(wrapper, /忘记 PIN/).trigger('click')
    await wrapper.vm.$nextTick()
    await buttonBy(wrapper, /我也没有找回码/).trigger('click')
    await wrapper.vm.$nextTick()

    // 说明必须在**点确认之前**就在屏幕上：数据没被加密、重置只是摘掉门
    expect(wrapper.text()).toContain('不是文件加密')
    expect(wrapper.text()).toContain('一条都不会动')
    expect(resetLock, '还没确认就重置 = 误触即摘锁').not.toHaveBeenCalled()

    await buttonBy(wrapper, /确认重置界面锁/).trigger('click')
    await wrapper.vm.$nextTick()
    expect(resetLock).toHaveBeenCalled()
    expect(wrapper.emitted('unlocked')).toBeTruthy()
  })
})
