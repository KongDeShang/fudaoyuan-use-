/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <ModelPanel />
</template>

<script setup>
/**
 * `/models` 路由的外壳（批次六 · 设置页重排）。
 *
 * 内容本体在 `components/model/ModelPanel.vue` —— 设置页第 2 栏渲染的是同一个
 * 组件，一份实现两处用（不复制第二份界面，也就不会出现"设置里改好了、
 * 单独那一页还是老样子"）。
 *
 * 侧边栏那一行撤掉了（`domains/models/domain.js` 标了 `hidden`），
 * 但路由与这个域都留着：收藏过 `/models` 的人、诊断信息里的入口清单、
 * 以及"设置里点进去看一眼"之外的直达路径，都还通。
 */
import ModelPanel from '../components/model/ModelPanel.vue'
</script>
