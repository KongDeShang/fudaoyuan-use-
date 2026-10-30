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
      <el-button type="primary" @click="exportArchiveData"><el-icon><Download /></el-icon> 完整备份（含全部数据）</el-button>
      <el-button @click="importArchiveData"><el-icon><Upload /></el-icon> 从完整备份恢复</el-button>
      <el-button link @click="migrationOpen = true"><el-icon><Switch /></el-icon> 换机迁移向导</el-button>
    </div>

    <!-- R2-3：换机迁移——按步骤引导，不另做第二套导出/导入；B-3 补齐加密数据的口令交接与校验。 -->
    <el-dialog v-model="migrationOpen" title="换机迁移向导" width="560px">
      <ol class="migration-steps">
        <li>在新电脑上安装同一版本的应用并打开；</li>
        <li>回到这台电脑，点下方「现在完整备份」，把 ZIP 存到 U 盘或共享目录；</li>
        <li>新电脑上点「从完整备份恢复」，选择那个 ZIP；</li>
        <li>若旧机开过「数据加密」：恢复时会要求输入「数据口令」解锁，务必带上它（与备份 ZIP 口令不是同一个）；</li>
        <li>恢复完成后，在新电脑「设置 → 关于本程序」重新输入授权码，并核对数据加密状态与记录数量；</li>
        <li>确认新电脑数据齐全后，再卸载旧电脑；卸载确认页默认会删除旧机的全部应用数据，包括本地模型。</li>
      </ol>
      <template #footer>
        <el-button @click="migrationOpen = false">关闭</el-button>
        <el-button type="primary" @click="migrationOpen = false; exportArchiveData()">现在完整备份</el-button>
      </template>
    </el-dialog>

    <p class="data-note">
      完整备份是一个 ZIP：业务数据、设置偏好、上传的材料/照片/资料文件都在里面。
      AI 模型和运行时缓存属于可重新下载/生成的内容，不放进包，避免几个 GB 的模型把备份拖垮。
      每次安装更新前，应用会先留一份更新前安全副本；它只含数据，材料请用完整备份。
      卸载默认删除本机全部应用数据，包括备份文件与本地模型。
    </p>
  </el-card>

  <DataEncryptionCard />

  <el-card id="sec-storage" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">数据存储位置</span>
        <span v-if="storageInfo" class="card-badge">{{ formatBytes(storageInfo.totalBytes) }}</span>
      </div>
    </template>

    <button
      type="button"
      class="storage-toggle"
      :aria-expanded="String(storageOpen)"
      aria-controls="storage-details"
      @click="storageOpen = !storageOpen"
    >
      <span class="storage-toggle__pill">数据明细</span>
      <span class="storage-toggle__summary">
        {{ storageInfo?.ok ? `${storageCategories.length} 类 · ${formatBytes(storageInfo.totalBytes)}` : storageBusy ? '统计中…' : '暂不可用' }}
      </span>
      <el-icon class="storage-toggle__chevron" aria-hidden="true"><ArrowDown /></el-icon>
    </button>

    <div v-show="storageOpen" id="storage-details" class="storage-details">
      <p class="storage-path">{{ storagePathText || '正在读取本机数据目录' }}</p>

      <div class="storage-pills">
        <button
          v-for="item in storageCategories"
          :key="item.key"
          type="button"
          class="storage-pill"
          :class="{ 'is-clean': item.action === 'cleanup', 'is-disabled': !item.available }"
          :title="item.hint"
          :aria-label="`${item.label}：${item.actionLabel}`"
          :disabled="!item.available || cleanupBusy === item.key"
          @click="runCategoryAction(item)"
        >
          <span class="storage-pill__name">{{ item.label }}</span>
          <span class="storage-pill__value">{{ item.value }}</span>
          <span class="storage-pill__action">{{ cleanupBusy === item.key ? '清理中…' : item.actionLabel }}</span>
        </button>
      </div>

      <p class="data-note">
        绿色胶囊是“去对应的管理页”，红色胶囊才会真正清理。学生与业务记录、附件、模型和备份不会被顺手删除；外部备份目录只显示路径。
      </p>

      <div class="storage-actions">
        <el-button :disabled="!isElectronMode || storageBusy || !storagePathText" @click="openDataDir">打开数据目录</el-button>
        <el-button :loading="storageBusy" @click="reloadStorage">{{ storageBusy ? '统计中…' : '重新统计' }}</el-button>
      </div>

      <div
        v-if="storageNotice"
        class="storage-feedback"
        :class="[`storage-feedback--${storageNotice.tone}`]"
        role="status"
        aria-live="polite"
      >
        <span class="storage-feedback__dot" aria-hidden="true" />
        <span class="storage-feedback__body">
          <span class="storage-feedback__text">{{ storageNotice.text }}</span>
          <span class="storage-feedback__meta">{{ storageResultText }}</span>
        </span>
      </div>
      <p
        v-else
        class="storage-result"
        :class="{ 'storage-result--error': storageLastResult && !storageLastResult.ok }"
        aria-live="polite"
      >
        {{ storageResultText }}
      </p>
    </div>

    <p v-if="!isElectronMode" class="data-note">网页预览版的数据保存在浏览器本地，安装版可查看文件明细。</p>
    <p v-else-if="storageError" class="storage-error">{{ storageError }}</p>
    <p v-else-if="!storageOpen" class="data-note">卸载程序默认会删除这里的全部文件（含本地模型）；如需保留，请先做完整备份。</p>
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
import { computed, onBeforeUnmount, onMounted, ref, toRefs } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { formatBytes } from '../../utils/formatBytes'
import { openPath } from '../../utils/ebridge'
import DataCheckPanel from './DataCheckPanel.vue'
import SettingsRow from './SettingsRow.vue'
import DataEncryptionCard from './DataEncryptionCard.vue'
import { Switch } from '@element-plus/icons-vue'

