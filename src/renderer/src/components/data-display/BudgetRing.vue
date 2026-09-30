<template>
  <div class="budget-ring" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg :viewBox="`0 0 ${size} ${size}`" class="budget-ring__svg">
      <circle
        :cx="center" :cy="center" :r="radius"
        fill="none" :stroke="trackColor" :stroke-width="strokeWidth"
      />
      <circle
        :cx="center" :cy="center" :r="radius"
        fill="none" :stroke="fillColor" :stroke-width="strokeWidth"
        stroke-linecap="round"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="offset"
        class="budget-ring__fill"
      />
    </svg>
    <div class="budget-ring__content">
      <slot>
        <span class="budget-ring__value">{{ percent }}%</span>
      </slot>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  value: { type: Number, default: 0 },
  max: { type: Number, default: 100 },
  size: { type: Number, default: 80 },
  strokeWidth: { type: Number, default: 6 },
  color: { type: String, default: '' },
  trackColor: { type: String, default: 'var(--line)' }
})

const center = computed(() => props.size / 2)
const radius = computed(() => (props.size - props.strokeWidth) / 2)
const circumference = computed(() => 2 * Math.PI * radius.value)
const percent = computed(() => props.max ? Math.min(100, Math.round((props.value / props.max) * 100)) : 0)
const offset = computed(() => circumference.value * (1 - percent.value / 100))
const fillColor = computed(() => props.color || 'var(--accent)')
</script>

<style scoped>
.budget-ring {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.budget-ring__svg {
  transform: rotate(-90deg);
  width: 100%;
  height: 100%;
}
.budget-ring__fill {
  transition: stroke-dashoffset 0.6s var(--ease);
}
.budget-ring__content {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
}
.budget-ring__value {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-1);
}
</style>