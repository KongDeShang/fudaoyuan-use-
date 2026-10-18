/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div id="sec-models" class="settings-inline-section">
    <!-- 「连接外部网络」开关放在最上面：它的状态在主进程，这一面只是操作面。 -->
    <NetPanel />
    <!-- 与 `/models` 那一页共用同一个组件，避免两份界面各自演化。 -->
    <ModelPanel />
  </div>
</template>

<script setup>
import NetPanel from './NetPanel.vue'
import ModelPanel from '../model/ModelPanel.vue'
</script>
