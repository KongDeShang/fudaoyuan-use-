/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="brand-mark" :class="`bm--${size}`">
    <div class="bm-tile" :style="{ background: tint }">
      <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <!-- 学士帽：帽板 + 帽身 + 流苏 -->
        <path d="M7 26 L32 15 L57 26 L32 37 Z" fill="#fff" />
        <path d="M12 30.5 V39 Q32 49.5 52 39 V30.5 L32 39 Z" fill="#eaf2ff" />
        <!-- 流苏 -->
        <path d="M32 15 V9" stroke="#fff" stroke-width="2.4" stroke-linecap="round" />
        <circle cx="32" cy="7" r="2" fill="#bcd6ff" />
        <!-- 对勾 -->
        <path d="M22 43 L30 51 L45 35" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span class="bm-sheen"></span>
    </div>
  </div>
</template>

<script>
export default {
  name: 'BrandMark',
  props: {
    size: { type: String, default: 'md' }, // xs | sm | md | lg
    tint: { type: String, default: 'linear-gradient(135deg,#1677ff,#38bdf8)' }
  }
}
</script>

<style scoped>
.brand-mark { display: inline-flex }
.bm-tile {
  position: relative;
  border-radius: 24%;
  display: grid;
  place-items: center;
  overflow: hidden;
  box-shadow: 0 14px 38px rgba(22,119,255,.35);
  isolation: isolate;
}
.bm-tile svg { width: 72%; height: 72%; display: block }
.bm-sheen {
  position: absolute; inset: 0; z-index: 1; pointer-events: none;
  background: linear-gradient(120deg, transparent 38%, rgba(255,255,255,.55) 50%, transparent 62%);
  transform: translateX(-140%);
  animation: bmSheen 3.2s ease-in-out 1;
}
@keyframes bmSheen { 55%,100% { transform: translateX(140%) } }
.bm--xs .bm-tile { width: 28px; height: 28px; border-radius: 8px }
.bm--sm .bm-tile { width: 44px; height: 44px }
.bm--md .bm-tile { width: 64px; height: 64px }
.bm--lg .bm-tile { width: 104px; height: 104px }
</style>
