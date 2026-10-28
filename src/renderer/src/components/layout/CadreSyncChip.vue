/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

<template>
  <button
    v-if="syncSignal.bound"
    type="button"
    class="sync-chip"
    :title="title"
    @click="router.push('/cadre-collab')"
  >
    <el-icon :size="14" aria-hidden="true"><component :is="syncSignal.running ? 'Connection' : 'Refresh'" /></el-icon>
    <span>{{ label }}</span>
  </button>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { syncSignal } from '../../apps/cadre/syncStatusSignal'

const router = useRouter()

const label = computed(() => {
  if (!syncSignal.running) return '协作未开启'
  const parts = []
  if (syncSignal.pending) parts.push(`${syncSignal.pending} 待同步`)
  if (syncSignal.conflicts) parts.push(`${syncSignal.conflicts} 待处理`)
  return parts.length ? parts.join(' · ') : '已同步'
})

const title = computed(() => {
  const portText = syncSignal.port ? `本机地址端口 ${syncSignal.port}` : '本机地址端口未知'
  return `班内协作：${label.value}（${portText}）`
})
</script>

<style scoped>
.sync-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
}
.sync-chip:hover { border-color: var(--accent-line); color: var(--text-1); }
</style>
