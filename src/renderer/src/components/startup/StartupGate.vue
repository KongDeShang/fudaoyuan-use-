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
import { getLockState, markOnboarded, onLockRequested, notifyLockPrepared } from '../../utils/ebridge'
import { readStartupAnimPref, readBootPlayed, markBootPlayed, initialStage, stageAfterGate } from '../../utils/startupFlow'

/**
 * 启动门控（阶段D；J1/J2 重构）——编排启动链路：
 *   开机动画（**只在首次安装出现一次**）→ 界面锁（只在需要时）→ （首次）引导 → 进入。
 *
 * 三条行为变更（对应三条用户抱怨）：
 *   · 开机动画每次启动都播 → 改为只播一次（localStorage 标志），托盘还原不再重播；
 *     之后的冷启动用一层静态遮罩盖住判定期，不闪主页面。
 *   · 锁屏每次启动必过（没设 PIN 也出"点击进入"页）→ 改为按策略：没 PIN / 关了
 *     「启动时要求解锁」就直接进。
 *   · 运行期上锁（休眠唤醒 / 离开超时 / 托盘还原）由主进程推 `lock:requested`，
 *     这里挂遮罩并回 `prepared`（主进程在等它，先锁后显）。
 */
export default {
  name: 'StartupGate',
  components: { BootSplash, LockScreen, Onboarding },
  setup() {
    const stage = ref(initialStage({ played: readBootPlayed(), animOn: readStartupAnimPref() }))
    // hasRecovery：这一台机器的界面锁有没有找回码（老的 lock.json 没有）。
    // 锁屏上"忘记 PIN"面板据此决定要不要指路「用找回码」——
    // 没有码却摆一个找回码输入框，等于把用户往死路上引。
    const lockState = ref({ pinSet: false, onboarded: false, hasRecovery: false, policy: null })
    let lockResolved = false
    let offLockRequested = () => {}

    function applyGateFromState() {
      stage.value = stageAfterGate(lockState.value)
    }

    /**
     * 等 lock:get 回来。注意**动画在播时不切幕**——切了就把首启动画截断了；
     * 这一判等 onBootDone 来走（cover/其它态则当场判）。
     */
    async function resolveGate() {
      if (lockResolved) return
      lockState.value = await getLockState()
      lockResolved = true
      // 老用户升级上来的：lock.json 里 onboarded 已是 true —— 这不是"第一次打开"，
      // 不补播开机动画（J1 的"只出现一次"包含升级这一次）
      if (stage.value === 'boot' && lockState.value.onboarded) markBootPlayed()
      if (stage.value !== 'boot') applyGateFromState()
    }

    function onBootDone() {
      markBootPlayed()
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
      stage.value = lockState.value.onboarded ? 'done' : 'onboarding'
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
