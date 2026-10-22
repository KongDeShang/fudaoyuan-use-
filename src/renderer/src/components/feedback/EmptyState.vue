/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="empty-state" role="status" aria-live="polite">
    <div class="empty-state__icon">
      <el-icon :size="26" color="var(--accent-ink)"><component :is="icon" /></el-icon>
    </div>
    <div class="empty-state__title">{{ title }}</div>
    <div v-if="description" class="empty-state__desc">{{ description }}</div>
    <!-- C2（2.3.4）：分步引导。空态最大的浪费是"只告诉用户没有"，不告诉他
         第一步该干什么 —— 三步以内的 ①②③ 比一段笼统的 description 更能把人带起来。 -->
    <ol v-if="guide && guide.length" class="empty-state__guide">
      <li v-for="(step, i) in guide" :key="i">{{ step }}</li>
    </ol>
    <div v-if="$slots.action" class="empty-state__action">
      <slot name="action" />
    </div>
  </div>
</template>

<script setup>
defineProps({
  icon: { type: [String, Object], default: 'Box' },
  title: { type: String, default: '暂无数据' },
  description: { type: String, default: '' },
  /** 分步引导（如 ['先导入学生名单', '再到设置里…']），空数组 = 不显示 */
  guide: { type: Array, default: () => [] }
})
</script>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 24px;
  text-align: center;
  animation: empty-fade-in 0.22s var(--ease) both;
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
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

.empty-state__icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  margin-bottom: 14px;
  border-radius: 50%;
  border: 1px solid var(--line);
  background: var(--card-2);
}

.empty-state__title {
  font-size: 16.5px;
  font-weight: 600;
  color: var(--text-1);
  margin-bottom: 8px;
}

.empty-state__desc {
  font-size: 13.5px;
  color: var(--text-3);
  max-width: 340px;
  line-height: 1.6;
}

.empty-state__action {
  margin-top: 20px;
}

.empty-state__guide {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  text-align: left;
  max-width: 340px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.empty-state__guide li {
  position: relative;
  padding-left: 26px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-2);
}
.empty-state__guide li::before {
  content: counter(guide-step);
  counter-increment: guide-step;
  position: absolute;
  left: 0;
  top: 1px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent-ink);
  font-size: 11px;
  line-height: 18px;
  text-align: center;
}
.empty-state__guide { counter-reset: guide-step; }
</style>
