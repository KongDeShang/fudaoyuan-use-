/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="stat-cards" :class="`stat-cards--${cols}`">
    <!-- v-activate 的值直接给 item.onClick：没有点击动作的卡片不该进 tab 序列 -->
    <div v-for="item in items" :key="item.label" class="stat-card" :class="{ 'stat-card--clickable': item.onClick }" v-activate="!!item.onClick" @click="item.onClick?.()">
      <div class="stat-card__icon" :style="{ background: item.bg || 'var(--accent-soft)' }">
        <el-icon :size="24" :color="item.color || 'var(--accent)'"><component :is="item.icon" /></el-icon>
      </div>
      <div class="stat-card__content">
        <div class="stat-card__value">
          <AnimatedNumber :value="item.value" :format="item.format" />
        </div>
        <div class="stat-card__label">{{ item.label }}</div>
        <div v-if="item.trend !== undefined" class="stat-card__trend" :class="trendClass(item.trend)">
          {{ item.trend > 0 ? '+' : '' }}{{ item.trend }}%
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import AnimatedNumber from './AnimatedNumber.vue'

defineProps({
  items: { type: Array, required: true },
  cols: { type: [Number, String], default: 4 }
})

function trendClass(trend) {
  if (trend > 0) return 'trend--up'
  if (trend < 0) return 'trend--down'
  return 'trend--flat'
}
</script>

<style scoped>
.stat-cards {
  display: grid;
  gap: 16px;
}
.stat-cards--2 { grid-template-columns: repeat(2, 1fr); }
.stat-cards--3 { grid-template-columns: repeat(3, 1fr); }
.stat-cards--4 { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
.stat-cards--5 { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }

.stat-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  background: var(--card, #fff);
  border-radius: var(--r, 16px);
  border: 1px solid var(--line, #e5e5e5);
  transition: border-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease);
  /* v2.9 C3：进入时错峰编排（80ms 阶梯），打开页面有一个"序列感"瞬间 */
  animation: stat-in 0.5s cubic-bezier(.22,1,.36,1) both;
}
.stat-card:nth-child(1) { animation-delay: 0.05s; }
.stat-card:nth-child(2) { animation-delay: 0.13s; }
.stat-card:nth-child(3) { animation-delay: 0.21s; }
.stat-card:nth-child(4) { animation-delay: 0.29s; }
.stat-card:nth-child(5) { animation-delay: 0.37s; }
@keyframes stat-in {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}
.stat-card--clickable { cursor: pointer; }
.stat-card--clickable:hover {
  border-color: var(--accent-soft, rgba(107,138,255,0.3));
  box-shadow: var(--sh);
}

.stat-card__icon {
  width: 48px;
  height: 48px;
  border-radius: var(--r-sm, 10px);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.stat-card__value {
  font-size: 28px;
  font-weight: 700;
  color: var(--text-1);
  line-height: 1;
}

.stat-card__label {
  font-size: 13px;
  color: var(--text-3);
  margin-top: 4px;
}

.stat-card__trend {
  font-size: 12px;
  font-weight: 600;
  margin-top: 4px;
}
.trend--up { color: var(--success-ink, #0b7a51); }
.trend--down { color: var(--danger-ink, #b33431); }
.trend--flat { color: var(--text-3); }

@media (max-width: 768px) {
  .stat-cards--2, .stat-cards--3, .stat-cards--4, .stat-cards--5 {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>