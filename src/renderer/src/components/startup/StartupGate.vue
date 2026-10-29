/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <BootSplash v-if="stage === 'boot'" @done="onBootDone" />
  <!-- 静态遮罩（J1）：判定"要不要锁屏"的几十毫秒里盖住底层 —— 不闪白、不闪主页面 -->
  <div v-else-if="stage === 'cover'" class="gate-cover" aria-hidden="true" />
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
import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import BootSplash from './BootSplash.vue'
import LockScreen from './LockScreen.vue'
import Onboarding from './Onboarding.vue'
import { getBootInfo, getLockState, markOnboarded, onLockRequested, notifyLockPrepared } from '../../utils/ebridge'
import { readStartupAnimPref, readLastBootId, markLastBootId, shouldPlayBoot, stageAfterGate, nextStageAfterUnlock } from '../../utils/startupFlow'
import { PRODUCT_CAPABILITIES } from '../../features/productContext'

/**
 * 启动门控（阶段D；J1/J2 重构）——编排启动链路：
 *   开机动画（**每完成一次新启动一次**，后台还原/页面重载不重播）→ 界面锁（只在需要时）
 *   → （首次）引导 → 进入。
 *
 * 开机动画的判定不靠“播过就永远不播”，而是比较主进程的 bootId：
 *   · 完全退出后再打开、更新后重启 → 新进程、新 bootId → 播；
 *   · 应用还在托盘/后台，只是窗口重新显示 → 同一个 bootId → 不播；
 *   · 同一次进程内 location.reload() → 同一 bootId → 不播；
 *   · 设置里关掉、浏览器预览（没有 bootId）→ 不播。
 * 判定期间用静态遮罩盖住，不闪主页面。
 */
export default {
  name: 'StartupGate',
  components: { BootSplash, LockScreen, Onboarding },
  setup() {
    // 先盖遮罩，等 bootId + lock:get 回来后再决定是播动画还是直接判门控。
    const stage = ref('cover')
    // hasRecovery：这一台机器的界面锁有没有找回码（老的 lock.json 没有）。
    // 锁屏上"忘记 PIN"面板据此决定要不要指路「用找回码」——
    // 没有码却摆一个找回码输入框，等于把用户往死路上引。
    const lockState = ref({ pinSet: false, onboarded: false, hasRecovery: false, policy: null })
    let lockResolved = false
    let bootId = ''
    let offLockRequested = () => {}

    function applyGateFromState() {
      stage.value = stageAfterGate(lockState.value)
    }

    async function resolveGate() {
      if (lockResolved) return
      const [lock, boot] = await Promise.all([getLockState(), getBootInfo()])
      lockState.value = lock
      bootId = String(boot?.id || '')
      const play = shouldPlayBoot({
        bootId,
        animOn: readStartupAnimPref(),
        lastBootId: readLastBootId()
      })
      lockResolved = true
      if (play) {
        stage.value = 'boot'
        return
      }
      markLastBootId(bootId)
      applyGateFromState()
    }

    function onBootDone() {
      markLastBootId(bootId)
      // lock:get 正常早已回来；万一没回（极罕见），先停在遮罩等它
      if (lockResolved) applyGateFromState()
      else stage.value = 'cover'
    }

    onMounted(() => {
      resolveGate()
      offLockRequested = onLockRequested(async () => {
        // 运行期上锁：只在"应用已进入"时挂遮罩（引导中用户就在屏幕前，不打断）；
        // 无论挂没挂都要回执 —— 主进程在托盘还原时等它再 show()。
        if (lockResolved && stage.value === 'done') stage.value = 'lock'
        await nextTick()
        notifyLockPrepared()
      })
    })
    onBeforeUnmount(() => offLockRequested())

    function onUnlocked() {
      const next = nextStageAfterUnlock({
        onboarded: lockState.value.onboarded,
        isCadre: PRODUCT_CAPABILITIES.isCadre
      })
      // 班干部端：跳过辅导员式首启引导，直接进；本机身份在「绑定班级」工作区引导里填。
      if (next === 'done' && !lockState.value.onboarded) {
        markOnboarded().catch(() => {})
        lockState.value = { ...lockState.value, onboarded: true }
      }
      stage.value = next
    }
    async function onOnboardingDone() {
      await markOnboarded().catch(() => {})
      lockState.value = { ...lockState.value, onboarded: true }
      stage.value = 'done'
    }
    return { stage, lockState, onBootDone, onUnlocked, onOnboardingDone }
  }
}
</script>

<style scoped>
/* 静态遮罩（J1）：判定期盖住底层应用 —— 用画布底色，不闪白也不闪主页面 */
.gate-cover { position: fixed; inset: 0; z-index: 9997; background: var(--bg, #fff); }
</style>
