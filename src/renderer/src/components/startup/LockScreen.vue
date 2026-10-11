/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="lock">
    <div class="lock-bg">
      <span class="glow g1"></span><span class="glow g2"></span><span class="glow g3"></span>
      <div class="grid"></div>
    </div>

    <div class="lock-card">
      <BrandMark size="md" class="lock-logo" />
      <h1 class="lock-title">辅导员工作平台</h1>
      <p class="lock-sub" v-if="mode === 'enter'">输入 PIN 进入工作台</p>
      <p class="lock-sub" v-else-if="mode === 'setup1'">设置 4-6 位 PIN（可选）</p>
      <p class="lock-sub" v-else-if="mode === 'setup2'">再输一次确认 PIN</p>
      <p class="lock-sub" v-else>未设置 PIN · 点击进入工作台</p>

      <!-- 已设过 PIN / 首次引导：显示 PIN 圆点与键盘 -->
      <template v-if="mode !== 'welcome'">
        <div class="dots">
          <span v-for="i in 6" :key="i" :class="['dot', { on: pin.length >= i, err: shake }]"></span>
        </div>
        <transition name="shake">
          <p v-if="errorText" class="err">{{ errorText }}</p>
          <p v-else-if="mode === 'setup1'" class="hint">4-6 位数字 · 留空 / 点「跳过」可暂不设置</p>
        </transition>

        <!-- 数字键盘 -->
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
    </div>
  </div>
</template>

<script>
import { ref } from 'vue'
import BrandMark from './BrandMark.vue'
import { setLockPin, verifyLockPin } from '../../utils/ebridge'

export default {
  name: 'LockScreen',
  components: { BrandMark },
  props: {
    hasPin: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false }
  },
  emits: ['unlocked'],
  setup(props, { emit }) {
    const pin = ref('')
    // 已设 PIN → 输 PIN；已看完引导且跳过 PIN → 纯进入；首次 → 提供设置 PIN 或跳过。
    const mode = ref(props.hasPin ? 'enter' : props.onboarded ? 'welcome' : 'setup1')
    const errorText = ref('')
    const shake = ref(false)
    let firstPin = ''

    function press(k) {
      if (errorText.value) errorText.value = ''
      if (k === '⌫') { pin.value = pin.value.slice(0, -1); return }
      if (pin.value.length >= 6) return
      pin.value += k
      // 4–6 位，由按钮提交（不自动触发，避免 4/5 位时误判完成）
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
      if (r && r.ok) emit('unlocked')
      else fail('设置失败，请重试')
    }

    function fail(msg) {
      errorText.value = msg
      shake.value = true
      setTimeout(() => (shake.value = false), 500)
      pin.value = ''
    }
    function finish() { emit('unlocked') }

    return { pin, mode, errorText, shake, press, unlock, goSetup2, resetSetup, confirmSetup, finish }
  }
}
</script>

<style scoped>
.lock {
  position: fixed; inset: 0; z-index: 9998;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(165deg, #eef4ff 0%, #e7f1ff 45%, #ddeaff 100%);
  overflow: hidden; color: #0b1b3a;
}
.lock-bg { position: absolute; inset: 0; pointer-events: none }
.glow { position: absolute; border-radius: 50%; filter: blur(58px); opacity: .5; animation: float 7s ease-in-out infinite }
.g1 { width: 380px; height: 380px; left: 8%; top: 10%; background: radial-gradient(circle,#38bdf8,transparent 70%) }
.g2 { width: 460px; height: 460px; right: 6%; bottom: 6%; background: radial-gradient(circle,#1677ff,transparent 70%); animation-delay: 1.6s }
.g3 { width: 300px; height: 300px; left: 52%; top: 60%; background: radial-gradient(circle,#22d3ee,transparent 70%); animation-delay: 2.6s }
@keyframes float { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-22px)} }
.grid { position: absolute; inset: 0; opacity: .45;
  background-image: linear-gradient(rgba(22,119,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(22,119,255,.08) 1px,transparent 1px);
  background-size: 54px 54px;
  -webkit-mask-image: radial-gradient(70% 65% at 50% 42%,#000,transparent 82%);
  mask-image: radial-gradient(70% 65% at 50% 42%,#000,transparent 82%); }

.lock-card {
  position: relative; z-index: 2; width: 360px;
  background: rgba(255,255,255,.78); backdrop-filter: blur(18px);
  border: 1px solid rgba(22,119,255,.16); border-radius: 26px;
  padding: 30px 26px 22px; text-align: center;
  box-shadow: 0 34px 80px rgba(16,88,180,.22);
  animation: cardIn .7s cubic-bezier(.2,.9,.3,1.1) both;
}
@keyframes cardIn { from { opacity:0; transform: translateY(26px) scale(.97) } to { opacity:1; transform:none } }
.lock-logo { margin-bottom: 12px; animation: logoPop .8s .15s both }
@keyframes logoPop { from { transform: scale(.7) } to { transform: scale(1) } }
.lock-title { font-size: 22px; font-weight: 800; letter-spacing: 1px; margin: 0 }
.lock-sub { margin: 6px 0 20px; font-size: 13.5px; color: #42547a }

.dots { display: flex; justify-content: center; gap: 16px; margin-bottom: 14px }
.dot { width: 15px; height: 15px; border-radius: 50%; background: rgba(22,119,255,.14); border: 1.5px solid rgba(22,119,255,.35); transition: .18s }
.dot.on { background: linear-gradient(135deg,#1677ff,#38bdf8); border-color: transparent; box-shadow: 0 0 12px rgba(22,119,255,.7); transform: scale(1.12) }
.dot.err { background: #f43f5e; border-color: transparent; box-shadow: 0 0 12px rgba(244,63,94,.6) }
.err { color: #f43f5e; font-size: 12.5px; margin-bottom: 8px; min-height: 18px }
.hint { color: #87a0c8; font-size: 12px; margin-bottom: 8px; min-height: 18px }

.pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 6px 0 16px }
.key {
  height: 52px; border-radius: 14px; border: 1px solid rgba(22,119,255,.18);
  background: #fff; color: #0b1b3a; font-size: 19px; font-weight: 700;
  cursor: pointer; transition: .16s; box-shadow: 0 6px 16px rgba(16,88,180,.08);
}
.key:hover:not(:disabled) { transform: translateY(-2px); border-color: rgba(22,119,255,.5); box-shadow: 0 10px 22px rgba(22,119,255,.2) }
.key:active:not(:disabled) { transform: translateY(0) scale(.96) }
.key:disabled { opacity: 0; cursor: default }
.back { font-size: 21px; line-height: 1 }

.lock-actions { display: flex; justify-content: center; gap: 12px }
.lock-actions button {
  flex: 1; padding: 11px 0; border-radius: 12px; font-size: 14px; font-weight: 700; cursor: pointer; transition: .18s;
}
.welcome-in { margin: 8px 0 16px }
.welcome-in .primary.big { width: 100%; padding: 14px 0; font-size: 16px }
.ghost { background: rgba(255,255,255,.8); border: 1px solid rgba(22,119,255,.3); color: #1677ff }
.ghost:hover { background: #fff; box-shadow: 0 8px 18px rgba(22,119,255,.18) }
.primary { background: linear-gradient(120deg,#1677ff,#2ea8f8); border: none; color: #fff; box-shadow: 0 10px 24px rgba(22,119,255,.34) }
.primary:hover:not(:disabled) { box-shadow: 0 14px 30px rgba(56,189,248,.42) }
.primary:disabled { opacity: .5; cursor: not-allowed }

.shake-enter-active { animation: shake .5s }
@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }
</style>
