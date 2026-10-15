/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ==================================================
 *
 * 界面锁（2.3.2 视觉整合 · v2）
 * ----------------------
 * 视觉完全对齐用户参考图（矿山智工）：动态视频背景 + 左上品牌 +
 * 右侧**深色**悬浮卡片；卡片内为输入框式布局（姓名 / PIN / 再输一次），
 * 主按钮「启用并进入」、次按钮「跳过，先不设锁」。
 * 功能逻辑不变：
 *   · PIN 为 4-6 位纯数字；首次设置：姓名（可选，只作标识、不参与鉴权）
 *     + PIN + 再输一次，三框同屏一次性完成
 *   · 已设 PIN：输入 PIN 校验通过才进入；未设 PIN 且已引导：一键进入
 *   · PIN 校验在**主进程**（ebridge → lock.setPin / lock.verify）
 * 开发者信息不出现在这里（只在设置页产品详情可见）。
 */

<template>
  <div class="lock">
    <!-- 动态视频背景：自动循环、静音、铺满全屏（素材路径走 BASE_URL，说明见 setup） -->
    <video class="lock-bg" autoplay muted loop playsinline>
      <source :src="lockBg" type="video/mp4">
    </video>

    <!-- 左上角：应用图标 + 名称（应用级品牌，保留） -->
    <div class="lock-brand">
      <img :src="lockIcon" alt="辅导员工作平台">
      <span class="lock-brand__name">辅导员工作平台</span>
    </div>

    <!-- 右侧天蓝色透明毛玻璃卡片（对齐参考图布局，卡片内不放品牌） -->
    <div class="lock-card" :class="{ 'is-shake': shake }">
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
          <input
            v-model="pin"
            type="password"
            inputmode="numeric"
            maxlength="6"
            placeholder="PIN（4~6 位数字）"
            aria-label="PIN（4~6 位数字）"
            @input="sanitizePin"
          >
        </div>
        <div class="lock-field">
          <label>再输一次 PIN</label>
          <input
            v-model="pin2"
            type="password"
            inputmode="numeric"
            maxlength="6"
            placeholder="再输一次"
            aria-label="再输一次 PIN"
            @input="sanitizePin2"
          >
        </div>

        <div class="lock-actions">
          <button class="primary" :disabled="!canEnable || busy" @click="confirmSetup">启用并进入</button>
          <button class="ghost" :disabled="busy" @click="finish">跳过，先不设锁</button>
        </div>

        <div class="lock-notice">
          <p>锁的是界面：启动时要输 PIN，钥匙走开后别人翻不了台账。它不是文件加密（本机数据库文件仍可被 SQLite 工具直接打开），姓名也只作标识、不做权限拦截。</p>
          <p>设好之后会给一张「找回码」，请抄在纸上 —— 忘记 PIN 时用它清掉本机界面锁，数据一条都不会丢。想改用或关掉界面锁，去「设置 → 基本信息 → 界面锁」。</p>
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
          <input
            v-model="pin"
            type="password"
            inputmode="numeric"
            maxlength="6"
            placeholder="PIN（4~6 位数字）"
            aria-label="PIN（4~6 位数字）"
            :disabled="lockedLeft > 0"
            @input="sanitizePin"
            @keyup.enter="unlock"
          >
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
import { ref, computed, onBeforeUnmount } from 'vue'
import { useAppStore } from '../../stores/appStore'
import {
  setLockPin, verifyLockPin, verifyLockRecovery, resetLock
} from '../../utils/ebridge'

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
  props: {
    hasPin: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false },
    hasRecovery: { type: Boolean, default: false }
  },
  emits: ['unlocked'],
  setup(props, { emit }) {
    const store = useAppStore()
    /**
     * 素材路径（P0-7）：不能写 '/lock_bg_dynamic.mp4' 这种绝对路径 ——
     * 打包版经 file:// 加载时会按盘根解析（file:///D:/lock_bg_dynamic.mp4）→ 404，
     * 而 dev 下正常。走 import.meta.env.BASE_URL（dev='/'，build='./'）。
     * 源码守卫：tests/assetPaths.test.js。
     */
    const lockBg = import.meta.env.BASE_URL + 'lock_bg_dynamic.mp4'
    const lockIcon = import.meta.env.BASE_URL + 'lock_app_icon.png'
    const pin = ref('')
    const pin2 = ref('')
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

    const greeting = computed(() => {
      if (mode.value === 'setup1') return '首次使用 · 为本机设一把界面锁'
      if (mode.value === 'welcome') return '未设置 PIN · 点击进入工作台'
      const n = String(name.value || '').trim()
      return n ? `欢迎回来，${n}` : '输入 PIN 进入工作台'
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
      lockBg, lockIcon,
      pin, pin2, mode, name, errorText, shake, busy, lockedLeft,
      recoveryCode, recoveryInput, greeting, canEnable,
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
  color: #eaf2ff;
}

/* ---- 动态视频背景 ---- */
.lock-bg {
  position: absolute; top: 0; left: 0;
  width: 100%; height: 100%;
  object-fit: cover;
  z-index: 0;
}

/* ---- 左上角品牌标识（保留） ---- */
.lock-brand {
  position: absolute; top: 28px; left: 32px;
  display: flex; align-items: center; gap: 12px;
  z-index: 20;
}
.lock-brand img {
  width: 48px; height: 48px; border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0, 60, 140, 0.25);
}
.lock-brand__name {
  font-size: 20px; font-weight: 700; color: #1a3a6b; letter-spacing: 1px;
}

/* ---- 右侧天蓝色透明毛玻璃卡片 ----
   定位安全区：右缘随窗口收缩（clamp）、宽度不超视口、垂直居中、
   矮窗口限高可滚动 —— 任何窗口尺寸都不会掉出屏幕 */
.lock-card {
  position: absolute; top: 50%; right: clamp(16px, 6vw, 96px);
  transform: translateY(-50%);
  width: min(340px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 26px 28px 24px;
  z-index: 10;
  background: linear-gradient(160deg, rgba(168, 212, 244, 0.55), rgba(196, 230, 252, 0.6));
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 22px;
  backdrop-filter: blur(22px) saturate(1.3);
  -webkit-backdrop-filter: blur(22px) saturate(1.3);
  box-shadow: 0 24px 60px rgba(30, 90, 160, 0.28);
  animation: cardIn .7s cubic-bezier(.2, .9, .3, 1.1) backwards;
}
@keyframes cardIn {
  from { opacity: 0; transform: translateY(calc(-50% + 26px)) scale(.97) }
  to   { opacity: 1; transform: translateY(-50%) }
}

/* ---- 状态提示（卡片内唯一头部文字，不含品牌） ---- */
.lock-sub { font-size: 13px; color: #3a5d94; margin: 0 0 20px; font-weight: 500; }

/* ---- 输入框 ---- */
.lock-field { margin-bottom: 16px; }
.lock-field label {
  display: block; font-size: 13px; color: #1a3a6b; margin-bottom: 7px; font-weight: 500;
}
.lock-field input {
  width: 100%; padding: 12px 14px; font-size: 14px; color: #2c4a7c;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.95); border-radius: 12px; outline: none;
  transition: all .2s;
}
.lock-field input::placeholder { color: #7a9bc4; }
.lock-field input:focus { border-color: #ff9a2e; background: rgba(255, 255, 255, 0.85); }

/* ---- 错误提示 ---- */
.err { color: #e5484d; font-size: 12.5px; margin-bottom: 10px; min-height: 18px; text-align: center; }
/* 输错 PIN 的抖动。类名是 `is-shake` —— 原先 CSS 里写的是 `.shake-enter-active`，
   而模板里既没有 <transition> 也没有任何绑定，于是这段动画从来没播过一次。
   现在由 script 里的 shakeIt() 直接挂/摘这个类。 */
.is-shake { animation: shake .5s; }
@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }

/* ---- 找回码（首启签发那一刻的展示：要够大够清楚，用户是要抄的）---- */
.lock-issued__lead { font-size: 13px; color: #1a3a6b; font-weight: 600; margin: 0 0 10px; }
.lock-code {
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-size: 24px; font-weight: 700; letter-spacing: 4px; text-align: center;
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
.lock-actions .primary.big { padding: 14px 0; font-size: 16px; letter-spacing: 4px; }
.primary {
  background: linear-gradient(135deg, #ff9a2e, #ff8a00);
  border: none; color: #fff; letter-spacing: 4px;
  box-shadow: 0 10px 24px rgba(255, 154, 46, 0.4);
}
.primary:hover:not(:disabled) { box-shadow: 0 14px 30px rgba(255, 154, 46, 0.5); }
.primary:disabled { opacity: .5; cursor: not-allowed; }
.ghost {
  background: rgba(255, 255, 255, 0.65); border: 1px solid rgba(255, 255, 255, 0.9); color: #1a3a6b;
}
.ghost:hover { background: rgba(255, 255, 255, 0.85); }

/* ---- 底部说明 ---- */
.lock-notice { margin-top: 18px; font-size: 11.5px; line-height: 1.7; color: #5a76a8; }
.lock-notice p { margin-bottom: 8px; }
</style>
