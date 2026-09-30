<template>
  <div class="insight-card" :class="`insight-card--${variant}`">
    <div class="insight-card__header">
      <el-icon :size="16"><component :is="icon" /></el-icon>
      <span class="insight-card__title">{{ title }}</span>
    </div>
    <div class="insight-card__body">
      <slot />
    </div>
  </div>
</template>

<script setup>
defineProps({
  title: { type: String, required: true },
  icon: { type: [String, Object], default: 'InfoFilled' },
  variant: { type: String, default: 'default' } // default, warning, success, danger
})
</script>

<style scoped>
.insight-card {
  padding: 16px;
  border-radius: var(--r, 16px);
  border: 1px solid var(--line);
  background: var(--card);
  transition: border-color var(--dur), background var(--dur), box-shadow var(--dur);
}
.insight-card:hover { box-shadow: 0 2px 8px rgba(0,0,0,.06); }
.insight-card--warning {
  border-color: var(--warn-line);
  background: var(--warn-soft);
}
.insight-card--success {
  border-color: var(--ok-line);
  background: var(--ok-soft);
}
.insight-card--danger {
  border-color: var(--danger-line);
  background: var(--danger-soft);
}

.insight-card__header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  color: var(--text-2);
}
.insight-card__title {
  font-size: 13px;
  font-weight: 600;
}
</style>