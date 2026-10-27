/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="diff">
    <div class="diff__grid">
      <div class="diff__card">
        <div class="diff__kpi">{{ running ? '在线' : '未启动' }}</div>
        <div class="diff__label">同步服务</div>
      </div>
      <div class="diff__card">
        <div class="diff__kpi">{{ pending }}</div>
        <div class="diff__label">待同步操作</div>
      </div>
      <div class="diff__card">
        <div class="diff__kpi">{{ (status?.sessions || []).length }}</div>
        <div class="diff__label">已配对设备</div>
      </div>
      <div class="diff__card">
        <div class="diff__kpi">{{ conflictsCount }}</div>
        <div class="diff__label">待处理冲突</div>
      </div>
    </div>

    <section class="diff__section">
      <h4>本机角色</h4>
      <p class="diff__muted">班长是班内权威：冲突以班长为准，同步进程以班长节点为中心。只有一台设备应设为班长节点。</p>
      <el-switch :model-value="monitor" @update:model-value="emit('toggle-monitor', $event)" active-text="班长节点" />
    </section>

    <section v-if="pairCode" class="diff__section">
      <h4>配对码（5 分钟内有效）</h4>
      <div class="diff__code">{{ pairCode }}</div>
      <p class="diff__muted">另一台同班设备在「手动连接」里输入此码即可配对。</p>
    </section>

    <section class="diff__section">
      <h4>发现到的同班设备</h4>
      <el-empty
        v-if="!peers.length"
        :description="monitor ? '尚未发现其他班委设备，等待成员加入' : '尚未发现班长设备，请确认班长已开启同步'"
        :image-size="56"
      />
      <div v-for="peer in peers" :key="peer.deviceId" class="diff__peer">
        <span class="diff__peer-name">{{ peer.name || peer.deviceId }}</span>
        <el-tag v-if="peer.isMonitor" type="primary" effect="plain" size="small">班长</el-tag>
        <span class="diff__peer-addr">{{ peer.address }}:{{ peer.port }}</span>
        <el-button
          link
          type="primary"
          size="small"
          :disabled="!running"
          @click="emit('sync', peer)"
        >同步</el-button>
      </div>
    </section>

    <section v-if="(status?.sessions || []).length" class="diff__section">
      <h4>已配对设备</h4>
      <div v-for="session in status.sessions" :key="session.deviceId" class="diff__peer">
        <span class="diff__peer-name">{{ session.name || session.deviceId }}</span>
        <el-tag v-if="session.isMonitor" type="primary" effect="plain" size="small">班长</el-tag>
        <el-tag v-if="session.revokedAt" type="info" effect="plain" size="small">已撤销</el-tag>
        <span class="diff__peer-addr">{{ session.deviceId }}</span>
        <el-button
          v-if="monitor && !session.revokedAt"
          link
          type="danger"
          size="small"
          @click="emit('revoke', session.deviceId)"
        >撤销</el-button>
      </div>
    </section>

    <section v-if="lastResult" class="diff__section">
      <h4>最近一次同步</h4>
      <p class="diff__muted">{{ lastResult }}</p>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  running: { type: Boolean, default: false },
  status: { type: Object, default: null },
  peers: { type: Array, default: () => [] },
  pending: { type: Number, default: 0 },
  lastResult: { type: String, default: '' },
  monitor: { type: Boolean, default: false },
  pairCode: { type: String, default: '' }
})

const emit = defineEmits(['toggle-monitor', 'revoke', 'sync'])
const conflictsCount = computed(() => (props.status?.conflicts || []).length)
</script>

<style scoped>
.diff { display: flex; flex-direction: column; gap: 14px; }
.diff__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; }
.diff__card {
  padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--r-lg);
  background: var(--card);
}
.diff__kpi { font-size: 24px; font-weight: 800; color: var(--accent); }
.diff__label { font-size: var(--fs-xs); color: var(--text-3); margin-top: 4px; }
.diff__section { padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--card); }
.diff__section h4 { margin: 0 0 8px; font-size: var(--fs-sm); color: var(--text-1); }
.diff__muted { color: var(--text-3); font-size: var(--fs-sm); line-height: 1.7; margin: 0; }
.diff__code { font-size: 30px; font-weight: 800; letter-spacing: .35em; color: var(--accent); font-variant-numeric: tabular-nums; }
.diff__peer { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px dashed var(--line-2); }
.diff__peer-name { font-weight: 600; color: var(--text-1); }
.diff__peer-addr { margin-left: auto; color: var(--text-3); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
</style>
