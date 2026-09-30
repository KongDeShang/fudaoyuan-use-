<template>
  <div class="org-view">
    <div class="page-header">
      <h2 class="page-title">班团组织</h2>
      <div class="header-actions">
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增任职
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="store.org.length" class="org-list">
        <div v-for="record in sortedRecords" :key="record.id" class="org-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="org-item__info">
            <div class="org-item__name">{{ record.studentName }}</div>
            <div class="org-item__role">{{ record.position }} · {{ record.org }}</div>
            <div class="org-item__term">{{ record.startDate }} → {{ record.endDate || '至今' }}</div>
          </div>
          <StatusBadge :label="record.endDate ? '已卸任' : '在任'" :variant="record.endDate ? 'default' : 'success'" />
          <div class="org-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="UserFilled" title="暂无班团任职" description="点击上方按钮新增任职记录">
        <template #action><el-button type="primary" @click="openAdd">新增任职</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑任职' : '新增任职'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { uid, today } from '../utils/dates'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({ studentName: '', position: '', org: '', startDate: '', endDate: '', notes: '' })
const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'position', label: '职务', type: 'select', options: ['班长', '副班长', '团支书', '学习委员', '生活委员', '文体委员', '心理委员', '组织委员', '宣传委员', '其他'] },
  { key: 'org', label: '组织', type: 'input', placeholder: '如：2024级计算机1班' },
  { key: 'startDate', label: '开始日期', type: 'date' },
  { key: 'endDate', label: '结束日期', type: 'date' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const sortedRecords = computed(() => [...store.org].sort((a, b) => (a.endDate || 'z').localeCompare(b.endDate || 'z')))

function openAdd() { editingId.value = null; Object.assign(formData, { studentName: '', position: '', org: '', startDate: '', endDate: '', notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { studentName: r.studentName, position: r.position, org: r.org, startDate: r.startDate, endDate: r.endDate, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.org.findIndex(o => o.id === editingId.value); if (idx >= 0) Object.assign(store.org[idx], data); ElMessage.success('已更新') }
  else { store.org.push({ ...data, id: uid('org'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('org')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.org.findIndex(o => o.id === r.id); if (idx >= 0) { store.org.splice(idx, 1); store.markDirty('org'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.org-view { max-width: 1200px; margin: 0 auto; }
.org-list { display: flex; flex-direction: column; gap: 8px; }
.org-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.org-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.org-item__info { flex: 1; min-width: 0; }
.org-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.org-item__role { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.org-item__term { font-size: 12px; color: var(--text-3); }
.org-item__actions { display: flex; gap: 4px; }
</style>