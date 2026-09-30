<template>
  <div class="leave-view">
    <div class="page-header">
      <h2 class="page-title">假期动向</h2>
      <div class="header-actions">
        <el-select v-model="filterStatus" placeholder="状态" clearable size="small" style="width: 120px">
          <el-option label="离校" value="离校" />
          <el-option label="返校" value="返校" />
          <el-option label="留校" value="留校" />
          <el-option label="延迟返校" value="延迟返校" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="leave-list">
        <div v-for="record in filteredRecords" :key="record.id" class="leave-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="leave-item__info">
            <div class="leave-item__name">{{ record.studentName }}</div>
            <div class="leave-item__dates">{{ record.leaveDate }} → {{ record.returnDate || '待定' }}</div>
            <div v-if="record.destination" class="leave-item__dest">去向：{{ record.destination }}</div>
          </div>
          <StatusBadge :label="record.status" :variant="statusVariant(record.status)" />
          <span v-if="record.parentKnown" class="leave-item__parent">家长知情 ✓</span>
          <div class="leave-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Position" title="暂无假期动向" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑动向' : '新增动向'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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
  studentName: '', status: '离校', leaveDate: '', returnDate: '', destination: '', reason: '', parentKnown: false, notes: ''
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'status', label: '状态', type: 'select', options: ['离校', '返校', '留校', '延迟返校'] },
  { key: 'leaveDate', label: '离校日期', type: 'date' },
  { key: 'returnDate', label: '返校日期', type: 'date' },
  { key: 'destination', label: '去向', type: 'input', placeholder: '去向地点' },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2 },
  { key: 'parentKnown', label: '家长知情', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.leave]
  if (filterStatus.value) list = list.filter(r => r.status === filterStatus.value)
  return list.sort((a, b) => String(b.leaveDate).localeCompare(String(a.leaveDate)))
})

function statusVariant(s) {
  if (s === '返校') return 'success'
  if (s === '离校') return 'warning'
  if (s === '留校') return 'info'
  return 'danger'
}

function openAdd() {
  editingId.value = null
  Object.assign(formData, { studentName: '', status: '离校', leaveDate: '', returnDate: '', destination: '', reason: '', parentKnown: false, notes: '' })
  editorRef.value?.open()
}

function openEdit(record) {
  editingId.value = record.id
  Object.assign(formData, { studentName: record.studentName, status: record.status, leaveDate: record.leaveDate, returnDate: record.returnDate, destination: record.destination, reason: record.reason, parentKnown: record.parentKnown, notes: record.notes })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.leave.findIndex(r => r.id === editingId.value)
    if (idx >= 0) Object.assign(store.leave[idx], data, { updatedAt: new Date().toISOString() })
    ElMessage.success('动向已更新')
  } else {
    store.leave.push({ ...data, id: uid('leave'), createdAt: today() })
    ElMessage.success('动向已添加')
  }
  store.markDirty('leave')
}

async function confirmDelete(record) {
  try {
    await ElMessageBox.confirm('确定删除此记录吗？', '确认删除', { type: 'warning' })
    const idx = store.leave.findIndex(r => r.id === record.id)
    if (idx >= 0) { store.leave.splice(idx, 1); store.markDirty('leave'); ElMessage.success('已删除') }
  } catch (_) {}
}
</script>

<style scoped>
.leave-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.leave-list { display: flex; flex-direction: column; gap: 8px; }
.leave-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.leave-item:hover { background: var(--card-2, #fafafa); }
.leave-item__info { flex: 1; min-width: 0; }
.leave-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.leave-item__dates { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.leave-item__dest { font-size: 12px; color: var(--text-3); }
.leave-item__parent { font-size: 12px; color: var(--success-ink, #0b7a51); }
.leave-item__actions { display: flex; gap: 4px; }
</style>