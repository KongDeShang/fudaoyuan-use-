<template>
  <div class="empty-state">
    <div class="empty-state__icon">
      <el-icon :size="48" color="var(--text-mute)"><component :is="icon" /></el-icon>
    </div>
    <div class="empty-state__title">{{ title }}</div>
    <div v-if="description" class="empty-state__desc">{{ description }}</div>
    <div v-if="$slots.action" class="empty-state__action">
      <slot name="action" />
    </div>
  </div>
</template>

<script setup>
defineProps({
  icon: { type: [String, Object], default: 'Box' },
  title: { type: String, default: '暂无数据' },
  description: { type: String, default: '' }
})
</script>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  text-align: center;
  animation: empty-fade-in 0.4s var(--ease) both;
}

@keyframes empty-fade-in {
  from { opacity: 0; transform: translateY(10px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.empty-state__icon {
  margin-bottom: 16px;
  opacity: 0.5;
}

.empty-state__title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-2);
  margin-bottom: 8px;
}

.empty-state__desc {
  font-size: 14px;
  color: var(--text-3);
  max-width: 320px;
  line-height: 1.5;
}

.empty-state__action {
  margin-top: 20px;
}
</style>