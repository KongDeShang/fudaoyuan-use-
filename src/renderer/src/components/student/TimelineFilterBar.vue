/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="timeline-filter">
    <label class="timeline-filter__module">
      <span class="timeline-filter__sr">模块</span>
      <select
        :value="module"
        aria-label="筛选时间线模块"
        @change="$emit('update:module', $event.target.value)"
      >
        <option v-for="item in TIMELINE_MODULES" :key="item.key" :value="item.key">
          {{ item.label }}
        </option>
      </select>
    </label>
    <div class="timeline-filter__ranges" role="group" aria-label="筛选时间范围">
      <button
        v-for="item in TIMELINE_RANGES"
        :key="item.key"
        type="button"
        class="timeline-filter__range"
        :class="{ 'is-on': range === item.key }"
        @click="$emit('update:range', item.key)"
      >
        {{ item.label }}
      </button>
    </div>
    <span class="timeline-filter__count">{{ count }} 条</span>
  </div>
</template>

<script setup>
import { TIMELINE_MODULES, TIMELINE_RANGES } from '../../utils/studentProfileInsights'

defineProps({
  module: { type: String, default: '' },
  range: { type: String, default: 'all' },
  count: { type: Number, default: 0 }
})
defineEmits(['update:module', 'update:range'])
</script>

<style scoped>
.timeline-filter {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  flex-wrap: wrap;
  margin: 4px 0 12px;
}
.timeline-filter__module {
  position: relative;
}
.timeline-filter__module select {
  height: 28px;
  padding: 0 28px 0 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--card);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.timeline-filter__module select:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.timeline-filter__ranges {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--card-2, #f3f4f7);
}
.timeline-filter__range {
  border: 0;
  border-radius: 6px;
  padding: 4px 9px;
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.timeline-filter__range:hover { color: var(--text-1); }
.timeline-filter__range.is-on {
  background: var(--card);
  color: var(--text-1);
  box-shadow: 0 1px 2px rgba(0, 0, 0, .06);
}
.timeline-filter__range:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.timeline-filter__count {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--text-mute);
  font-variant-numeric: tabular-nums;
}
.timeline-filter__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
