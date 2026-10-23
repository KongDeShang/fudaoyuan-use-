/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="class-grid">
    <slot />
  </div>
</template>

<script setup>
/**
 * 分组卡片栅格：卡片保持稳定宽度，少量分组不为了铺满而拉长。
 */
</script>

<style scoped>
.class-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 220px));
  gap: 12px;
  justify-content: start;
}

@media (max-width: 720px) {
  .class-grid {
    grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  }
}
</style>
