/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ==================================================
 *
 * 界面锁（2.5.0 体验打磨）
 * ----------------------
 * 动态视频背景 + 左上品牌 + 右侧浅色毛玻璃卡片。PIN 使用键盘驱动的
 * 分格输入外观，底层仍是一个真实 input，保证系统键盘、辅助技术和测试都走
 * 原来的输入通道。
 * 功能逻辑不变：
 *   · PIN 为 4-6 位纯数字；首次设置：姓名（可选，只作标识、不参与鉴权）
 *     + PIN + 再输一次，三框同屏一次性完成
 *   · 已设 PIN：输入 PIN 校验通过才进入；未设 PIN 且已引导：一键进入
 *   · PIN 校验在**主进程**（ebridge → lock.setPin / lock.verify）
 * 开发者信息不出现在这里（只在设置页产品详情可见）。
 */

<template>
  <div class="lock">
    <!-- 静态氛围背景：晨光、空气感光晕、极淡的空间纹理。无视频、无外部大图。 -->
    <div class="lock-scene" aria-hidden="true">
      <span class="scene-aurora scene-aurora--a" />
      <span class="scene-aurora scene-aurora--b" />
      <span class="scene-aurora scene-aurora--c" />
      <span class="scene-arc scene-arc--a" />
      <span class="scene-arc scene-arc--b" />
      <span class="scene-grain" />
    </div>

    <!-- 左侧中央：悬浮项目图标 + 品牌短句 -->
    <div class="lock-float">
      <div class="lock-orb">
        <span class="orb-ring orb-ring--a" aria-hidden="true" />
        <span class="orb-ring orb-ring--b" aria-hidden="true" />
        <span class="orb-glow" aria-hidden="true" />
        <BrandMark size="lg" tint="linear-gradient(145deg,#2f6bff 0%,#2ea8f8 58%,#62d6c8 100%)" />
      </div>
      <p class="lock-tagline">让每一次关注，都有迹可循。</p>
    </div>

    <!-- 右侧浅色毛玻璃卡片（卡片内只放当前身份与锁屏动作） -->
    <div class="lock-card" :class="{ 'is-shake': shake }">
      <div class="lock-identity">
        <div class="lock-avatar" aria-hidden="true">{{ identityInitial }}</div>
        <div class="lock-identity__body">
          <p class="lock-kicker">{{ timeGreeting }}</p>
          <p class="lock-title">{{ identityTitle }}</p>
          <p class="lock-meta">{{ identityMeta }}</p>
        </div>
      </div>
      <p class="lock-sub">{{ greeting }}</p>

      <!-- 首次设置：姓名（可选）+ PIN + 再输一次，三框同屏 -->
      <template v-if="mode === 'setup1'">
        <div class="lock-field">
          <label>姓名</label>
          <input
            v-model="name"
            type="text"
            maxlength="20"
            placeholder="姓名（例如：王建国）"
            aria-label="姓名（可选）"
          >
        </div>
        <div class="lock-field">
          <label>PIN</label>
          <div
            class="pin-entry"
            :class="{ 'has-error': errorText }"
            data-testid="setup-pin-cells"
          >
            <input
              ref="pinInputEl"
              v-model="pin"
              class="pin-entry__input"
              type="password"
              inputmode="numeric"
              maxlength="6"
              placeholder="PIN（4~6 位数字）"
              aria-label="PIN（4~6 位数字）"
              autocomplete="current-password"
              @focus="activePin = 'pin'"
              @blur="activePin = ''"
              @input="sanitizePin"
            >
            <span class="pin-entry__cells" aria-hidden="true">
              <span
                v-for="(cell, index) in pinCells(pin)"
                :key="`pin-${index}`"
                class="pin-cell"
                :class="{
                  'is-filled': cell,
                  'is-active': activePin === 'pin' && !cell && index === activePinIndex(pin)
                }"
              >{{ cell ? '•' : '' }}</span>
            </span>
          </div>
        </div>
        <div class="lock-field">
          <label>再输一次 PIN</label>
          <div
            class="pin-entry"
            :class="{ 'has-error': errorText }"
            data-testid="setup-pin2-cells"
          >
            <input
              ref="pin2InputEl"
              v-model="pin2"
              class="pin-entry__input"
              type="password"
              inputmode="numeric"
              maxlength="6"
              placeholder="再输一次"
              aria-label="再输一次 PIN"
              autocomplete="current-password"
              @focus="activePin = 'pin2'"
              @blur="activePin = ''"
              @input="sanitizePin2"
            >
            <span class="pin-entry__cells" aria-hidden="true">
              <span
                v-for="(cell, index) in pinCells(pin2)"
                :key="`pin2-${index}`"
                class="pin-cell"
                :class="{
                  'is-filled': cell,
                  'is-active': activePin === 'pin2' && !cell && index === activePinIndex(pin2)
                }"
              >{{ cell ? '•' : '' }}</span>
            </span>
          </div>
        </div>
        <p class="err">{{ errorText }}</p>

        <div class="lock-actions">
          <button class="primary" :disabled="!canEnable || busy" @click="confirmSetup">启用并进入</button>
          <button class="ghost" :disabled="busy" @click="finish">跳过，先不设锁</button>
        </div>

        <div class="lock-notice">
          <p>界面锁只保护打开应用时的访问，不加密本机数据；设置后会生成找回码。</p>
        </div>
      </template>

      <!-- 设好之后：把找回码交给用户，确认抄下才放行 -->
      <template v-else-if="mode === 'issued'">
        <p class="lock-issued__lead">请抄下这张找回码（只显示这一次）</p>
        <div class="lock-code" role="textbox" aria-readonly="true" :aria-label="`找回码 ${recoveryCode}`">{{ recoveryCode }}</div>
        <div class="lock-notice">
          <p>忘记 PIN 时用它清除界面锁，数据不受影响。主进程只保存它的哈希，关掉这张卡就再也查不到。</p>
        </div>
        <div class="lock-actions">
          <button class="primary" @click="confirmIssued">我已抄下，进入</button>
        </div>
      </template>

      <!-- 已设 PIN：输入 PIN 解锁 -->
      <template v-else-if="mode === 'enter'">
        <div class="lock-field">
          <label>PIN</label>
          <div
            class="pin-entry"
            :class="{ 'is-disabled': lockedLeft > 0, 'has-error': errorText }"
            data-testid="enter-pin-cells"
          >
            <input
              ref="pinInputEl"
              v-model="pin"
              class="pin-entry__input"
              type="password"
              inputmode="numeric"
              maxlength="6"
              placeholder="PIN（4~6 位数字）"
              aria-label="PIN（4~6 位数字）"
              autocomplete="current-password"
              :disabled="lockedLeft > 0"
              @focus="activePin = 'pin'"
              @blur="activePin = ''"
              @input="sanitizePin"
              @keyup.enter="unlock"
            >
            <span class="pin-entry__cells" aria-hidden="true">
              <span
                v-for="(cell, index) in pinCells(pin)"
                :key="`enter-pin-${index}`"
                class="pin-cell"
                :class="{
                  'is-filled': cell,
                  'is-active': activePin === 'pin' && !cell && index === activePinIndex(pin)
                }"
              >{{ cell ? '•' : '' }}</span>
            </span>
          </div>
        </div>
        <p class="err">{{ errorText }}</p>
        <div class="lock-actions">
          <button class="primary" :disabled="pin.length < 4 || lockedLeft > 0 || busy" @click="unlock">
            {{ lockedLeft > 0 ? `请等待 ${lockedLeft} 秒` : '解锁' }}
          </button>
          <button v-if="lockedLeft <= 0" class="ghost" @click="openForgot">忘记 PIN？</button>
        </div>
      </template>

      <!-- 忘记 PIN：先用找回码（正式出路） -->
      <template v-else-if="mode === 'recovery'">
        <p class="lock-sub2">输入设置界面锁时抄下的找回码</p>
        <div class="lock-field">
          <label>找回码</label>
          <input
            v-model="recoveryInput"
            type="text"
            maxlength="16"
            placeholder="例如 K7M2-P9QR"
            aria-label="找回码"
            :disabled="lockedLeft > 0"
            @input="clearError"
            @keyup.enter="useRecovery"
          >
        </div>
        <p class="err">{{ errorText }}</p>
        <div class="lock-actions">
          <button class="primary" :disabled="!recoveryInput || lockedLeft > 0 || busy" @click="useRecovery">
            {{ lockedLeft > 0 ? `请等待 ${lockedLeft} 秒` : '用找回码解锁' }}
          </button>
          <button class="ghost" :disabled="busy" @click="mode = 'resetConfirm'">我也没有找回码</button>
          <button class="ghost" :disabled="busy" @click="backToEnter">返回输入 PIN</button>
        </div>
        <div v-if="!hasRecovery" class="lock-notice">
          <p>这台机器的界面锁是旧版本设的，没有找回码 —— 请用下面那条「我也没有找回码」。</p>
        </div>
      </template>

      <!-- 最后一条出路：不校验任何凭据地重置界面锁（说明写清楚，不偷偷留后门） -->
      <template v-else-if="mode === 'resetConfirm'">
        <p class="lock-sub2">重置本机界面锁</p>
        <div class="lock-notice">
          <p>界面锁不是文件加密：你的数据从来没有被它加密过，重置只是把这道门摘掉，学生数据、谈话记录一条都不会动。</p>
          <p>摘掉之后，任何能坐到这台电脑前的人都能打开工作台。想重新上锁，进「设置 → 基本信息 → 界面锁」再设一次即可。</p>
        </div>
        <p class="err">{{ errorText }}</p>
        <div class="lock-actions">
          <button class="primary" :disabled="busy" @click="doReset">确认重置界面锁</button>
          <button class="ghost" :disabled="busy" @click="mode = 'recovery'">返回</button>
        </div>
      </template>

      <!-- 已看完引导且未设 PIN：一键进入 -->
      <template v-else>
        <div class="lock-actions">
          <button class="primary big" @click="finish">进入工作台</button>
        </div>
      </template>
    </div>
  </div>
