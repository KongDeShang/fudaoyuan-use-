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
 * `minmax(200px, 1fr)`：240px 侧边栏 + 主区 24px 内边距下，1200px 宽的
 * 内容区正好放下 5 列（5×200 + 4×14 = 1056），10 个班排成两行 —— 辅导员
 * 一眼扫完，不用滚动。
 */
</script>

<style scoped>
.class-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 14px;
}
</style>
