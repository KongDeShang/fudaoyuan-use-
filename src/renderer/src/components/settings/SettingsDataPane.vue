/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-card id="sec-import" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">批量导入</span>
      </div>
    </template>
    <div class="about-row">
      <div class="about-row__main">
        <span class="about-row__title">从 Excel / CSV 导入</span>
        <span class="about-row__meta">学生、成绩、课表等数据统一进入批量导入中心</span>
      </div>
      <el-button size="small" @click="router.push('/import-center')">打开导入中心</el-button>
    </div>
  </el-card>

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
      <el-button size="small" @click="storageDrawer = true">查看数据明细</el-button>
    </div>

    <p v-if="!isElectronMode" class="data-note">网页预览版的数据保存在浏览器本地，安装版可查看文件明细。</p>
    <p v-else-if="storageError" class="storage-error">{{ storageError }}</p>
    <p v-else class="data-note">卸载或重装软件不会删除这里的文件。</p>
  </el-card>

  <el-drawer v-model="storageDrawer" title="数据明细" size="440px" append-to-body>
    <div class="storage-detail-list">
      <div v-for="item in storageCategories" :key="item.label" class="storage-detail-row">
        <div>
          <strong>{{ item.label }}</strong>
          <span>{{ item.hint }}</span>
        </div>
        <b>{{ item.value }}</b>
      </div>
    </div>
    <p class="data-note">学生与业务记录不能在这里直接清空；请使用数据体检或恢复出厂设置。外部备份目录只显示，不会被递归删除。</p>
  </el-drawer>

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
import { computed, ref, toRefs } from 'vue'
import { useRouter } from 'vue-router'
import { formatBytes } from '../../utils/formatBytes'
import DataCheckPanel from './DataCheckPanel.vue'

const props = defineProps({ ctx: { type: Object, required: true } })
const router = useRouter()
const storageDrawer = ref(false)
const {
  isElectronMode, backupState, storageInfo, storagePathText, storageBusy, storageError,
  exportData, importData, openDataDir, dataStats
} = toRefs(props.ctx)

const storageCategories = computed(() => [
  { label: '学生与业务记录', hint: '学生、成绩、考勤、谈话等业务数据', value: `${Object.values(dataStats.value || {}).reduce((n, v) => n + (Number(v) || 0), 0)} 条` },
  { label: '照片与附件', hint: '头像、导入附件与应用生成文件', value: '由应用管理' },
  { label: 'AI 会话', hint: '本机对话历史与记忆', value: '可在会话菜单清理' },
  { label: '本地模型', hint: '已下载模型权重', value: '在 AI 栏管理' },
  { label: '备份与更新前备份', hint: '应用管理的安全副本', value: '逐份确认后删除' },
  { label: '日志与诊断', hint: '操作日志、错误记录和诊断报告', value: '按保留期清理' },
  { label: '缓存与临时文件', hint: '可安全重新生成', value: '可清理' }
])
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
.about-row { display: flex; align-items: center; gap: 12px; padding: 8px 0; }
.about-row__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.about-row__title { color: var(--text-1); font-size: 13px; font-weight: 600; }
.about-row__meta { color: var(--text-3); font-size: 12px; }
.storage-detail-list { display: grid; gap: 2px; }
.storage-detail-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 0;
  border-bottom: 1px solid var(--line-2);
}
.storage-detail-row div { display: flex; flex-direction: column; gap: 3px; }
.storage-detail-row strong { color: var(--text-1); font-size: 13px; }
.storage-detail-row span { color: var(--text-3); font-size: 12px; }
.storage-detail-row b { color: var(--text-2); font-size: 12px; white-space: nowrap; }
</style>
