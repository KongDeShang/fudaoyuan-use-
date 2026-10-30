/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

<template>
  <span v-if="syncSignal.bound" class="sync-chip-wrap">
    <button
      type="button"
      class="sync-chip"
      :class="stateClass"
      :title="title"
      :aria-label="`班内协作：${label}`"
      @click="openCollab"
    >
      <el-icon :size="15" aria-hidden="true"><component :is="iconName" /></el-icon>
      <span v-if="badgeCount" class="sync-chip__badge">{{ badgeCount > 99 ? '99+' : badgeCount }}</span>
    </button>
    <span v-if="hintVisible" class="sync-chip__hint">点这里查看班内同步</span>
  </span>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { shortSyncTime, syncSignal, syncStatusLabel } from '../../apps/cadre/syncStatusSignal'

const router = useRouter()
const HINT_KEY = 'cadreSyncChipHintSeen'
const hintVisible = ref(false)
let hintTimer = null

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

function markHintSeen() {
  try { localStorage.setItem(HINT_KEY, '1') } catch (_) { /* 隐私模式/无 storage 时忽略 */ }
}

function dismissHint() {
  hintVisible.value = false
  if (hintTimer) { clearTimeout(hintTimer); hintTimer = null }
  markHintSeen()
}

function maybeShowHint() {
  if (!syncSignal.bound || hintVisible.value) return
  try { if (localStorage.getItem(HINT_KEY) === '1') return } catch (_) { /* 继续显示 */ }
  hintVisible.value = true
  hintTimer = setTimeout(dismissHint, 6000)
}

function openCollab() {
  dismissHint()
  router.push('/cadre-collab')
}

onMounted(maybeShowHint)
watch(() => syncSignal.bound, (bound) => { if (bound) maybeShowHint() })
onBeforeUnmount(() => { if (hintTimer) clearTimeout(hintTimer) })
</script>

<style scoped>
.sync-chip-wrap { position: relative; display: inline-flex; }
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
.sync-chip__hint {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 20;
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  font-size: var(--fs-2xs);
  white-space: nowrap;
  box-shadow: var(--sh-xs);
}
</style>
