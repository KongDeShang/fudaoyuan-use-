/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <BootSplash v-if="stage === 'boot'" :quick="quickBoot" @done="onBootDone" />
  <LockScreen
    v-else-if="stage === 'lock'"
    :has-pin="lockState.pinSet"
    :onboarded="lockState.onboarded"
    :has-recovery="lockState.hasRecovery"
    @unlocked="onUnlocked"
  />
  <Onboarding v-else-if="stage === 'onboarding'" @done="onOnboardingDone" />
</template>

<script>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import BootSplash from './BootSplash.vue'
import LockScreen from './LockScreen.vue'
import Onboarding from './Onboarding.vue'
import { getLockState, markOnboarded, onStartupRestored } from '../../utils/ebridge'

const ANIM_KEY = 'edu-workbench:startupAnim'

function readAnimPref() {
  try { return localStorage.getItem(ANIM_KEY) !== 'off' } catch (_) { return true }
}

/**
 * 启动门控（阶段D）——编排整条启动链路：
 *   开机动画(boot) → 界面锁(lock) → （首次）引导(onboarding) → 进入应用。
 *
 * 触发场景：
 *   · 冷启动 / 正常启动：渲染层装载时从 boot 开始（完整动画）。
 *   · 后台还原（托盘 / 第二实例唤起）：主进程推 `startup:restored`，回到 boot **短版**重播。
 *   · 设置页关掉「启动动画」时跳过动画，直接锁屏/进入。
 */
export default {
  name: 'StartupGate',
  components: { BootSplash, LockScreen, Onboarding },
  setup() {
    const stage = ref('boot')
    const quickBoot = ref(false)
    // hasRecovery：这一台机器的界面锁有没有找回码（老的 lock.json 没有）。
    // 锁屏上"忘记 PIN"面板据此决定要不要指路「用找回码」——
    // 没有码却摆一个找回码输入框，等于把用户往死路上引。
    const lockState = ref({ pinSet: false, onboarded: false, hasRecovery: false })
    let offRestored = () => {}

    onMounted(async () => {
      lockState.value = await getLockState()
      // 关掉启动动画 → 冷启动也直接进锁屏
      if (!readAnimPref()) stage.value = 'lock'
      offRestored = onStartupRestored(() => {
        // 后台还原：动画开关决定是短版动画还是直接进锁屏。
        quickBoot.value = true
        stage.value = readAnimPref() ? 'boot' : 'lock'
      })
    })
    onBeforeUnmount(() => offRestored())

    function onBootDone() {
      stage.value = 'lock'
    }
    function onUnlocked() {
      stage.value = lockState.value.onboarded ? 'done' : 'onboarding'
    }
    async function onOnboardingDone() {
      await markOnboarded().catch(() => {})
      stage.value = 'done'
    }
    return { stage, quickBoot, lockState, onBootDone, onUnlocked, onOnboardingDone }
  }
}
</script>
