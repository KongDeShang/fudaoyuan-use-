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
    <!-- 动态视频背景：自动循环、静音、铺满全屏 -->
    <video class="lock-bg" autoplay muted loop playsinline>
      <source src="/lock_bg_dynamic.mp4" type="video/mp4">
    </video>

    <!-- 左上角：应用图标 + 名称（应用级品牌，保留） -->
    <div class="lock-brand">
      <img src="/lock_app_icon.png" alt="辅导员工作平台">
      <span class="lock-brand__name">辅导员工作平台</span>
    </div>

    <!-- 右侧天蓝色透明毛玻璃卡片（对齐参考图布局，卡片内不放品牌） -->
    <div class="lock-card">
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
          <button class="primary" :disabled="!canEnable" @click="confirmSetup">启用并进入</button>
          <button class="ghost" @click="finish">跳过，先不设锁</button>
        </div>

        <div class="lock-notice">
          <p>锁的是界面：启动时要输 PIN，钥匙走开后别人翻不了台账。它不是文件加密（本机数据库文件仍可被 SQLite 工具直接打开），姓名也只作标识、不做权限拦截。</p>
          <p>跳过后随时可在「设置 → 应用锁」里再开，姓名可以稍后在设置页补上。</p>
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
            @input="sanitizePin"
            @keyup.enter="unlock"
          >
        </div>
        <p class="err">{{ errorText }}</p>
        <div class="lock-actions">
          <button class="primary" :disabled="pin.length < 4" @click="unlock">解锁</button>
          <button v-if="!hasPin" class="ghost" @click="finish">跳过，暂不设置</button>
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
import { ref, computed } from 'vue'
import { useAppStore } from '../../stores/appStore'
import { setLockPin, verifyLockPin } from '../../utils/ebridge'

export default {
  name: 'LockScreen',
  props: {
    hasPin: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false }
  },
  emits: ['unlocked'],
  setup(props, { emit }) {
    const store = useAppStore()
    const pin = ref('')
    const pin2 = ref('')
    // 已设 PIN → 输 PIN；已看完引导且跳过 PIN → 纯进入；首次 → 三框设置。
    const mode = ref(props.hasPin ? 'enter' : props.onboarded ? 'welcome' : 'setup1')
    const errorText = ref('')
    const shake = ref(false)
    // 姓名（可选）：只作标识、不做权限拦截；首次设置时存进 settings。
    const name = ref(String((store.settings && store.settings.lockName) || ''))

    const greeting = computed(() => {
      if (mode.value === 'setup1') return '首次使用 · 为本机设一把界面锁'
      if (mode.value === 'welcome') return '未设置 PIN · 点击进入工作台'
      const n = String(name.value || '').trim()
      return n ? `欢迎回来，${n}` : '输入 PIN 进入工作台'
    })

    /** PIN 只允许数字，最多 6 位 */
    function sanitizePin() {
      pin.value = String(pin.value || '').replace(/\D/g, '').slice(0, 6)
      if (errorText.value) errorText.value = ''
    }
    function sanitizePin2() {
      pin2.value = String(pin2.value || '').replace(/\D/g, '').slice(0, 6)
      if (errorText.value) errorText.value = ''
    }

    /** 「启用并进入」可用：两次 PIN 均 4-6 位且一致 */
    const canEnable = computed(() => /^\d{4,6}$/.test(pin.value) && pin.value === pin2.value)

    async function unlock() {
      if (!/^\d{4,6}$/.test(pin.value)) { fail('PIN 需为 4-6 位数字'); return }
      const r = await verifyLockPin(pin.value)
      if (r && r.ok) { emit('unlocked'); return }
      fail('PIN 不正确，请重试')
    }

    async function confirmSetup() {
      if (!/^\d{4,6}$/.test(pin.value)) { fail('PIN 需为 4-6 位数字'); return }
      if (pin.value !== pin2.value) { fail('两次输入不一致，请重来'); pin2.value = ''; return }
      const r = await setLockPin(pin.value)
      if (r && r.ok) {
        const n = String(name.value || '').trim()
        if (n && store.settings && store.settings.lockName !== n) {
          store.settings = { ...store.settings, lockName: n }
          store.markDirty('settings')
        }
        emit('unlocked')
      } else fail('设置失败，请重试')
    }

    function fail(msg) {
      errorText.value = msg
      shake.value = true
      setTimeout(() => (shake.value = false), 500)
      pin.value = ''
    }
    function finish() { emit('unlocked') }

    return { pin, pin2, mode, name, errorText, shake, greeting, canEnable, sanitizePin, sanitizePin2, unlock, confirmSetup, finish }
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
.shake-enter-active { animation: shake .5s; }
@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }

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
