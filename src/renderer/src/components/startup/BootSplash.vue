/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="boot" v-activate @click="skip">
    <div class="boot-bg">
      <span class="glow g1"></span><span class="glow g2"></span><span class="glow g3"></span>
      <div class="grid"></div>
    </div>

    <div class="boot-core">
      <div class="logo-zone">
        <span class="ring r1"></span>
        <span class="ring r2"></span>
        <span class="ring r3"></span>
        <span class="orbit"></span>
        <div class="logo">
          <BrandMark size="lg" />
        </div>
      </div>

      <h1 class="boot-title"><span>{{ bootTitle }}</span></h1>
      <p class="boot-sub">{{ bootSub }}</p>

      <div class="boot-load">
        <div class="bar"><i :style="{ width: pct + '%' }"></i></div>
        <span class="pct">{{ pct }}%</span>
      </div>

      <span class="boot-tip">点击任意处跳过</span>
    </div>
  </div>
</template>

<script>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import BrandMark from './BrandMark.vue'
import { PRODUCT_CAPABILITIES } from '../../features/productContext'

export default {
  name: 'BootSplash',
  components: { BrandMark },
  props: {
    // true = 托盘热还原的短版；false = 冷启动完整版
    // 完整版从 2.6s 收到 1.8s：动画仍完整出现，但不把每次启动拖成三秒。
    quick: { type: Boolean, default: false }
  },
  emits: ['done'],
  setup(props, { emit }) {
    const pct = ref(0)
    // 开机动画按产品形态区分：班委端不再显示「辅导员工作平台」。
    const isCadre = PRODUCT_CAPABILITIES.isCadre
    const bootTitle = PRODUCT_CAPABILITIES.productName
    const bootSub = isCadre
      ? 'class-cadre-workbench · 班干部专用离线 AI 工作台'
      : 'edu-workbench · 辅导员专用离线 AI 工作台'
    let timer = null
    let raf = null
    const DURATION = props.quick ? 900 : 1800

    function start() {
      const t0 = performance.now()
      const tick = (now) => {
        const p = Math.min((now - t0) / DURATION, 1)
        pct.value = Math.round(p * 100)
        if (p < 1) {
          raf = requestAnimationFrame(tick)
        } else {
          finish()
        }
      }
      timer = setTimeout(finish, DURATION)
      raf = requestAnimationFrame(tick)
    }
    function finish() {
      stop()
      emit('done')
    }
    function stop() {
      if (timer) clearTimeout(timer)
      if (raf) cancelAnimationFrame(raf)
    }
    function skip() {
      finish()
    }
    onMounted(start)
    onBeforeUnmount(stop)
    return { pct, skip, bootTitle, bootSub }
  }
}
</script>

<style scoped>
.boot {
  position: fixed; inset: 0; z-index: 9999;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  background:
    radial-gradient(ellipse at 18% 24%, rgba(78, 153, 255, 0.28), transparent 42%),
    radial-gradient(ellipse at 76% 74%, rgba(79, 215, 199, 0.18), transparent 40%),
    linear-gradient(135deg, #edf4ff 0%, #e3eeff 44%, #eef8ff 100%);
  overflow: hidden; cursor: pointer;
  color: #0b1b3a;
}
.boot-bg { position: absolute; inset: 0; pointer-events: none }
.glow { position: absolute; border-radius: 50%; filter: blur(60px); opacity: .55; animation: float 6s ease-in-out infinite }
.g1 { width: 420px; height: 420px; left: 6%; top: 12%; background: radial-gradient(circle,#38bdf8,transparent 70%) }
.g2 { width: 520px; height: 520px; right: 4%; bottom: 8%; background: radial-gradient(circle,#1677ff,transparent 70%); animation-delay: 1.4s }
.g3 { width: 340px; height: 340px; left: 46%; top: 62%; background: radial-gradient(circle,#22d3ee,transparent 70%); animation-delay: 2.4s }
@keyframes float { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-26px)} }
.grid {
  position: absolute; inset: 0; opacity: .5;
  background-image: linear-gradient(rgba(22,119,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(22,119,255,.08) 1px,transparent 1px);
  background-size: 54px 54px;
  -webkit-mask-image: radial-gradient(70% 65% at 50% 45%,#000,transparent 80%);
  mask-image: radial-gradient(70% 65% at 50% 45%,#000,transparent 80%);
}

.boot-core { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; text-align: center }

.logo-zone { position: relative; width: 200px; height: 200px; display: grid; place-items: center; margin-bottom: 26px }
.logo { position: relative; z-index: 3; animation: logoIn .9s cubic-bezier(.2,.9,.3,1.2) both }
@keyframes logoIn { from { opacity: 0; transform: scale(.6) translateY(20px) } to { opacity: 1; transform: none } }
.ring { position: absolute; border-radius: 50%; border: 1.5px solid rgba(22,119,255,.35) }
.r1 { width: 200px; height: 200px; animation: spin 5s linear infinite }
.r2 { width: 158px; height: 158px; border-color: rgba(56,189,248,.4); border-style: dashed; animation: spinRev 7s linear infinite }
.r3 { width: 230px; height: 230px; border-color: rgba(22,119,255,.16); animation: pulseR 3.2s ease-in-out infinite }
@keyframes spin { to { transform: rotate(360deg) } }
@keyframes spinRev { to { transform: rotate(-360deg) } }
@keyframes pulseR { 0%,100%{ transform: scale(1); opacity:.6 } 50%{ transform: scale(1.12); opacity:1 } }
.orbit { position: absolute; width: 232px; height: 232px; animation: spin 4s linear infinite }
.orbit::before { content:""; position:absolute; top:-4px; left:50%; width:9px; height:9px; margin-left:-4.5px; border-radius:50%; background:linear-gradient(135deg,#1677ff,#38bdf8); box-shadow:0 0 14px rgba(22,119,255,.9) }

.boot-title { font-size: 42px; font-weight: 800; letter-spacing: 2px; line-height: 1.1; margin: 0 }
.boot-title span {
  background: linear-gradient(120deg,#1677ff,#38bdf8,#22d3ee);
  -webkit-background-clip: text; background-clip: text; color: transparent;
  animation: titleIn 1s ease both;
}
@keyframes titleIn { from { opacity:0; transform: translateY(14px) } to { opacity:1; transform:none } }
.boot-sub { margin-top: 12px; font-size: 14px; color: #42547a; letter-spacing: .4px }

.boot-load { margin-top: 30px; width: 260px; display: flex; align-items: center; gap: 12px }
.bar { flex: 1; height: 6px; border-radius: 6px; background: rgba(22,119,255,.14); overflow: hidden }
.bar i { display: block; height: 100%; border-radius: 6px; background: linear-gradient(90deg,#1677ff,#38bdf8); box-shadow: 0 0 14px rgba(56,189,248,.8); transition: width .12s linear }
.pct { font-size: 12px; font-weight: 700; color: #1677ff; min-width: 34px; text-align: right }

.boot-tip { margin-top: 18px; font-size: 12px; color: #87a0c8; opacity: 0; animation: tipIn 1.4s .9s ease forwards }
@keyframes tipIn { to { opacity: .9 } }
</style>
