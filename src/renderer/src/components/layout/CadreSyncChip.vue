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
    <el-icon :size="14" aria-hidden="true"><component :is="syncSignal.inFlight || syncSignal.running ? 'Connection' : 'Refresh'" /></el-icon>
    <span>{{ label }}</span>
  </button>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { shortSyncTime, syncSignal, syncStatusLabel } from '../../apps/cadre/syncStatusSignal'

const router = useRouter()

const label = computed(() => syncStatusLabel(syncSignal))

const title = computed(() => {
  const portText = syncSignal.port ? `本机地址端口 ${syncSignal.port}` : '本机地址端口未知'
  const last = shortSyncTime(syncSignal.lastSuccessAt)
  const lines = [`班内协作：${label.value}`, portText]
  if (last) lines.push(`上次成功 ${last}`)
  if (syncSignal.pending) lines.push(`待班长确认 ${syncSignal.pending} 条`)
  if (syncSignal.error) lines.push(syncSignal.error)
  return lines.join(' · ')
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
