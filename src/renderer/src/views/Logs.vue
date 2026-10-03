<template>
  <div class="logs-view">
    <div class="page-header">
      <h2 class="page-title">操作日志</h2>
      <div class="header-actions">
        <el-select v-model="filterAction" placeholder="操作类型" aria-label="操作类型" clearable size="small" style="width: 120px">
          <el-option v-for="a in actionTypes" :key="a" :label="a" :value="a" />
        </el-select>
        <el-button size="small" @click="clearLogs">
          <el-icon><Delete /></el-icon> 清空
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredLogs.length" class="log-list">
        <div v-for="log in filteredLogs" :key="log.id" class="log-item">
          <div class="log-item__time">{{ log.timestamp }}</div>
          <StatusBadge :label="log.action" :variant="actionVariant(log.action)" />
          <div class="log-item__detail">{{ log.detail || log.target || '' }}</div>
        </div>
      </div>
      <EmptyState v-else icon="Notebook" title="暂无操作日志" description="操作会自动记录" />
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'

const store = useAppStore()
const filterAction = ref('')

const actionTypes = ['添加', '编辑', '删除', '导入', '导出', '登录', '备份', '恢复']

const filteredLogs = computed(() => {
  let list = [...store.logs]
  if (filterAction.value) list = list.filter(l => l.action === filterAction.value)
  return list.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
})

function actionVariant(action) {
  if (action === '删除') return 'danger'
  if (action === '添加') return 'success'
  if (action === '编辑') return 'warning'
  return 'info'
}

async function clearLogs() {
  try {
    await ElMessageBox.confirm('确定清空所有操作日志吗？', '清空日志', { type: 'warning' })
    store.logs = []
    store.markDirty('logs')
    ElMessage.success('日志已清空')
  } catch (_) {}
}
</script>

<style scoped>
.logs-view { max-width: 1200px; margin: 0 auto; }
.log-list { display: flex; flex-direction: column; gap: 4px; }
.log-item { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: var(--r-xs, 6px); transition: background var(--dur-fast); }
.log-item:hover { background: var(--card-2, #fafafa); }
.log-item__time { font-size: 12px; color: var(--text-mute); min-width: 140px; font-family: monospace; }
.log-item__detail { font-size: 13px; color: var(--text-2); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>