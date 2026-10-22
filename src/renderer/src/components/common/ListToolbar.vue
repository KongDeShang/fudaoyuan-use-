/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="list-toolbar">
    <div class="list-toolbar__left">
      <div v-if="$slots.search" class="list-toolbar__search"><slot name="search" /></div>
      <div v-if="$slots.filters" class="list-toolbar__filters"><slot name="filters" /></div>
    </div>
    <div v-if="$slots.actions" class="list-toolbar__actions"><slot name="actions" /></div>
  </div>
  <div v-if="$slots.chips || summary" class="list-toolbar__meta">
    <div class="list-toolbar__chips"><slot name="chips" /></div>
    <span v-if="summary" class="list-toolbar__summary">{{ summary }}</span>
  </div>
</template>

<script setup>
defineProps({
  summary: { type: String, default: '' }
})
</script>

<style scoped>
.list-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.list-toolbar__left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.list-toolbar__actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.list-toolbar__search { min-width: 240px; }
.list-toolbar__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 24px;
  margin: -4px 0 10px;
}
.list-toolbar__chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.list-toolbar__summary { margin-left: auto; font-size: 12px; color: var(--text-3); white-space: nowrap; }
@media (max-width: 720px) {
  .list-toolbar { align-items: stretch; }
  .list-toolbar__left, .list-toolbar__actions { width: 100%; }
  .list-toolbar__search { flex: 1; min-width: 0; }
}
</style>
