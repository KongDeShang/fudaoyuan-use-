/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-card id="sec-backup" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">备份与恢复</span>
        <span class="card-badge" :class="{ 'card-badge--warn': backupState.tone !== 'ok' }">{{ backupState.text }}</span>
      </div>
    </template>

    <div class="data-actions">
      <el-button type="primary" @click="exportData"><el-icon><Download /></el-icon> 备份到文件</el-button>
      <el-button @click="importData"><el-icon><Upload /></el-icon> 从文件恢复</el-button>
    </div>

    <p class="data-note">
      每次安装更新前，应用会先留一份更新前备份；这份备份随数据目录一起保留。
    </p>
  </el-card>

  <el-card id="sec-storage" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">数据存储位置</span>
        <span v-if="storageInfo" class="card-badge">{{ formatBytes(storageInfo.totalBytes) }}</span>
      </div>
    </template>

    <div class="storage-row">
      <span class="storage-row__label">数据位置</span>
      <span class="storage-row__value" :title="storagePathText">{{ storagePathText || '读取中…' }}</span>
      <el-button
        size="small"
        :disabled="!isElectronMode || storageBusy || !storagePathText"
        @click="openDataDir"
      >打开文件夹</el-button>
    </div>

    <p v-if="!isElectronMode" class="data-note">网页预览版的数据保存在浏览器本地，安装版可查看文件明细。</p>
    <p v-else-if="storageError" class="storage-error">{{ storageError }}</p>
    <p v-else class="data-note">卸载或重装软件不会删除这里的文件。</p>
  </el-card>

  <el-card id="sec-health" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">数据健康</span>
      </div>
    </template>
    <DataCheckPanel collapsed />
  </el-card>
</template>

<script setup>
import { toRefs } from 'vue'
import { formatBytes } from '../../utils/formatBytes'
import DataCheckPanel from './DataCheckPanel.vue'

const props = defineProps({ ctx: { type: Object, required: true } })
const {
  isElectronMode, backupState, storageInfo, storagePathText, storageBusy, storageError,
  exportData, importData, openDataDir
} = toRefs(props.ctx)
</script>

<style scoped>
.settings-card {
  margin-bottom: 16px;
  border-radius: 14px;
  border: 1px solid var(--line, rgba(0,0,0,.08));
  overflow: hidden;
}
.settings-card :deep(.el-card__header) {
  padding: 14px 18px;
  border-bottom: 1px solid var(--line-2, #f0f0f0);
  background: linear-gradient(180deg, var(--card-2, #fafafa), transparent);
}
.settings-card :deep(.el-card__body) { padding: 16px 18px 18px; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-badge {
  font-size: 11px; color: var(--accent-ink);
  background: var(--accent-soft, rgba(107,138,255,.1));
  border-radius: 99px; padding: 2px 10px;
  max-width: 70%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.card-badge--warn { color: var(--warn-ink); background: var(--warn-soft); }
.data-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.data-actions :deep(.el-button) { flex: 1 1 160px; margin: 0; }
.data-note { font-size: 12px; color: var(--text-3); margin: 12px 0 0; line-height: 1.7; }
.storage-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
.storage-row__label { font-size: 13px; color: var(--text-3); white-space: nowrap; }
.storage-row__value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: var(--text-2); }
.storage-error { margin-top: 10px; font-size: 12px; color: var(--danger-ink); }
</style>
