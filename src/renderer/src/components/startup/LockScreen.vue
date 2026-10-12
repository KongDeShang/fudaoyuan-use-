/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ==================================================
 *
 * 界面锁（2.3.2 视觉整合）
 * ----------------------
 * 视觉来自 lock_screen.html 原型：动态视频背景 + 左上品牌 + 右侧悬浮
 * 毛玻璃卡片（参考「矿山智工」样式）。功能逻辑保持不变：
 *   · 数字键盘输 PIN（防窥屏，4-6 位）
 *   · 首次设置：姓名（可选，只作标识、不参与鉴权）+ 两次输入 PIN
 *   · 已设 PIN：校验通过才进入；未设 PIN 且已引导：一键进入
 *   · PIN 校验在**主进程**（ebridge → lock.setPin / lock.verify）
 * 开发者信息不出现在这里（只在设置页产品详情可见）。
 */

<template>
  <div class="lock">
    <!-- 动态视频背景：自动循环、静音、铺满全屏（与 lock_screen.html 一致） -->
    <video class="lock-bg" autoplay muted loop playsinline>
      <source src="/lock_bg_dynamic.mp4" type="video/mp4">
    </video>

    <!-- 左上角：应用图标 + 名称 -->
    <div class="lock-brand">
      <img src="/lock_app_icon.png" alt="辅导员工作平台">
      <span class="lock-brand__name">辅导员工作平台</span>
    </div>

    <!-- 右侧悬浮毛玻璃卡片 -->
    <div class="lock-card">
      <div class="lock-card__head">
        <div class="lock-logo">
          <img src="/lock_app_icon.png" alt="">
        </div>
        <div class="lock-title-wrap">
          <h1 class="lock-title">辅导员工作平台</h1>
          <p class="lock-sub">{{ greeting }}</p>
        </div>
      </div>

      <!-- 已设过 PIN / 首次引导：姓名（可选）+ PIN 圆点 + 键盘 -->
      <template v-if="mode !== 'welcome'">
        <div v-if="mode === 'setup1'" class="lock-field">
          <label>姓名（可选）</label>
          <input
            v-model="name"
            type="text"
            maxlength="20"
            placeholder="姓名（例如：王建国）"
            aria-label="姓名（可选）"
          >
        </div>

        <div class="dots">
          <span v-for="i in 6" :key="i" :class="['dot', { on: pin.length >= i, err: shake }]"></span>
        </div>
        <transition name="shake">
          <p v-if="errorText" class="err">{{ errorText }}</p>
          <p v-else-if="mode === 'setup1'" class="hint">4-6 位数字 · 留空 / 点「跳过」可暂不设置</p>
        </transition>

        <div class="pad">
          <button v-for="k in ['1','2','3','4','5','6','7','8','9','','0','⌫']" :key="k"
            class="key" :disabled="!k" @click="press(k)">
            <span v-if="k === '⌫'" class="back">⌫</span>
            <template v-else>{{ k }}</template>
          </button>
        </div>
      </template>
      <!-- 已选择跳过 PIN（非首次）：只需一键进入 -->
      <div v-else class="welcome-in">
        <button class="primary big" @click="finish">进入工作台</button>
      </div>

      <div class="lock-actions">
        <button v-if="mode === 'enter' && !hasPin" class="ghost" @click="finish">跳过，暂不设置</button>
        <template v-else-if="mode === 'setup1'">
          <button class="ghost" @click="finish">跳过</button>
          <button class="primary" :disabled="pin.length < 4" @click="goSetup2">下一步</button>
        </template>
        <template v-else-if="mode === 'setup2'">
          <button class="ghost" @click="resetSetup">重来</button>
          <button class="primary" :disabled="pin.length < 4" @click="confirmSetup">确认设置</button>
        </template>
        <template v-else-if="mode === 'enter'">
          <button class="primary" :disabled="pin.length < 4" @click="unlock">解锁</button>
        </template>
      </div>

      <!-- 说明文字：只出现在首次设置时；输 PIN 解锁的常态下不打扰 -->
      <div v-if="mode === 'setup1' || mode === 'setup2'" class="lock-notice">
        <p>锁的是界面：启动时要输 PIN，钥匙走开后别人翻不了台账。它不是文件加密（本机数据库文件仍可被 SQLite 工具直接打开），姓名也只作标识、不做权限拦截。</p>
        <p>跳过后随时可在「设置 → 应用锁」里再开，姓名可以稍后在设置页补上。</p>
      </div>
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
    // 已设 PIN → 输 PIN；已看完引导且跳过 PIN → 纯进入；首次 → 提供设置 PIN 或跳过。
    const mode = ref(props.hasPin ? 'enter' : props.onboarded ? 'welcome' : 'setup1')
    const errorText = ref('')
    const shake = ref(false)
    // 姓名（可选）：只作标识、不做权限拦截；首次设置时存进 settings。
    const name = ref(String((store.settings && store.settings.lockName) || ''))
    let firstPin = ''

    const greeting = computed(() => {
      if (mode.value === 'setup1') return '设置 4-6 位 PIN（可选）'
      if (mode.value === 'setup2') return '再输一次确认 PIN'
      if (mode.value === 'welcome') return '未设置 PIN · 点击进入工作台'
      const n = String(name.value || '').trim()
      return n ? `欢迎回来，${n}` : '输入 PIN 进入工作台'
    })

    function press(k) {
      if (errorText.value) errorText.value = ''
      if (k === '⌫') { pin.value = pin.value.slice(0, -1); return }
      if (pin.value.length >= 6) return
      pin.value += k
    }

    async function unlock() {
      const r = await verifyLockPin(pin.value)
      if (r && r.ok) { emit('unlocked'); return }
      fail('PIN 不正确，请重试')
    }

    function goSetup2() { firstPin = pin.value; pin.value = ''; mode.value = 'setup2' }
    function resetSetup() { pin.value = ''; errorText.value = ''; mode.value = 'setup1' }
    async function confirmSetup() {
      if (pin.value !== firstPin) { fail('两次输入不一致，请重来'); pin.value = ''; mode.value = 'setup1'; return }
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

    return { pin, mode, name, errorText, shake, greeting, press, unlock, goSetup2, resetSetup, confirmSetup, finish }
  }
}
</script>

