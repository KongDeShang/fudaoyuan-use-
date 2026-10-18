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
 * 班级卡片的栅格容器。
 *
 * 存在的理由只有一条：**列宽只能有一个数**。此前四个页面各写一份
 * `repeat(auto-fill, minmax(230px, 1fr))`、另几个写 220px —— 差 10px 看不出来，
 * 但"哪些页面该改"每次都要靠搜索才知道。
 *
 * 不把栅格写进 ClassCard：栅格是**容器**的事，卡片是**元素**的事。
 * 塞进卡片就得给根元素加 `display: grid` 并让每个卡片自己管列宽，
 * 那是十份重复的列宽而不是一份。
 *
 * `auto-fit minmax(260px, 1fr)`：班少时（3~4 个）卡片自动拉宽填满整行，
 * 不再留下空列；10 个班在一屏里也能排成两行，辅导员一眼扫完。
 */
</script>

<style scoped>
.class-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
}
</style>
