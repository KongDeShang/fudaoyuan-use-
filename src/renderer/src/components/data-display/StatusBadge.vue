<template>
  <span class="status-badge" :class="`status-badge--${variant}`">
    <span v-if="dot" class="status-badge__dot" />
    {{ label }}
  </span>
</template>

<script setup>
defineProps({
  label: { type: String, required: true },
  variant: { type: String, default: 'default' }, // default, success, warning, danger, info
  dot: { type: Boolean, default: false }
})
</script>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 10px;
  border-radius: var(--r-pill, 999px);
  font-size: 12px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
}

.status-badge--default {
  background: var(--card-2, #f5f5f5);
  color: var(--text-2);
}
.status-badge--success {
  background: var(--ok-soft);
  color: var(--success-ink, #0b7a51);
}
.status-badge--warning {
  background: var(--warn-soft);
  color: var(--warn-ink, #8a5d0a);
}
.status-badge--danger {
  background: var(--danger-soft);
  color: var(--danger-ink, #b33431);
}
.status-badge--info {
  background: var(--accent-soft, rgba(107,138,255,0.12));
  color: var(--info-ink, #3d5f9c);
}

.status-badge__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
</style>