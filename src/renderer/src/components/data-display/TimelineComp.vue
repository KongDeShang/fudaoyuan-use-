<template>
  <div class="timeline">
    <div v-for="(item, i) in items" :key="i" class="timeline__item">
      <div class="timeline__dot" :style="{ background: item.color || 'var(--accent)' }" />
      <div v-if="i < items.length - 1" class="timeline__line" />
      <div class="timeline__content">
        <div class="timeline__title">{{ item.title }}</div>
        <div v-if="item.time" class="timeline__time">{{ item.time }}</div>
        <div v-if="item.desc" class="timeline__desc">{{ item.desc }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  items: { type: Array, required: true }
})
</script>

<style scoped>
.timeline {
  display: flex;
  flex-direction: column;
  gap: 0;
}
.timeline__item {
  position: relative;
  padding-left: 24px;
  padding-bottom: 20px;
  animation: timeline-in 0.3s var(--ease) both;
}
.timeline__item:nth-child(1) { animation-delay: 0s; }
.timeline__item:nth-child(2) { animation-delay: 0.05s; }
.timeline__item:nth-child(3) { animation-delay: 0.1s; }
.timeline__item:nth-child(4) { animation-delay: 0.15s; }
.timeline__item:nth-child(5) { animation-delay: 0.2s; }
@keyframes timeline-in { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: translateX(0); } }
.timeline__item:last-child { padding-bottom: 0; }

.timeline__dot {
  position: absolute;
  left: 0;
  top: 4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  z-index: 1;
}
.timeline__line {
  position: absolute;
  left: 4px;
  top: 18px;
  bottom: 0;
  width: 2px;
  background: var(--line);
}

.timeline__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}
.timeline__time {
  font-size: 12px;
  color: var(--text-3);
  margin-top: 2px;
}
.timeline__desc {
  font-size: 13px;
  color: var(--text-2);
  margin-top: 4px;
  line-height: 1.5;
}
</style>