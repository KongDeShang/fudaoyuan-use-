/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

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
  /* 空态经常是「整个网格列表为空」的替代品，直接落在网格容器里。
     不写这行，它就跟一张卡片一样只占一个格子（230px 宽的卡片格），
     缩在左上角、右边空一大片 —— 2026-10-06 目视复查时发现的，全仓库
     12 处（Alumni/Comp/Finance/Honor/Meeting/Org/Party/Psych）都是这样。
     放在组件自己的样式里而不是各个页面里：非网格环境下 grid-column
     对普通元素没有任何作用，所以这行放之四海而皆准，也不必给九个
     页面各补一条。tests/emptyStateGrid.test.js 守着它别再被删掉。 */
  grid-column: 1 / -1;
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