</template>

<script>
import { ref, computed, onBeforeUnmount, onMounted, nextTick, watch } from 'vue'
import { useAppStore } from '../../stores/appStore'
import {
  setLockPin, verifyLockPin, verifyLockRecovery, resetLock
} from '../../utils/ebridge'
import BrandMark from './BrandMark.vue'

/**
 * 界面锁的交互。
 *
 * ── 忘记 PIN 的两条出路（2.4 补上，此前一条都没有）────────────
 *   ① **找回码**：设置 PIN 时由主进程签发、**只显示这一次**，落盘的只有哈希。
 *      忘记 PIN 时用它清掉界面锁 —— 不需要旧 PIN，因为它解决的正是"旧 PIN 不记得了"。
 *   ② **重置界面锁**：连找回码也没留下时的最后一条，不校验任何凭据。
 *      它不是后门，而是把一直存在的事实说出来：锁只锁界面、数据从未被加密，
 *      删掉 lock.json 本来就能打开（见 main/startup/lockStore.js 的说明）。
 *      界面上必须把这件事讲明白，而不是留一颗没人看懂的按钮。
 *
 * `mode` 的取值与流转：
 *   setup1（首启设置）→ issued（交找回码）→ unlocked
 *   enter（输 PIN）→ unlocked ／ → recovery → unlocked
 *   recovery → resetConfirm → unlocked ／ → enter
 *   welcome（未设 PIN 且引导已完成）→ unlocked
 */
