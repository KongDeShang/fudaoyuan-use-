/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="conflict">
    <el-empty v-if="!conflicts.length" description="暂无待裁定的冲突" :image-size="56" />
    <div v-for="item in conflicts" :key="item.id" class="conflict__card">
      <div class="conflict__head">
        <span class="conflict__key">{{ item.collection }} / {{ item.recordId }}</span>
        <el-tag v-if="item.status === 'resolved'" type="success" effect="plain" size="small">已裁定</el-tag>
        <el-tag v-else type="warning" effect="plain" size="small">待裁定</el-tag>
      </div>
      <div v-if="item.field" class="conflict__field">冲突字段：{{ item.field }}</div>
      <div class="conflict__values">
        <div class="conflict__side">
          <span class="conflict__side-label">本地</span>
          <pre>{{ fmt(item.local) }}</pre>
        </div>
        <div class="conflict__side">
          <span class="conflict__side-label">远端</span>
          <pre>{{ fmt(item.remote) }}</pre>
        </div>
      </div>
      <div v-if="item.status === 'open'" class="conflict__actions">
        <el-button size="small" @click="emit('resolve', item.id, 'local')">保留本地</el-button>
        <el-button size="small" @click="emit('resolve', item.id, 'remote')">采用远端</el-button>
        <el-button size="small" @click="emit('resolve', item.id, 'merge')">合并</el-button>
      </div>
      <div v-else class="conflict__resolved">裁定结果：{{ item.resolution }}</div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  conflicts: { type: Array, default: () => [] }
})

const emit = defineEmits(['resolve'])

function fmt(value) {
  if (value && typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value ?? '（空）')
}
</script>

<style scoped>
.conflict { display: flex; flex-direction: column; gap: 12px; }
.conflict__card { padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--card); }
.conflict__head { display: flex; align-items: center; gap: 8px; }
.conflict__key { font-weight: 700; color: var(--text-1); }
.conflict__field { color: var(--text-2); font-size: var(--fs-sm); margin-top: 6px; }
.conflict__values { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
.conflict__side { border: 1px solid var(--line-2); border-radius: var(--r-sm); padding: 8px 10px; }
.conflict__side-label { font-size: var(--fs-xs); color: var(--text-3); }
.conflict__side pre { margin: 6px 0 0; white-space: pre-wrap; word-break: break-all; font-size: var(--fs-sm); color: var(--text-2); }
.conflict__actions { display: flex; gap: 8px; margin-top: 10px; }
.conflict__resolved { margin-top: 10px; color: var(--accent); font-size: var(--fs-sm); }
</style>
