/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dropdown trigger="click" @command="$emit('command', $event)">
    <el-button
      link
      size="small"
      class="row-more"
      :aria-label="label"
      :title="label"
    >⋯</el-button>
    <template #dropdown>
      <el-dropdown-menu>
        <slot />
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup>
defineProps({
  label: { type: String, default: '更多操作' }
})
defineEmits(['command'])
</script>

<style scoped>
.row-more {
  min-width: 24px;
  padding: 0 3px;
  color: var(--text-mute);
  font-size: 16px;
  line-height: 1;
}
.row-more:hover { color: var(--text-1); }
</style>
