/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <DataCheckPanel />
</template>

<script setup>
/**
 * `/health` 路由的外壳（批次六 · 设置页重排）。
 *
 * 内容本体在 `components/settings/DataCheckPanel.vue` —— 设置页第 3 栏
 * （「数据与备份」）渲染的是同一个组件，一份实现两处用。
 *
 * 这个路由**必须继续可达**，三条入口都指着它：
 *   · Alt+9 快捷键（App.vue 的 routes 表末位）
 *   · 通知中心「数据体检发现 N 类缺口」
 *   · 侧边栏那一行撤掉之后，`hidden` 域只藏菜单、不藏路由
 */
import DataCheckPanel from '../components/settings/DataCheckPanel.vue'
</script>
