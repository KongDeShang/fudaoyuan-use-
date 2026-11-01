<template>
  <div v-if="items.length" class="timeline-rail" :aria-label="ariaLabel">
    <button
      v-if="allLabel"
      type="button"
      class="timeline-rail__all"
      :class="{ 'is-active': !modelValue }"
      :aria-pressed="!modelValue"
      @click="$emit('update:modelValue', '')"
    >{{ allLabel }}</button>

    <div ref="trackRef" class="timeline-rail__scroll">
      <div class="timeline-rail__track" role="tablist" :aria-label="ariaLabel">
        <button
          v-for="(item, index) in items"
          :key="item.key"
          type="button"
          role="tab"
          class="timeline-rail__node"
          :class="{ 'is-active': item.key === modelValue }"
          :aria-selected="item.key === modelValue"
          :tabindex="item.key === modelValue || (!modelValue && index === 0) ? 0 : -1"
          @click="activate(item.key)"
          @keydown="onKeydown($event, index)"
        >
          <span class="timeline-rail__dot" aria-hidden="true" />
          <span class="timeline-rail__content">
            <slot name="item" :item="item" :active="item.key === modelValue">
              <span class="timeline-rail__label">{{ item.label }}</span>
              <span v-if="item.count != null" class="timeline-rail__meta">{{ item.count }}</span>
            </slot>
          </span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'

const props = defineProps({
  items: { type: Array, default: () => [] },
  modelValue: { type: String, default: '' },
  ariaLabel: { type: String, default: '时间线' },
  allLabel: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue', 'activate'])
const trackRef = ref(null)

function activate(key) {
  emit('update:modelValue', key)
  emit('activate', key)
}

function nodeButtons() {
  return [...(trackRef.value?.querySelectorAll?.('.timeline-rail__node') || [])]
}

function focusSelected() {
  const buttons = nodeButtons()
  const active = buttons.find(button => button.getAttribute('aria-selected') === 'true')
  active?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}

function onKeydown(event, index) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const last = props.items.length - 1
  let next = index
  if (event.key === 'ArrowLeft') next = Math.max(0, index - 1)
  if (event.key === 'ArrowRight') next = Math.min(last, index + 1)
  if (event.key === 'Home') next = 0
  if (event.key === 'End') next = last
  const target = props.items[next]
  if (!target) return
  emit('update:modelValue', target.key)
  nextTick(() => nodeButtons()[next]?.focus())
}

watch(() => [props.modelValue, props.items.length], () => {
  nextTick(focusSelected)
}, { immediate: true })
</script>

<style scoped>
.timeline-rail {
  display: flex;
  align-items: stretch;
  gap: 10px;
  min-width: 0;
  margin-bottom: 16px;
}

.timeline-rail__all {
  flex: 0 0 auto;
  align-self: center;
  min-height: 34px;
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
  background: var(--card);
  color: var(--text-2);
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.timeline-rail__all:hover,
.timeline-rail__all.is-active {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.timeline-rail__scroll {
  min-width: 0;
  overflow-x: auto;
  padding: 2px 2px 5px;
  scrollbar-width: thin;
}

.timeline-rail__track {
  position: relative;
  display: flex;
  gap: 12px;
  width: max-content;
  min-width: 100%;
}

.timeline-rail__track::before {
  position: absolute;
  top: 17px;
  right: 18px;
  left: 18px;
  height: 1px;
  background: var(--line);
  content: "";
}

.timeline-rail__node {
  position: relative;
  z-index: 1;
  flex: 0 0 176px;
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 3px 8px;
  min-height: 60px;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
  color: var(--text-1);
  text-align: left;
  cursor: pointer;
}

.timeline-rail__node:hover {
  border-color: var(--accent-line);
  box-shadow: var(--sh-xs);
}

.timeline-rail__node.is-active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.timeline-rail__dot {
  grid-row: 1;
  align-self: center;
  width: 9px;
  height: 9px;
  border: 2px solid var(--card);
  border-radius: 50%;
  background: var(--line-strong);
  box-shadow: 0 0 0 1px var(--line);
}

.timeline-rail__content {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.timeline-rail__node.is-active .timeline-rail__dot {
  background: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.timeline-rail__label {
  overflow: hidden;
  color: var(--text-1);
  font-size: var(--fs-sm);
  font-weight: var(--weight-sb);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-rail__meta {
  color: var(--text-3);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

:slotted(.timeline-rail__label) {
  overflow: hidden;
  color: var(--text-1);
  font-size: var(--fs-sm);
  font-weight: var(--weight-sb);
  text-overflow: ellipsis;
  white-space: nowrap;
}

:slotted(.timeline-rail__meta) {
  color: var(--text-3);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.timeline-rail__node:focus-visible,
.timeline-rail__all:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .timeline-rail__node,
  .timeline-rail__all {
    transition: none;
  }
}
</style>
