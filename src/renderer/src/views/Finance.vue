<template>
  <div class="finance-view">
    <div class="page-header">
      <h2 class="page-title">家庭困难</h2>
      <div class="header-actions">
        <el-select v-model="filterType" placeholder="类型" clearable size="small" style="width: 120px">
          <el-option label="认定" value="认定" />
          <el-option label="助学金" value="助学金" />
          <el-option label="勤工俭学" value="勤工俭学" />
          <el-option label="困难补助" value="困难补助" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="finance-list">
        <div v-for="record in filteredRecords" :key="record.id" class="finance-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="finance-item__info">
            <div class="finance-item__name">{{ record.studentName }}</div>
            <div class="finance-item__type">{{ record.type }} · {{ record.level || '' }}</div>
            <div v-if="record.amount" class="finance-item__amount">¥{{ record.amount.toLocaleString() }}</div>
          </div>
          <StatusBadge :label="record.status || '已认定'" :variant="record.status === '已认定' ? 'success' : 'info'" />
          <div class="finance-item__date">{{ record.date }}</div>
          <div class="finance-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Money" title="暂无家庭困难记录" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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
const filterType = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  studentName: '', type: '认定', level: '', amount: 0, date: today(), reason: '', status: '已认定', notes: ''
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'type', label: '类型', type: 'select', options: ['认定', '助学金', '勤工俭学', '困难补助', '学费减免', '贷款'] },
  { key: 'level', label: '等级', type: 'select', options: ['特别困难', '困难', '一般困难'] },
  { key: 'amount', label: '金额', type: 'number' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: ['已认定', '已发放', '待审批'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.finance]
  if (filterType.value) list = list.filter(r => r.type === filterType.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function openAdd() {
  editingId.value = null
  Object.assign(formData, { studentName: '', type: '认定', level: '', amount: 0, date: today(), reason: '', status: '已认定', notes: '' })
  editorRef.value?.open()
}

function openEdit(record) {
  editingId.value = record.id
  Object.assign(formData, { studentName: record.studentName, type: record.type, level: record.level, amount: record.amount, date: record.date, reason: record.reason, status: record.status, notes: record.notes })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.finance.findIndex(r => r.id === editingId.value)
    if (idx >= 0) Object.assign(store.finance[idx], data, { updatedAt: new Date().toISOString() })
    ElMessage.success('记录已更新')
  } else {
    store.finance.push({ ...data, id: uid('fin'), createdAt: today() })
    ElMessage.success('记录已添加')
  }
  store.markDirty('finance')
}

async function confirmDelete(record) {
  try {
    await ElMessageBox.confirm('确定删除此记录吗？', '确认删除', { type: 'warning' })
    const idx = store.finance.findIndex(r => r.id === record.id)
    if (idx >= 0) { store.finance.splice(idx, 1); store.markDirty('finance'); ElMessage.success('已删除') }
  } catch (_) {}
}
</script>

<style scoped>
.finance-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.finance-list { display: flex; flex-direction: column; gap: 8px; }
.finance-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.finance-item:hover { background: var(--card-2, #fafafa); }
.finance-item__info { flex: 1; min-width: 0; }
.finance-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.finance-item__type { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.finance-item__amount { font-size: 14px; font-weight: 700; color: var(--accent); margin-top: 2px; }
.finance-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.finance-item__actions { display: flex; gap: 4px; }
</style>