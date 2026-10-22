/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <header class="page-header unified-page-header">
    <div class="unified-page-header__main">
      <div class="unified-page-header__titleline">
        <h2 class="page-title">{{ title }}</h2>
        <span v-if="status" class="unified-page-header__status">{{ status }}</span>
      </div>
      <p v-if="subtitle" class="page-sub">{{ subtitle }}</p>
      <slot name="meta" />
    </div>
    <slot name="actions" />
  </header>
</template>

<script setup>
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  status: { type: String, default: '' }
})
</script>

<style scoped>
.unified-page-header {
  align-items: flex-start;
  gap: 16px;
}
.unified-page-header__main { min-width: 0; flex: 1; }
.unified-page-header__titleline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.unified-page-header__status {
  font-size: 12px;
  line-height: 20px;
  color: var(--text-3);
  padding: 1px 9px;
  border-radius: 999px;
  background: var(--card-2);
  border: 1px solid var(--line);
}
@media (max-width: 720px) {
  .unified-page-header { flex-direction: column; align-items: stretch; }
}
</style>
