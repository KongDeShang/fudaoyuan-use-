/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="filter-bar">
    <div v-if="scope" class="filter-bar__scope">{{ scope }}</div>
    <div class="filter-bar__controls"><slot /><slot name="presets" /></div>
    <div v-if="chips.length || summary" class="filter-bar__meta">
      <div class="filter-bar__chips">
      <button
        v-for="chip in chips"
        :key="chip.key"
        type="button"
        class="filter-bar__chip"
        :aria-label="`清除筛选：${chip.label}`"
        @click="$emit('remove', chip.key)"
      >
        {{ chip.label }}<span aria-hidden="true">×</span>
      </button>
        <button v-if="chips.length" type="button" class="filter-bar__clear" @click="$emit('clear')">清除筛选</button>
      </div>
      <span v-if="summary" class="filter-bar__summary" aria-live="polite">{{ summary }}</span>
    </div>
  </div>
</template>

<script setup>
defineProps({
  chips: { type: Array, default: () => [] },
  summary: { type: String, default: '' },
  scope: { type: String, default: '' }
})
defineEmits(['remove', 'clear'])
</script>

<style scoped>
.filter-bar { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.filter-bar__controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.filter-bar__scope { font-size: 12px; color: var(--text-3); }
.filter-bar__meta { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.filter-bar__chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.filter-bar__summary { font-size: 12px; color: var(--text-3); white-space: nowrap; }
.filter-bar__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--accent-line);
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 12px;
  line-height: 20px;
  color: var(--text-2);
  background: var(--accent-soft);
  cursor: pointer;
}
.filter-bar__chip:hover { color: var(--text-1); }
.filter-bar__clear { border: 0; background: transparent; color: var(--text-3); font-size: 12px; cursor: pointer; }
.filter-bar__clear:hover { color: var(--text-1); }
</style>
