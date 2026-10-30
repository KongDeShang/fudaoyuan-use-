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
    :class="stateClass"
    :title="title"
    :aria-label="`班内协作：${label}`"
    @click="router.push('/cadre-collab')"
  >
    <el-icon :size="15" aria-hidden="true"><component :is="iconName" /></el-icon>
    <span v-if="badgeCount" class="sync-chip__badge">{{ badgeCount > 99 ? '99+' : badgeCount }}</span>
  </button>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { shortSyncTime, syncSignal, syncStatusLabel } from '../../apps/cadre/syncStatusSignal'

const router = useRouter()

const label = computed(() => syncStatusLabel(syncSignal))
const iconName = computed(() => (
  syncSignal.inFlight || syncSignal.running
    ? 'Connection'
    : syncSignal.conflicts
      ? 'WarningFilled'
      : 'Refresh'
))
const badgeCount = computed(() => Number(syncSignal.conflicts || 0) || Number(syncSignal.pending || 0) || 0)
const stateClass = computed(() => (
  syncSignal.conflicts
    ? 'is-conflict'
    : syncSignal.inFlight || syncSignal.running
      ? 'is-busy'
      : syncSignal.pending
        ? 'is-pending'
        : 'is-ok'
))

const title = computed(() => {
  const portText = syncSignal.port ? `本机地址端口 ${syncSignal.port}` : '本机地址端口未知'
  const last = shortSyncTime(syncSignal.lastSuccessAt)
  const lines = [`班内协作：${label.value}`, portText]
  if (last) lines.push(`上次成功 ${last}`)
  if (syncSignal.pending) lines.push(`待主节点确认 ${syncSignal.pending} 条`)
  if (syncSignal.error) lines.push(syncSignal.error)
  return lines.join(' · ')
})
</script>

<style scoped>
.sync-chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  cursor: pointer;
}
.sync-chip:hover { border-color: var(--accent-line); color: var(--text-1); }
.sync-chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.sync-chip.is-ok { color: var(--text-3); }
.sync-chip.is-busy { color: var(--accent); }
.sync-chip.is-pending { color: var(--warn-ink); border-color: var(--warn-line); }
.sync-chip.is-conflict { color: var(--danger-ink); border-color: var(--danger-line); }
.sync-chip__badge {
  position: absolute;
  top: -5px;
  right: -5px;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--danger-ink);
  color: var(--accent-contrast);
  font-size: 10px;
  line-height: 15px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.sync-chip.is-pending .sync-chip__badge { background: var(--warn-ink); }
</style>