const props = defineProps({ ctx: { type: Object, required: true } })
const router = useRouter()
const storageOpen = ref(false)
// R2-3：换机迁移向导
const migrationOpen = ref(false)
const cleanupBusy = ref('')
const storageNotice = ref(null)
const {
  isElectronMode, backupState, storageInfo, storagePathText, storageBusy, storageError, storageLastResult,
  exportArchiveData, importArchiveData,
  openDataDir, dataStats, loadStorageInfo, cleanupStorageCategory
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

const storageResultText = computed(() => {
  const result = storageLastResult.value
  if (storageBusy.value) return '正在重新扫描数据目录，模型文件较多时可能需要几秒…'
  if (!result) return '尚未手动重新统计'
  const time = result.finishedAt
    ? new Date(result.finishedAt).toLocaleTimeString('zh-CN', { hour12: false })
    : ''
  if (!result.ok) return `最近统计 ${time} · 失败：${result.error || storageError.value || '原因未知'}`
  const count = Array.isArray(result.entries) ? result.entries.length : 0
  return `最近统计 ${time} · ${count} 项 · ${formatBytes(Number(result.totalBytes) || 0)}`
})

const storageCategories = computed(() => {
  const available = !!storageInfo.value?.ok && !!storageEntries.value
  return [
    {
      key: 'business',
      label: '学生与业务记录',
      hint: '学生、成绩、考勤、谈话、心理等业务库；去数据体检查看缺口与重复',
      value: `${businessCount.value} 条 · ${sizeOf(['IndexedDB', 'Local Storage'])}`,
      action: 'route',
      to: '/health',
      actionLabel: '去数据体检',
      cleanable: false,
      available: true
    },
    {
      key: 'attachments',
      label: '照片与附件',
      hint: '用户导入的原始材料与应用生成文件；打开数据目录逐项查看',
      value: sizeOf(['documents', 'policy-files', 'comp-files', 'photos', 'attachments']),
      action: 'open',
      dir: '',
      actionLabel: '打开目录',
      cleanable: false,
      available
    },
    {
      key: 'ai-sessions',
      label: 'AI 会话',
      hint: '对话历史与记忆和业务库共用存储；去 AI 助手查看会话',
      value: '随业务库',
      action: 'route',
      to: '/ai',
      actionLabel: '去 AI 助手',
      cleanable: false,
      available: true
    },
    {
      key: 'models',
      label: '本地模型',
      hint: '已下载的 4B / 8B 模型权重；在 AI 设置里逐档管理',
      value: sizeOf(['models']),
      action: 'settings-ai',
      actionLabel: '管理模型',
      cleanable: false,
      available: true
    },
    {
      key: 'backups',
      label: '自动备份与更新前备份',
      hint: '应用管理的安全副本；打开备份目录逐份确认',
      value: sizeOf(['backups']),
      action: 'open',
      dir: 'backups',
      actionLabel: '打开备份目录',
      cleanable: false,
      available
    },
    {
      key: 'logs',
      label: '日志与操作记录',
      hint: '按设置的保留期自动清理；去操作日志查看',
      value: sizeOf(['logs']),
      action: 'route',
      to: '/logs',
      actionLabel: '查看日志',
      cleanable: false,
      available: true
    },
    {
      key: 'diagnostics',
      label: '诊断报告',
      hint: '定位问题后可以安全重新生成',
      value: sizeOf(['diagnostics']),
      action: 'cleanup',
      actionLabel: '清理',
      cleanable: true,
      available
    },
    {
      key: 'cache',
      label: '缓存与临时文件',
      hint: 'Chromium / GPU 缓存，删除后会自动重建',
      value: sizeOf([
        'Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache',
        'DawnWebGPUCache', 'ShaderCache', 'GrShaderCache', 'CachedData',
        'blob_storage', 'Crashpad', 'cache-runtime', 'component_crx_cache',
        'extensions_crx_cache'
      ]),
      action: 'cleanup',
      actionLabel: '清理',
      cleanable: true,
      available
    }
  ]
})

async function reloadStorage() {
  const result = await loadStorageInfo.value()
  if (result?.ok) {
    storageNotice.value = { tone: 'success', text: '统计完成，明细已更新。' }
    ElMessage.success('重新统计完成')
  } else {
    storageNotice.value = { tone: 'error', text: result?.error || '重新统计失败' }
    ElMessage.error(result?.error || '重新统计失败')
  }
}

async function openStorageFolder(dir = '') {
  const base = String(storagePathText.value || '').trim()
  if (!base) {
    ElMessage.warning('还没有拿到数据目录路径')
    return
  }
  const sep = base.includes('\\') ? '\\' : '/'
  const target = dir ? `${base.replace(/[\\/]+$/, '')}${sep}${dir}` : base
  const error = await openPath(target)
  if (!error) return
  // 备份目录可能尚未创建；回落到数据根目录，至少让用户能自己看。
  if (dir) {
    const fallbackError = await openPath(base)
    if (!fallbackError) return
  }
  ElMessage.error(`打开目录失败：${error}`)
}

function runCategoryAction(item) {
  if (!item.available || cleanupBusy.value) return
  if (item.action === 'cleanup') return cleanupCategory(item)
  if (item.action === 'route') return router.push(item.to)
  if (item.action === 'settings-ai') return router.push({ path: '/settings', query: { tab: 'ai' } })
  if (item.action === 'open') return openStorageFolder(item.dir)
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
      const failedNames = Array.isArray(result?.failed)
        ? result.failed.map(entry => entry?.name).filter(Boolean).join('、')
        : ''
      const released = formatBytes(Number(result?.removedBytes) || 0)
      const text = `${result?.error || '清理未完成'}${failedNames ? `：${failedNames}` : ''}。已释放 ${released}；请退出应用后再次点击清理。`
      storageNotice.value = { tone: 'warning', text }
      ElMessage.warning(text)
      await loadStorageInfo.value()
      return
    }
    const text = `清理完成，实际释放 ${formatBytes(result.removedBytes || 0)}；剩余 ${formatBytes(result.remainingBytes || 0)}。`
    storageNotice.value = { tone: 'success', text }
    ElMessage.success(text)
    await loadStorageInfo.value()
  } catch (error) {
    const text = `清理失败：${error?.message || error}`
    storageNotice.value = { tone: 'error', text }
    ElMessage.error(text)
  } finally {
    cleanupBusy.value = ''
  }
}

