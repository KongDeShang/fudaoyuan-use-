<template>
  <div class="progress-bar" :class="`progress-bar--${size}`">
    <div class="progress-bar__track">
      <div
        class="progress-bar__fill"
        :style="{ width: `${percent}%`, background: fillColor }"
      />
    </div>
    <span v-if="showLabel" class="progress-bar__label">{{ percent }}%</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  value: { type: Number, default: 0 },
  max: { type: Number, default: 100 },
  color: { type: String, default: '' },
  size: { type: String, default: 'default' }, // default, small, large
  showLabel: { type: Boolean, default: false }
})

const percent = computed(() => {
  if (!props.max) return 0
  return Math.min(100, Math.round((props.value / props.max) * 100))
})

const fillColor = computed(() => {
  if (props.color) return props.color
  if (percent.value >= 80) return 'var(--ok, #34D399)'
  if (percent.value >= 50) return 'var(--warn, #FBBF24)'
  return 'var(--danger, #F87171)'
})
</script>

<style scoped>
.progress-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.progress-bar__track {
  flex: 1;
  height: 8px;
  background: var(--line, #e5e5e5);
  border-radius: var(--r-pill, 999px);
  overflow: hidden;
}
.progress-bar--small .progress-bar__track { height: 4px; }
.progress-bar--large .progress-bar__track { height: 12px; }

.progress-bar__fill {
  height: 100%;
  border-radius: var(--r-pill, 999px);
  transition: width 0.6s var(--ease);
  box-shadow: 0 1px 3px rgba(0,0,0,.12);
}

.progress-bar__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
  min-width: 36px;
  text-align: right;
}
</style>