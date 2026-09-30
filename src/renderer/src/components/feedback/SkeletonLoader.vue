<template>
  <div class="skeleton" :class="`skeleton--${variant}`">
    <div v-for="i in count" :key="i" class="skeleton__item" :style="itemStyle" />
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  variant: { type: String, default: 'text' }, // text, card, avatar, table
  count: { type: Number, default: 3 },
  width: { type: String, default: '' },
  height: { type: String, default: '' }
})

const itemStyle = computed(() => ({
  width: props.width || undefined,
  height: props.height || undefined
}))
</script>

<style scoped>
.skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.skeleton__item {
  border-radius: var(--r-sm, 8px);
  background: linear-gradient(
    90deg,
    var(--line, #e5e5e5) 25%,
    var(--line-2, #f0f0f0) 50%,
    var(--line, #e5e5e5) 75%
  );
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.5s infinite;
}

.skeleton--text .skeleton__item {
  height: 16px;
  width: 100%;
}
.skeleton--text .skeleton__item:nth-child(2) { width: 80%; }
.skeleton--text .skeleton__item:nth-child(3) { width: 60%; }

.skeleton--card .skeleton__item {
  height: 120px;
  width: 100%;
}

.skeleton--avatar .skeleton__item {
  width: 48px;
  height: 48px;
  border-radius: 50%;
}

.skeleton--table .skeleton__item {
  height: 40px;
  width: 100%;
}

@keyframes skeleton-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton__item { animation: none; }
}
</style>