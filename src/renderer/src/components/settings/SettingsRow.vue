/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="settings-row" :class="[`is-${tone}`, { 'is-clickable': clickable }]">
    <div class="settings-row__copy">
      <span class="settings-row__label">{{ label }}</span>
      <span v-if="description" class="settings-row__description">{{ description }}</span>
    </div>

    <div class="settings-row__value">
      <slot name="value">{{ value }}</slot>
    </div>

    <div v-if="$slots.action || actionLabel" class="settings-row__action">
      <slot name="action">
        <button
          type="button"
          class="settings-row__button"
          :aria-label="actionAriaLabel || `${actionLabel}：${label}`"
          :aria-expanded="expanded == null ? undefined : String(expanded)"
          :disabled="disabled"
          @click="$emit('action')"
        >
          <span>{{ actionLabel }}</span>
          <el-icon aria-hidden="true"><ArrowRight /></el-icon>
        </button>
      </slot>
    </div>
  </div>
</template>

<script setup>
defineOptions({ inheritAttrs: false })

defineProps({
  label: { type: String, required: true },
  description: { type: String, default: '' },
  value: { type: String, default: '' },
  actionLabel: { type: String, default: '' },
  actionAriaLabel: { type: String, default: '' },
  tone: {
    type: String,
    default: 'normal',
    validator: value => ['normal', 'warning', 'danger'].includes(value)
  },
  clickable: { type: Boolean, default: false },
  expanded: { type: Boolean, default: null },
  disabled: { type: Boolean, default: false }
})

defineEmits(['action'])
</script>

<style scoped>
.settings-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, auto) auto;
  align-items: center;
  gap: 16px;
  min-height: 64px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line-2);
}
.settings-row:last-child { border-bottom: 0; }
.settings-row__copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
}
.settings-row__label {
  color: var(--text-1);
  font-size: var(--fs-sm);
  font-weight: var(--weight-sb);
  line-height: 1.4;
}
.settings-row__description {
  max-width: 68ch;
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.55;
  text-wrap: pretty;
}
.settings-row__value {
  min-width: 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.5;
  text-align: right;
}
.settings-row__action { justify-self: end; }
.settings-row__button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: var(--fs-xs);
  font-weight: var(--weight-md);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease);
}
.settings-row__button:hover {
  background: var(--accent-soft);
  color: var(--accent-hover);
}
.settings-row__button:disabled {
  color: var(--text-mute);
  cursor: not-allowed;
  opacity: .7;
}
.settings-row__button:disabled:hover { background: transparent; }
.settings-row__button .el-icon { font-size: 13px; }
.settings-row.is-warning .settings-row__label { color: var(--warn-ink); }
.settings-row.is-danger .settings-row__label { color: var(--danger-ink); }
.settings-row.is-danger .settings-row__button { color: var(--danger-ink); }
.settings-row.is-danger .settings-row__button:hover { background: var(--danger-soft); }

@media (max-width: 720px) {
  .settings-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px 12px;
  }
  .settings-row__value {
    grid-column: 1;
    grid-row: 2;
    text-align: left;
  }
  .settings-row__action {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
}
</style>
