<template>
  <div class="stay-view">
    <div class="page-header">
      <h2 class="page-title">校外住宿</h2>
      <div class="header-actions">
        <el-select v-model="filterStatus" placeholder="状态" clearable size="small" style="width: 120px">
          <el-option label="申请中" value="申请中" />
          <el-option label="已批准" value="已批准" />
          <el-option label="已取消" value="已取消" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增申请
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="stay-list">
        <div v-for="record in filteredRecords" :key="record.id" class="stay-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="stay-item__info">
            <div class="stay-item__name">{{ record.studentName }}</div>
            <div class="stay-item__address">住址：{{ record.address }}</div>
            <div class="stay-item__contact">紧急联系人：{{ record.emergencyContact }} {{ record.emergencyPhone }}</div>
          </div>
          <StatusBadge :label="record.status" :variant="record.status === '已批准' ? 'success' : record.status === '申请中' ? 'warning' : 'default'" />
          <div class="stay-item__date">{{ record.startDate }}</div>
          <div class="stay-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="House" title="暂无校外住宿申请" description="点击上方按钮新增申请">
        <template #action><el-button type="primary" @click="openAdd">新增申请</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑申请' : '新增申请'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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
const filterStatus = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  studentName: '', address: '', emergencyContact: '', emergencyPhone: '', startDate: '', endDate: '', reason: '', status: '申请中', notes: ''
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'address', label: '校外住址', type: 'input', placeholder: '详细住址' },
  { key: 'emergencyContact', label: '紧急联系人', type: 'input', placeholder: '联系人姓名' },
  { key: 'emergencyPhone', label: '联系电话', type: 'input', placeholder: '联系人电话' },
  { key: 'startDate', label: '开始日期', type: 'date' },
  { key: 'endDate', label: '结束日期', type: 'date' },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: ['申请中', '已批准', '已取消'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.stay]
  if (filterStatus.value) list = list.filter(r => r.status === filterStatus.value)
  return list.sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))
})

function openAdd() {
  editingId.value = null
  Object.assign(formData, { studentName: '', address: '', emergencyContact: '', emergencyPhone: '', startDate: '', endDate: '', reason: '', status: '申请中', notes: '' })
  editorRef.value?.open()
}

function openEdit(record) {
  editingId.value = record.id
  Object.assign(formData, { studentName: record.studentName, address: record.address, emergencyContact: record.emergencyContact, emergencyPhone: record.emergencyPhone, startDate: record.startDate, endDate: record.endDate, reason: record.reason, status: record.status, notes: record.notes })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.stay.findIndex(r => r.id === editingId.value)
    if (idx >= 0) Object.assign(store.stay[idx], data, { updatedAt: new Date().toISOString() })
    ElMessage.success('申请已更新')
  } else {
    store.stay.push({ ...data, id: uid('stay'), createdAt: today() })
    ElMessage.success('申请已添加')
  }
  store.markDirty('stay')
}

async function confirmDelete(record) {
  try {
    await ElMessageBox.confirm('确定删除此申请吗？', '确认删除', { type: 'warning' })
    const idx = store.stay.findIndex(r => r.id === record.id)
    if (idx >= 0) { store.stay.splice(idx, 1); store.markDirty('stay'); ElMessage.success('已删除') }
  } catch (_) {}
}
</script>

<style scoped>
.stay-view { max-width: 1200px; margin: 0 auto; }
.stay-list { display: flex; flex-direction: column; gap: 8px; }
.stay-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.stay-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.stay-item__info { flex: 1; min-width: 0; }
.stay-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.stay-item__address { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.stay-item__contact { font-size: 12px; color: var(--text-3); }
.stay-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.stay-item__actions { display: flex; gap: 4px; }
</style>