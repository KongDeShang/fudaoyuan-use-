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
    <SettingsRow
      label="从 Excel / CSV 导入"
      description="学生、成绩、课表等 28 类数据统一进入批量导入中心"
      value="选择类型后导入"
      action-label="打开导入中心"
      action-aria-label="打开批量导入中心"
      @action="router.push('/import-center')"
    />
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

    <SettingsRow
      label="本机数据"
      :description="storagePathText || '正在读取本机数据目录'"
      :value="storageInfo?.ok ? formatBytes(storageInfo.totalBytes) : storageBusy ? '统计中…' : '不可用'"
      :action-label="storageBusy ? '统计中…' : '查看明细'"
      action-aria-label="查看数据明细"
      :disabled="storageBusy"
      @action="storageDrawer = true"
    />

    <p v-if="!isElectronMode" class="data-note">网页预览版的数据保存在浏览器本地，安装版可查看文件明细。</p>
    <p v-else-if="storageError" class="storage-error">{{ storageError }}</p>
    <p v-else class="data-note">卸载或重装软件不会删除这里的文件。</p>
  </el-card>

  <el-drawer v-model="storageDrawer" title="数据明细" size="520px" append-to-body>
    <div class="storage-detail-summary">
      <span>本机数据总计</span>
      <strong>{{ storageInfo?.ok ? formatBytes(storageInfo.totalBytes) : '无法统计' }}</strong>
    </div>
    <div class="storage-detail-list">
      <SettingsRow
        v-for="item in storageCategories"
        :key="item.key"
        :label="item.label"
        :description="item.hint"
        :value="item.value"
        :action-label="item.cleanable && item.available ? (cleanupBusy === item.key ? '清理中…' : '清理') : ''"
        :action-aria-label="`清理${item.label}`"
        :tone="item.cleanable ? 'warning' : 'normal'"
        :disabled="!!cleanupBusy || !item.available"
        @action="cleanupCategory(item)"
      />
    </div>
    <p class="data-note">
      学生与业务记录、附件、模型和备份不能在“清理缓存”里顺手删除。外部备份目录只显示路径，不会被递归处理。
    </p>
    <div class="storage-drawer__actions">
      <el-button :disabled="!isElectronMode || storageBusy || !storagePathText" @click="openDataDir">打开文件夹</el-button>
      <el-button :loading="storageBusy" @click="reloadStorage">重新统计</el-button>
    </div>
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
import { computed, onBeforeUnmount, onMounted, ref, toRefs } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { formatBytes } from '../../utils/formatBytes'
import DataCheckPanel from './DataCheckPanel.vue'
import SettingsRow from './SettingsRow.vue'

const props = defineProps({ ctx: { type: Object, required: true } })
const router = useRouter()
const storageDrawer = ref(false)
const cleanupBusy = ref('')
const {
  isElectronMode, backupState, storageInfo, storagePathText, storageBusy, storageError,
  exportData, importData, openDataDir, dataStats, loadStorageInfo, cleanupStorageCategory
} = toRefs(props.ctx)

const storageEntries = computed(() => {
  const list = storageInfo.value?.entries
  return Array.isArray(list) ? list : null
})

function sizeOf(names, { include = true } = {}) {
  const entries = storageEntries.value
  if (!entries) return '无法统计'
  const rows = entries.filter(entry => names.includes(entry.name))
  if (!rows.length) {
    return include ? '0 B' : '未使用'
  }
  if (rows.some(entry => entry.readable === false)) return '不可读'
  return formatBytes(rows.reduce((sum, entry) => sum + (Number(entry.bytes) || 0), 0))
}

const businessCount = computed(() =>
  Object.values(dataStats.value || {}).reduce((sum, value) => sum + (Number(value) || 0), 0)
)

const storageCategories = computed(() => {
  const available = !!storageInfo.value?.ok && !!storageEntries.value
  return [
    {
      key: 'business',
      label: '学生与业务记录',
      hint: '学生、成绩、考勤、谈话、心理等业务库；只能走数据体检或恢复出厂',
      value: `${businessCount.value} 条 · ${sizeOf(['IndexedDB', 'Local Storage'])}`,
      cleanable: false,
      available
    },
    {
      key: 'attachments',
      label: '照片与附件',
      hint: '用户导入的原始材料与应用生成文件；孤立附件需先做数据体检',
      value: sizeOf(['documents', 'policy-files', 'comp-files', 'photos', 'attachments']),
      cleanable: false,
      available
    },
    {
      key: 'ai-sessions',
      label: 'AI 会话',
      hint: '对话历史与记忆和业务库共用存储，不在这里直接抹掉',
      value: '随业务库',
      cleanable: false,
      available
    },
    {
      key: 'models',
      label: '本地模型',
      hint: '已下载的 4B / 8B 模型权重；在 AI 栏逐档管理',
      value: sizeOf(['models']),
      cleanable: false,
      available
    },
    {
      key: 'backups',
      label: '自动备份与更新前备份',
      hint: '应用管理的安全副本；必须逐份确认，外部目录不处理',
      value: sizeOf(['backups']),
      cleanable: false,
      available
    },
    {
      key: 'logs',
      label: '日志与操作记录',
      hint: '按设置的保留期自动清理；不提供一键全部删除',
      value: sizeOf(['logs']),
      cleanable: false,
      available
    },
    {
      key: 'diagnostics',
      label: '诊断报告',
      hint: '定位问题后可以安全重新生成',
      value: sizeOf(['diagnostics']),
      cleanable: true,
      available
    },
    {
      key: 'cache',
      label: '缓存与临时文件',
      hint: 'Chromium / GPU 缓存，删除后会自动重建',
      value: sizeOf(['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'ShaderCache']),
      cleanable: true,
      available
    }
  ]
})

async function reloadStorage() {
  await loadStorageInfo.value()
}

async function cleanupCategory(item) {
  if (!item.cleanable || cleanupBusy.value) return
  try {
    await ElMessageBox.confirm(
      `将清理「${item.label}」中的 ${item.value}。这类数据会由应用按需重新生成，不会删除学生记录、附件、模型或备份。`,
      `清理${item.label}`,
      { type: 'warning', confirmButtonText: '清理', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  cleanupBusy.value = item.key
  try {
    const result = await cleanupStorageCategory.value(item.key)
    if (!result?.ok) {
      ElMessage.error(result?.error || '清理未完成')
      return
    }
    ElMessage.success(`已清理，释放 ${formatBytes(result.removedBytes || 0)}`)
    await loadStorageInfo.value()
  } catch (error) {
    ElMessage.error(`清理失败：${error?.message || error}`)
  } finally {
    cleanupBusy.value = ''
  }
}

function onSettingsAction(event) {
  if (event?.detail?.name === 'open-storage') storageDrawer.value = true
}

onMounted(() => window.addEventListener('settings:action', onSettingsAction))
onBeforeUnmount(() => window.removeEventListener('settings:action', onSettingsAction))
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
.storage-error { margin-top: 10px; font-size: 12px; color: var(--danger-ink); }
.storage-detail-summary {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--card-2);
}
.storage-detail-summary span { color: var(--text-3); font-size: var(--fs-xs); }
.storage-detail-summary strong {
  color: var(--text-1);
  font-size: var(--fs-h3);
  font-variant-numeric: tabular-nums;
}
.storage-detail-list { display: grid; gap: 0; }
.storage-drawer__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
  flex-wrap: wrap;
}
</style>