function onSettingsAction(event) {
  if (event?.detail?.name === 'open-storage') storageOpen.value = true
}

function onSettingsExpand(event) {
  if (['sec-storage', 'action-storage-details'].includes(event?.detail)) storageOpen.value = true
}

onMounted(() => {
  window.addEventListener('settings:action', onSettingsAction)
  window.addEventListener('settings:expand', onSettingsExpand)
})
onBeforeUnmount(() => {
  window.removeEventListener('settings:action', onSettingsAction)
  window.removeEventListener('settings:expand', onSettingsExpand)
})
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
.migration-steps { margin: 0; padding-left: 20px; color: var(--text-2); font-size: var(--fs-sm); line-height: 2; }
.data-note { font-size: 12px; color: var(--text-3); margin: 12px 0 0; line-height: 1.7; }
.storage-error { margin-top: 10px; font-size: 12px; color: var(--danger-ink); }
.storage-result {
  margin: 10px 2px 0;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.6;
}
.storage-result--error { color: var(--danger-ink); }
.storage-feedback {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-top: 10px;
  padding: 9px 11px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: var(--card-2);
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.55;
}
.storage-feedback__dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--text-mute);
}
.storage-feedback__body { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.storage-feedback__text { color: var(--text-2); }
.storage-feedback__meta { color: var(--text-3); font-size: 11.5px; }
.storage-feedback--success { border-color: var(--ok-line); background: var(--ok-soft); }
.storage-feedback--success .storage-feedback__dot { background: var(--ok); }
.storage-feedback--warning { border-color: var(--warn-line); background: var(--warn-soft); }
.storage-feedback--warning .storage-feedback__dot { background: var(--warn); }
.storage-feedback--error { border-color: var(--danger-line); background: var(--danger-soft); }
.storage-feedback--error .storage-feedback__dot { background: var(--danger); }
.storage-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--card-2);
  color: var(--text-2);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--dur-fast) var(--ease), background var(--dur-fast) var(--ease);
}
.storage-toggle:hover { border-color: var(--accent-line, var(--accent)); }
.storage-toggle__pill {
  flex: none;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: var(--fs-2xs);
  font-weight: var(--weight-md);
}
.storage-toggle__summary { flex: 1; min-width: 0; color: var(--text-3); font-size: var(--fs-xs); }
.storage-toggle__chevron { flex: none; transition: transform var(--dur-fast) var(--ease); }
.storage-toggle[aria-expanded="true"] .storage-toggle__chevron { transform: rotate(180deg); }
.storage-details { margin-top: 10px; }
.storage-path {
  margin: 0 0 10px;
  color: var(--text-mute);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  word-break: break-all;
}
.storage-pills { display: flex; flex-wrap: wrap; gap: 8px; }
.storage-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 11px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: var(--card);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-2xs);
  line-height: 1.4;
  cursor: pointer;
  transition: border-color var(--dur-fast) var(--ease), background var(--dur-fast) var(--ease), transform var(--dur-fast) var(--ease);
}
.storage-pill:hover { border-color: var(--accent); }
.storage-pill.is-clean { border-color: color-mix(in srgb, var(--danger-ink) 26%, var(--line-2)); }
.storage-pill.is-clean .storage-pill__action { color: var(--danger-ink); }
.storage-pill.is-disabled { opacity: .55; cursor: not-allowed; }
.storage-pill.is-disabled:hover { border-color: var(--line-2); transform: none; }
.storage-pill__name { color: var(--text-1); font-weight: var(--weight-md); }
.storage-pill__value { color: var(--text-3); font-variant-numeric: tabular-nums; }
.storage-pill__action { color: var(--accent-ink); font-weight: var(--weight-md); }
.storage-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
  flex-wrap: wrap;
}
</style>