export default {
  name: 'LockScreen',
  components: { BrandMark },
  props: {
    hasPin: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false },
    hasRecovery: { type: Boolean, default: false }
  },
  emits: ['unlocked'],
  setup(props, { emit }) {
    const store = useAppStore()
    const pin = ref('')
    const pin2 = ref('')
    const pinInputEl = ref(null)
    const pin2InputEl = ref(null)
    const activePin = ref('')
    // 已设 PIN → 输 PIN；已看完引导且跳过 PIN → 纯进入；首次 → 三框设置。
    const mode = ref(props.hasPin ? 'enter' : props.onboarded ? 'welcome' : 'setup1')
    const errorText = ref('')
    const shake = ref(false)
    const busy = ref(false)
    /** 退避剩余秒数（>0 时禁用输入并显示倒计时） */
    const lockedLeft = ref(0)
    let lockTimer = null
    /** 首启设置后拿到的找回码（只在这一刻存在） */
    const recoveryCode = ref('')
    const recoveryInput = ref('')
    // 姓名（可选）：只作标识、不做权限拦截；首次设置时存进 settings。
    const name = ref(String((store.settings && store.settings.lockName) || ''))

    const profileName = computed(() => {
      const lockedName = String(name.value || '').trim()
      const userName = String((store.settings && store.settings.userName) || '').trim()
      return lockedName || userName
    })
    const identityMeta = computed(() => {
      const parts = [
        store.settings && store.settings.school,
        store.settings && store.settings.department
      ].map(v => String(v || '').trim()).filter(Boolean)
      return parts.length ? parts.join(' · ') : '辅导员工作平台'
    })
    const timeGreeting = computed(() => {
      const h = new Date().getHours()
      if (h < 6) return '夜深了，注意休息'
      if (h < 11) return '早上好'
      if (h < 14) return '中午好'
      if (h < 18) return '下午好'
      return '晚上好'
    })
    const identityTitle = computed(() => {
      const n = profileName.value
      if (mode.value === 'setup1') return n ? `你好，${n}` : '设置本机界面锁'
      if (mode.value === 'issued') return '请抄下找回码'
      if (mode.value === 'recovery') return '找回界面锁'
      if (mode.value === 'resetConfirm') return '重置本机界面锁'
      if (mode.value === 'welcome') return '进入工作台'
      return n ? `欢迎回来，${n}` : '欢迎回来'
    })
    const identityInitial = computed(() => {
      const source = profileName.value || '辅导员工作平台'
      return source.slice(0, 1)
    })

    const greeting = computed(() => {
      if (mode.value === 'setup1') return '首次使用 · 设置 4-6 位数字 PIN'
      if (mode.value === 'issued') return '找回码只显示这一次'
      if (mode.value === 'welcome') return '未设置 PIN · 点击进入工作台'
      if (mode.value === 'recovery') return '输入找回码即可清除本机界面锁'
      if (mode.value === 'resetConfirm') return '确认前请先看清重置说明'
      return '输入 PIN 进入工作台'
    })

    function pinCells(value) {
      const chars = String(value || '').slice(0, 6).split('')
      return Array.from({ length: 6 }, (_, index) => chars[index] || '')
    }
    function activePinIndex(value) {
      const len = String(value || '').length
      return len >= 6 ? -1 : len
    }
    function focusPin(target) {
      const el = target && target.value ? target.value : target
      nextTick(() => el && el.focus && el.focus())
    }
    function focusCurrentPin() {
      if (mode.value === 'setup1' || mode.value === 'enter') focusPin(pinInputEl)
    }
    onMounted(focusCurrentPin)
    watch(mode, () => {
      activePin.value = ''
      focusCurrentPin()
    })

    /**
     * 退避倒计时。
     *
     * 主进程在连错 5 次后返回 `lockedFor`（秒），**原先渲染层把它整个丢掉**、
     * 一律显示「PIN 不正确，请重试」—— 退避期里输对也进不去，而界面说密码错了。
     * 用户据此得出的结论是"我记错了"，而不是"等一会儿"。所以这个倒计时不是装饰。
     */
    function startCountdown(seconds) {
      const s = Math.ceil(Number(seconds) || 0)
      if (!(s > 0)) return
      lockedLeft.value = s
      clearInterval(lockTimer)
      lockTimer = setInterval(() => {
        lockedLeft.value -= 1
        if (lockedLeft.value <= 0) {
          clearInterval(lockTimer)
          lockTimer = null
          lockedLeft.value = 0
        }
      }, 1000)
    }
    onBeforeUnmount(() => clearInterval(lockTimer))

    /** PIN 只允许数字，最多 6 位 */
    function sanitizePin() {
      pin.value = String(pin.value || '').replace(/\D/g, '').slice(0, 6)
      clearError()
    }
    function sanitizePin2() {
      pin2.value = String(pin2.value || '').replace(/\D/g, '').slice(0, 6)
      clearError()
    }
    function clearError() {
      if (errorText.value) errorText.value = ''
    }

    /** 「启用并进入」可用：两次 PIN 均 4-6 位且一致 */
    const canEnable = computed(() => /^\d{4,6}$/.test(pin.value) && pin.value === pin2.value)

    /** 把主进程给的 lockedFor 统一翻译成"还要等多久" */
    function applyLocked(res, fallback) {
      const sec = Number(res && res.lockedFor) || 0
      if (sec > 0) {
        startCountdown(sec)
        errorText.value = `连续输错太多次，请等 ${sec} 秒后再试`
        return true
      }
      errorText.value = fallback
      return false
    }

    async function unlock() {
      if (lockedLeft.value > 0) return
      if (!/^\d{4,6}$/.test(pin.value)) { fail('PIN 需为 4-6 位数字'); return }
      busy.value = true
      const r = await verifyLockPin(pin.value)
      busy.value = false
      if (r && r.ok) { emit('unlocked'); return }
      // 退避期内不给"PIN 不正确"这种误导性的话
      if (!applyLocked(r, 'PIN 不正确，请重试')) pin.value = ''
      shakeIt()
    }

    async function confirmSetup() {
      if (!/^\d{4,6}$/.test(pin.value)) { fail('PIN 需为 4-6 位数字'); return }
      if (pin.value !== pin2.value) { fail('两次输入不一致，请重来'); pin2.value = ''; return }
      busy.value = true
      const r = await setLockPin(pin.value)
      busy.value = false
      if (!r || !r.ok) { fail('设置失败，请重试'); return }
      const n = String(name.value || '').trim()
      if (n && store.settings && store.settings.lockName !== n) {
        store.settings = { ...store.settings, lockName: n }
        store.markDirty('settings')
      }
      // 主进程会随 PIN 签发一张找回码，**只在这一刻返回**。
      // 拿到就必须先让用户抄下来 —— 直接进应用等于把这张码丢掉。
      if (r.recoveryCode) {
        recoveryCode.value = r.recoveryCode
        mode.value = 'issued'
        return
      }
      emit('unlocked')
    }

    /** 免去找回码时的最后一条出路（说明已在界面上写清） */
    async function doReset() {
      busy.value = true
      const r = await resetLock()
      busy.value = false
      if (r && r.ok) { emit('unlocked'); return }
      errorText.value = r && r.reason === 'no-electron'
        ? '网页预览模式没有界面锁'
        : '重置失败，请重试'
    }

    async function useRecovery() {
      if (lockedLeft.value > 0) return
      const code = String(recoveryInput.value || '').trim()
      if (!code) { errorText.value = '请填找回码'; return }
      busy.value = true
      const r = await verifyLockRecovery(code)
      busy.value = false
      if (r && r.ok) { emit('unlocked'); return }
      const reason = (r && r.reason) || ''
      if (reason === 'no-recovery') {
        errorText.value = '这台机器上的界面锁没有找回码，请用「我也没有找回码」'
        return
      }
      if (reason === 'no-electron') { errorText.value = '网页预览模式没有界面锁'; return }
      const msg = reason === 'invalid'
        ? '请填完整的找回码'
        : reason === 'failed'
          ? '校验失败，请重试'
          : '找回码不正确'
      if (!applyLocked(r, msg)) shakeIt()
    }

    function openForgot() {
      errorText.value = ''
      recoveryInput.value = ''
      mode.value = 'recovery'
    }
    function backToEnter() {
      errorText.value = ''
      pin.value = ''
      mode.value = 'enter'
    }
    function confirmIssued() {
      recoveryCode.value = ''
      emit('unlocked')
    }

    function shakeIt() {
      shake.value = true
      setTimeout(() => (shake.value = false), 500)
    }
    function fail(msg) {
      errorText.value = msg
      shakeIt()
      pin.value = ''
    }
    function finish() { emit('unlocked') }

    return {
      pin, pin2, pinInputEl, pin2InputEl, activePin, mode, name, errorText, shake, busy, lockedLeft,
      recoveryCode, recoveryInput, greeting, identityInitial, identityTitle, identityMeta, timeGreeting, canEnable,
      pinCells, activePinIndex, focusPin,
      sanitizePin, sanitizePin2, clearError, unlock, confirmSetup,
      confirmIssued, openForgot, backToEnter, useRecovery, doReset, finish
    }
  }
}
</script>