<style scoped>
/* ---- 视觉令牌（来自 lock_screen.html） ---- */
.lock {
  position: fixed; inset: 0; z-index: 9998;
  overflow: hidden;
  font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #1a3a6b;
}

/* ---- 动态视频背景 ---- */
.lock-bg {
  position: absolute; top: 0; left: 0;
  width: 100%; height: 100%;
  object-fit: cover;
  z-index: 0;
}

/* ---- 左上角品牌标识 ---- */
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

/* ---- 右侧悬浮毛玻璃卡片 ---- */
.lock-card {
  position: absolute; top: 50%; right: 6%;
  transform: translateY(-50%);
  width: 340px; padding: 24px 26px 22px;
  z-index: 10;
  background: rgba(255, 255, 255, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 24px;
  backdrop-filter: blur(20px) saturate(1.4);
  -webkit-backdrop-filter: blur(20px) saturate(1.4);
  box-shadow: 0 20px 50px rgba(30, 80, 160, 0.18);
  animation: cardIn .7s cubic-bezier(.2, .9, .3, 1.1) both;
}
@keyframes cardIn { from { opacity: 0; transform: translateY(26px) scale(.97) } to { opacity: 1; transform: none } }

.lock-card__head { display: flex; align-items: center; gap: 14px; margin-bottom: 22px; }
.lock-logo {
  width: 48px; height: 48px; border-radius: 12px; overflow: hidden;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(255, 154, 46, 0.4);
}
.lock-logo img { width: 100%; height: 100%; object-fit: cover; }
.lock-title-wrap h1 { font-size: 21px; color: #1a3a6b; font-weight: 700; letter-spacing: 1px; margin: 0; }
.lock-sub { font-size: 12px; color: #4a6a9b; margin-top: 4px; }

/* ---- 姓名（可选） ---- */
.lock-field { margin-bottom: 16px; }
.lock-field label {
  display: block; font-size: 13px; color: #1a3a6b; margin-bottom: 7px; font-weight: 500;
}
.lock-field input {
  width: 100%; padding: 12px 14px; font-size: 14px; color: #2c4a7c;
  background: rgba(255, 255, 255, 0.45);
  border: 1px solid rgba(255, 255, 255, 0.7); border-radius: 12px; outline: none;
  transition: all .2s;
}
.lock-field input::placeholder { color: #7a9bc4; }
.lock-field input:focus { border-color: #ff9a2e; background: rgba(255, 255, 255, 0.6); }

/* ---- PIN 圆点 ---- */
.dots { display: flex; justify-content: center; gap: 16px; margin-bottom: 12px; }
.dot {
  width: 15px; height: 15px; border-radius: 50%;
  background: rgba(255, 255, 255, 0.35); border: 1.5px solid rgba(26, 58, 107, 0.3);
  transition: .18s;
}
.dot.on { background: linear-gradient(135deg, #ff9a2e, #ff8a00); border-color: transparent; box-shadow: 0 0 12px rgba(255, 154, 46, 0.7); transform: scale(1.12); }
.dot.err { background: #f43f5e; border-color: transparent; box-shadow: 0 0 12px rgba(244, 63, 94, 0.6); }
.err { color: #f43f5e; font-size: 12.5px; margin-bottom: 8px; min-height: 18px; text-align: center; }
.hint { color: #5a76a8; font-size: 12px; margin-bottom: 8px; min-height: 18px; text-align: center; }

/* ---- 数字键盘 ---- */
.pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 6px 0 16px; }
.key {
  height: 52px; border-radius: 14px; border: 1px solid rgba(255, 255, 255, 0.7);
  background: rgba(255, 255, 255, 0.5); color: #1a3a6b; font-size: 19px; font-weight: 700;
  cursor: pointer; transition: .16s; box-shadow: 0 6px 16px rgba(30, 80, 160, 0.1);
}
.key:hover:not(:disabled) { transform: translateY(-2px); border-color: rgba(255, 154, 46, 0.6); box-shadow: 0 10px 22px rgba(255, 154, 46, 0.25); }
.key:active:not(:disabled) { transform: translateY(0) scale(.96); }
.key:disabled { opacity: 0; cursor: default; }
.back { font-size: 21px; line-height: 1; }

/* ---- 按钮 ---- */
.lock-actions { display: flex; justify-content: center; gap: 12px; }
.lock-actions button {
  flex: 1; padding: 11px 0; border-radius: 12px; font-size: 14px; font-weight: 600;
  cursor: pointer; transition: .18s;
}
.welcome-in { margin: 8px 0 16px; }
.welcome-in .primary.big { width: 100%; padding: 14px 0; font-size: 16px; }
.ghost { background: rgba(255, 255, 255, 0.6); border: 1px solid rgba(255, 255, 255, 0.7); color: #1a3a6b; }
.ghost:hover { background: #fff; box-shadow: 0 8px 18px rgba(30, 80, 160, 0.18); }
.primary { background: linear-gradient(135deg, #ff9a2e, #ff8a00); border: none; color: #fff; letter-spacing: 2px; box-shadow: 0 10px 24px rgba(255, 154, 46, 0.4); }
.primary:hover:not(:disabled) { box-shadow: 0 14px 30px rgba(255, 154, 46, 0.5); }
.primary:disabled { opacity: .5; cursor: not-allowed; }

/* ---- 底部说明 ---- */
.lock-notice { margin-top: 18px; font-size: 11.5px; line-height: 1.7; color: #4a6a9b; }
.lock-notice p { margin-bottom: 8px; }

.shake-enter-active { animation: shake .5s; }
@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }
</style>
