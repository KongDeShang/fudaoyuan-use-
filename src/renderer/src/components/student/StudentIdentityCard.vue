/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <article
    class="student-identity-card"
    :class="`student-identity-card--${variant}`"
    role="button"
    :aria-label="ariaLabel"
    v-activate
    @click="$emit('open', identity)"
  >
    <AvatarChip
      :name="identity.name"
      :gender="identity.gender || ''"
      :photo="identity.photo || ''"
      :size="variant === 'compact' ? 'default' : 'xlarge'"
      :show-info="false"
    />

    <div class="student-identity-card__body">
      <div class="student-identity-card__head">
        <span class="student-identity-card__name" :title="identity.name">{{ identity.name }}</span>
        <span
          v-if="statusText || $slots.status"
          class="student-identity-card__status"
          :class="`is-${statusTone}`"
        >
          <slot name="status">{{ statusText }}</slot>
        </span>
      </div>

      <div v-if="metaText" class="student-identity-card__meta" :title="metaText">
        {{ metaText }}
      </div>

      <div v-if="$slots.detail" class="student-identity-card__detail">
        <slot name="detail" />
      </div>
    </div>

    <div
      v-if="$slots.actions"
      class="student-identity-card__actions"
      @click.stop
      @keydown.stop
    >
      <slot name="actions" />
    </div>
  </article>
</template>

<script setup>
import { computed } from 'vue'
import AvatarChip from '../input/AvatarChip.vue'
import { useWorkspaceCapabilities } from '../../utils/workspaceContext'

const props = defineProps({
  identity: {
    type: Object,
    default: () => ({ name: '' })
  },
  variant: { type: String, default: 'default' },
  statusText: { type: String, default: '' },
  statusTone: { type: String, default: 'neutral' }
})

defineEmits(['open'])

const { showClassColumns } = useWorkspaceCapabilities()
const metaText = computed(() => {
  const s = props.identity || {}
  return [showClassColumns ? s.className : '', s.studentNo, s.gender].filter(Boolean).join(' · ')
})

const ariaLabel = computed(() => {
  const s = props.identity || {}
  return [`打开 ${s.name || '学生'} 档案`, metaText.value, props.statusText].filter(Boolean).join('，')
})
</script>

<style scoped>
.student-identity-card {
  position: relative;
  min-height: 156px;
  padding: 17px 16px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 13px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  cursor: pointer;
  transition:
    border-color var(--dur-fast) var(--ease),
    box-shadow var(--dur-fast) var(--ease),
    background var(--dur-fast) var(--ease);
}

.student-identity-card:hover {
  border-color: var(--accent-line);
  box-shadow: var(--sh-sm);
  background: var(--card-grad);
}

.student-identity-card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.student-identity-card--compact {
  min-height: 64px;
  padding: 11px 12px;
  align-items: center;
  border-radius: var(--r-md);
}

.student-identity-card__body {
  min-width: 0;
  display: grid;
  align-content: start;
  gap: 5px;
}

.student-identity-card__head {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.student-identity-card__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-1);
  font-size: 16px;
  font-weight: var(--weight-sb);
  line-height: 1.35;
}

.student-identity-card__status {
  flex-shrink: 0;
  padding: 1px 8px;
  border-radius: var(--r-pill);
  background: var(--card-2);
  color: var(--text-3);
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
}

.student-identity-card__status.is-warning {
  background: var(--warn-soft);
  color: var(--warn-ink);
}

.student-identity-card__status.is-danger {
  background: var(--danger-soft);
  color: var(--danger-ink);
}

.student-identity-card__status.is-success {
  background: var(--ok-soft);
  color: var(--success-ink);
}

.student-identity-card__status.is-info {
  background: var(--info-soft);
  color: var(--info-ink);
}

.student-identity-card__meta,
.student-identity-card__detail {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.45;
}

.student-identity-card__detail {
  margin-top: 3px;
  color: var(--text-2);
}

.student-identity-card__actions {
  align-self: start;
  color: var(--text-mute);
  opacity: .66;
  transition: opacity var(--dur-fast) var(--ease);
}

.student-identity-card:hover .student-identity-card__actions,
.student-identity-card:focus-within .student-identity-card__actions {
  opacity: 1;
}

@media (max-width: 720px) {
  .student-identity-card {
    min-height: 144px;
    padding: 15px 14px;
  }
}
</style>