<style scoped>
.lock {
  position: fixed; inset: 0; z-index: 9998;
  overflow: hidden;
  font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #17315f;
  background:
    radial-gradient(ellipse at 18% 24%, rgba(78, 153, 255, 0.30), transparent 42%),
    radial-gradient(ellipse at 76% 74%, rgba(79, 215, 199, 0.20), transparent 40%),
    linear-gradient(135deg, #edf4ff 0%, #e3eeff 44%, #eef8ff 100%);
}
.lock::after {
  content: "";
  position: absolute; inset: 0; z-index: 1; pointer-events: none;
  background:
    linear-gradient(90deg, rgba(255,255,255,.16), rgba(255,255,255,.02) 48%, rgba(255,255,255,.22)),
    radial-gradient(ellipse at 50% 50%, transparent 45%, rgba(38, 76, 145, .08));
}

/* ---- 静态氛围背景：没有视频，仍然有环境、光影与材质 ---- */
.lock-scene { position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; }
.scene-aurora {
  position: absolute; border-radius: 50%; filter: blur(70px); opacity: .52;
  animation: auroraFloat 12s ease-in-out infinite alternate;
}
.scene-aurora--a { width: 520px; height: 520px; left: -8%; top: -8%; background: radial-gradient(circle, rgba(72, 145, 255, .55), transparent 68%); }
.scene-aurora--b { width: 620px; height: 620px; right: 8%; bottom: -18%; background: radial-gradient(circle, rgba(89, 219, 205, .42), transparent 68%); animation-delay: -4s; }
.scene-aurora--c { width: 360px; height: 360px; left: 43%; top: 8%; background: radial-gradient(circle, rgba(255, 255, 255, .72), transparent 68%); animation-delay: -7s; }
@keyframes auroraFloat {
  from { transform: translate3d(0, 0, 0) scale(1); }
  to { transform: translate3d(22px, -18px, 0) scale(1.08); }
}
.scene-arc {
  position: absolute; border-radius: 50%;
  border: 1px solid rgba(70, 122, 210, .13);
  transform: rotate(-18deg);
}
.scene-arc--a { width: 980px; height: 980px; left: -26%; top: 8%; }
.scene-arc--b { width: 760px; height: 760px; left: -15%; top: 21%; border-color: rgba(67, 191, 183, .12); }
.scene-grain {
  position: absolute; inset: 0; opacity: .20; mix-blend-mode: soft-light;
  background-image:
    repeating-radial-gradient(circle at 0 0, rgba(255,255,255,.55) 0 1px, transparent 1px 3px);
  background-size: 5px 5px;
}

/* ---- 左侧中央：悬浮图标 + 短句 ---- */
.lock-float {
  position: absolute; left: clamp(36px, 17vw, 230px); top: 50%;
  transform: translateY(-50%);
  z-index: 5; display: flex; flex-direction: column; align-items: center; gap: 26px;
  animation: floatIn 1s cubic-bezier(.2,.9,.3,1.05) both;
}
@keyframes floatIn { from { opacity: 0; transform: translateY(calc(-50% + 26px)) } to { opacity: 1; transform: translateY(-50%) } }
.lock-orb {
  position: relative; width: 184px; height: 184px; display: grid; place-items: center;
  border-radius: 44px;
  background:
    linear-gradient(145deg, rgba(255,255,255,.74), rgba(255,255,255,.28)),
    radial-gradient(circle at 35% 25%, rgba(255,255,255,.96), rgba(208,231,255,.32));
  border: 1px solid rgba(255,255,255,.9);
  box-shadow:
    0 34px 70px rgba(41, 86, 169, .22),
    inset 0 1px 0 rgba(255,255,255,.95),
    inset 0 -18px 34px rgba(66, 130, 220, .08);
  backdrop-filter: blur(24px) saturate(1.2);
  -webkit-backdrop-filter: blur(24px) saturate(1.2);
  animation: orbFloat 7s ease-in-out infinite;
}
@keyframes orbFloat { 0%,100% { transform: translateY(0) rotate(-.4deg) } 50% { transform: translateY(-14px) rotate(.6deg) } }
.lock-orb :deep(.bm-tile) { box-shadow: 0 18px 44px rgba(30, 105, 232, .36); }
.orb-glow {
  position: absolute; width: 220px; height: 220px; border-radius: 50%;
  background: radial-gradient(circle, rgba(74, 155, 255, .30), transparent 68%);
  filter: blur(18px); z-index: -1;
}
.orb-ring { position: absolute; border-radius: 50%; pointer-events: none; }
.orb-ring--a { inset: -24px; border: 1px solid rgba(55, 116, 220, .16); animation: orbSpin 18s linear infinite; }
.orb-ring--b { inset: -42px; border: 1px dashed rgba(74, 193, 189, .16); animation: orbSpin 26s linear infinite reverse; }
@keyframes orbSpin { to { transform: rotate(360deg) } }
.lock-tagline {
  margin: 0; font-size: 18px; font-weight: 650; letter-spacing: 2px;
  color: #31517f; text-shadow: 0 1px 0 rgba(255,255,255,.8); white-space: nowrap;
}

/* ---- 右侧浅色透明毛玻璃卡片 ----
   定位安全区：右缘随窗口收缩（clamp）、宽度不超视口、垂直居中、
   矮窗口限高可滚动 —— 任何窗口尺寸都不会掉出屏幕 */
.lock-card {
  --lock-card-x: 0px;
  position: absolute; top: 50%; right: clamp(16px, 6vw, 96px);
  transform: translate(var(--lock-card-x), -50%);
  width: min(384px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 30px 32px 28px;
  z-index: 10;
  background:
    linear-gradient(155deg, rgba(255,255,255,.76), rgba(238,246,255,.58));
  border: 1px solid rgba(255, 255, 255, 0.94);
  border-radius: 24px;
  backdrop-filter: blur(28px) saturate(1.35);
  -webkit-backdrop-filter: blur(28px) saturate(1.35);
  box-shadow:
    0 28px 74px rgba(26, 62, 130, 0.22),
    inset 0 1px 0 rgba(255,255,255,.96);
  animation: cardIn .7s cubic-bezier(.2, .9, .3, 1.1) backwards;
}
@keyframes cardIn {
  from { opacity: 0; transform: translate(var(--lock-card-x), calc(-50% + 26px)) scale(.97) }
  to   { opacity: 1; transform: translate(var(--lock-card-x), -50%) }
}

/* ---- 身份区与状态提示 ---- */
.lock-identity {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
}
.lock-avatar {
  width: 44px;
  height: 44px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  color: #fff;
  background: linear-gradient(135deg, #3B5BDB, #1d327f);
  box-shadow: 0 10px 24px rgba(59, 91, 219, 0.25);
  font-size: 18px;
  font-weight: 700;
}
.lock-identity__body { min-width: 0; }
.lock-kicker {
  margin: 0 0 2px;
  font-size: 12px;
  color: #516b9e;
  font-weight: 600;
}
.lock-title {
  margin: 0;
  color: #17315f;
  font-size: 18px;
  line-height: 1.25;
  font-weight: 750;
}
.lock-meta {
  margin: 3px 0 0;
  color: #5a76a8;
  font-size: 12px;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lock-sub { font-size: 13px; color: #3a5d94; margin: 0 0 18px; font-weight: 500; }

/* ---- 输入框 ---- */
.lock-field { margin-bottom: 16px; }
.lock-field label {
  display: block; font-size: 13px; color: #1a3a6b; margin-bottom: 7px; font-weight: 500;
}
.lock-field > input {
  width: 100%; padding: 12px 14px; font-size: 14px; color: #2c4a7c;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.95); border-radius: 12px; outline: none;
  transition: all .2s;
}
.lock-field > input::placeholder { color: #7a9bc4; }
.lock-field > input:focus { border-color: #3B5BDB; background: rgba(255, 255, 255, 0.88); }

.pin-entry {
  position: relative;
  min-height: 50px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.58);
  border: 1px solid rgba(255, 255, 255, 0.92);
  transition: border-color .18s, background .18s, box-shadow .18s, opacity .18s;
}
.pin-entry:focus-within {
  border-color: #3B5BDB;
  background: rgba(255, 255, 255, 0.86);
  box-shadow: 0 0 0 3px rgba(59, 91, 219, 0.12);
}
.pin-entry.has-error {
  border-color: rgba(229, 72, 77, 0.95);
  box-shadow: 0 0 0 3px rgba(229, 72, 77, 0.12);
}
.pin-entry.is-disabled {
  opacity: .58;
}
.pin-entry__input {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  opacity: 0;
  cursor: text;
}
.pin-entry__input:disabled { cursor: not-allowed; }
.pin-entry__cells {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
  padding: 8px;
  pointer-events: none;
}
.pin-cell {
  display: grid;
  place-items: center;
  min-width: 0;
  border-radius: 9px;
  color: #17315f;
  background: rgba(255, 255, 255, 0.58);
  border: 1px solid rgba(86, 120, 190, 0.24);
  font-size: 22px;
  line-height: 1;
  font-weight: 700;
}
.pin-cell.is-filled {
  background: #fff;
  border-color: rgba(59, 91, 219, 0.45);
}
.pin-cell.is-active {
  border-color: #3B5BDB;
  box-shadow: inset 0 -2px 0 #3B5BDB;
}

/* ---- 错误提示 ---- */
.err { color: #e5484d; font-size: 12.5px; margin-bottom: 10px; min-height: 18px; text-align: center; }
/* 输错 PIN 的抖动。类名是 `is-shake` —— 原先 CSS 里写的是 `.shake-enter-active`，
   而模板里既没有 <transition> 也没有任何绑定，于是这段动画从来没播过一次。
   现在由 script 里的 shakeIt() 直接挂/摘这个类。 */
.is-shake { animation: shake .5s; }
@keyframes shake {
  0%,100% { transform: translate(var(--lock-card-x), -50%) }
  20%,60% { transform: translate(calc(var(--lock-card-x) - 8px), -50%) }
  40%,80% { transform: translate(calc(var(--lock-card-x) + 8px), -50%) }
}

/* ---- 找回码（首启签发那一刻的展示：要够大够清楚，用户是要抄的）---- */
.lock-issued__lead { font-size: 13px; color: #1a3a6b; font-weight: 600; margin: 0 0 10px; }
.lock-code {
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-size: 24px; font-weight: 700; letter-spacing: 0; text-align: center;
  color: #1a3a6b; background: rgba(255, 255, 255, 0.8);
  border: 1px dashed rgba(26, 58, 107, 0.45); border-radius: 12px;
  padding: 14px 8px; margin-bottom: 4px;
  user-select: all; -webkit-user-select: all;
}
.lock-sub2 { font-size: 12.5px; color: #3a5d94; margin: 0 0 14px; }

/* ---- 按钮 ---- */
.lock-actions { display: flex; flex-direction: column; gap: 12px; margin-top: 22px; }
.lock-actions button {
  width: 100%; padding: 13px 0; border-radius: 12px; font-size: 15px; font-weight: 600;
  cursor: pointer; transition: .18s;
}
.lock-actions .primary.big { padding: 14px 0; font-size: 16px; letter-spacing: 0; }
.primary {
  background: linear-gradient(135deg, #3B5BDB, #2843ad);
  border: none; color: #fff; letter-spacing: 0;
  box-shadow: 0 10px 24px rgba(59, 91, 219, 0.28);
}
.primary:hover:not(:disabled) { box-shadow: 0 14px 30px rgba(59, 91, 219, 0.36); }
.primary:disabled { opacity: .5; cursor: not-allowed; }
.ghost {
  background: rgba(255, 255, 255, 0.65); border: 1px solid rgba(255, 255, 255, 0.9); color: #1a3a6b;
}
.ghost:hover { background: rgba(255, 255, 255, 0.85); }

/* ---- 底部说明 ---- */
.lock-notice { margin-top: 18px; font-size: 11.5px; line-height: 1.7; color: #5a76a8; }
.lock-notice p { margin-bottom: 8px; }

@media (max-width: 900px) {
  .lock-float { left: 50%; top: 96px; transform: translateX(-50%); gap: 12px; }
  .lock-orb { width: 112px; height: 112px; border-radius: 30px; }
  .lock-orb :deep(.bm--lg .bm-tile) { width: 70px; height: 70px; }
  .orb-ring--a { inset: -14px; }
  .orb-ring--b { inset: -26px; }
  .lock-tagline { font-size: 14px; letter-spacing: 1.2px; }
  .lock-card {
    top: 55%;
    left: 50%;
    right: auto;
    --lock-card-x: -50%;
    width: min(360px, calc(100vw - 28px));
    padding: 22px 20px 20px;
  }
}
@media (max-height: 680px) {
  .lock-float { display: none; }
}
</style>
