/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div
    class="class-card"
    :class="[
      `class-card--${variant}`,
      { 'class-card--empty': empty || count === 0 }
    ]"
    role="button"
    :aria-label="ariaLabel"
    v-activate
    @click="$emit('click')"
  >
    <span class="class-card__tab" :style="{ background: accent }" aria-hidden="true"></span>

    <div class="class-card__head">
      <span class="class-card__name" :title="name">{{ name }}</span>
      <span class="class-card__count">
        <strong>{{ count }}</strong>
        <span>{{ countLabel }}</span>
      </span>
    </div>

    <div v-if="statusText" class="class-card__status" :class="`is-${statusTone}`">
      {{ statusText }}
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, required: true },
  count: { type: Number, default: 0 },
  countLabel: { type: String, default: '人' },
  variant: { type: String, default: 'class' },
  statusText: { type: String, default: '' },
  statusTone: { type: String, default: 'neutral' },
  toneSeed: { type: String, default: '' },
  empty: { type: Boolean, default: false }
})

defineEmits(['click'])

const CLASS_TONES = [
  'var(--class-tone-1)',
  'var(--class-tone-2)',
  'var(--class-tone-3)',
  'var(--class-tone-4)',
  'var(--class-tone-5)',
  'var(--class-tone-6)'
]

const accent = computed(() => {
  let h = 0
  for (const ch of String(props.toneSeed || props.name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return CLASS_TONES[h % CLASS_TONES.length]
})

const ariaLabel = computed(() => {
  const parts = [`${props.name}，${props.count} ${props.countLabel}`]
  if (props.statusText) parts.push(props.statusText)
  if (props.empty || props.count === 0) parts.push('空')
  return parts.join('，')
})
</script>

<style scoped>
.class-card {
  position: relative;
  min-height: 112px;
  padding: 18px 18px 15px;
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 9px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  cursor: pointer;
  overflow: hidden;
  box-shadow: inset 0 1px 0 var(--card-hi, transparent);
  transition:
    border-color var(--dur-fast) var(--ease),
    box-shadow var(--dur-fast) var(--ease),
    background var(--dur-fast) var(--ease);
}

.class-card:hover {
  border-color: var(--accent-line);
  box-shadow: var(--sh-sm);
  background: var(--card-grad);
}

.class-card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.class-card__tab {
  position: absolute;
  top: 0;
  left: 18px;
  width: 34px;
  height: 3px;
  border-radius: 0 0 var(--r-pill) var(--r-pill);
}

.class-card--group .class-card__tab {
  left: 16px;
  width: 22px;
  opacity: .7;
}

.class-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.class-card__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-1);
  font-size: 16px;
  font-weight: var(--weight-sb);
  line-height: 1.35;
}

.class-card__count {
  flex-shrink: 0;
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  color: var(--text-3);
  font-size: 12px;
  white-space: nowrap;
}

.class-card__count strong {
  color: var(--text-1);
  font-size: 24px;
  font-weight: var(--weight-bd);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.class-card__status {
  align-self: end;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.4;
}

.class-card__status.is-danger { color: var(--danger-ink); }
.class-card__status.is-warning { color: var(--warn-ink); }
.class-card__status.is-success { color: var(--success-ink); }
.class-card__status.is-info { color: var(--info-ink); }

.class-card--empty .class-card__name,
.class-card--empty .class-card__count strong {
  color: var(--text-mute);
}

.class-card--empty {
  border-style: dashed;
}

@media (max-width: 720px) {
  .class-card {
    min-height: 104px;
    padding-inline: 15px;
  }
}
</style>
