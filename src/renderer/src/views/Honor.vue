<template>
  <div class="honor-view">
    <div class="page-header">
      <h2 class="page-title">评优榜样</h2>
      <div class="header-actions">
        <el-select v-model="filterType" placeholder="类型" clearable size="small" style="width: 140px">
          <el-option v-for="t in honorTypes" :key="t" :label="t" :value="t" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增荣誉
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="honor-list">
        <div v-for="record in filteredRecords" :key="record.id" class="honor-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="honor-item__info">
            <div class="honor-item__name">{{ record.studentName }}</div>
            <div class="honor-item__title">{{ record.title }}</div>
            <div class="honor-item__type">{{ record.type }} · {{ record.level || '' }}</div>
          </div>
          <StatusBadge :label="record.level || record.type" variant="success" />
          <div class="honor-item__date">{{ record.date }}</div>
          <div class="honor-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Trophy" title="暂无荣誉记录" description="点击上方按钮新增荣誉">
        <template #action><el-button type="primary" @click="openAdd">新增荣誉</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑荣誉' : '新增荣誉'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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

const honorTypes = ['奖学金', '三好学生', '优秀学生干部', '优秀团员', '优秀毕业生', '低空先锋', '德智体美劳之星', '其他']

const formData = reactive({
  studentName: '', title: '', type: '奖学金', level: '', date: '', issuer: '', notes: ''
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'title', label: '荣誉名称', type: 'input', placeholder: '如：国家奖学金' },
  { key: 'type', label: '类型', type: 'select', options: honorTypes },
  { key: 'level', label: '等级', type: 'select', options: ['国家级', '省级', '市级', '校级', '院级'] },
  { key: 'date', label: '获奖日期', type: 'date' },
  { key: 'issuer', label: '颁发单位', type: 'input', placeholder: '颁发单位' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.honor]
  if (filterType.value) list = list.filter(h => h.type === filterType.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function openAdd() {
  editingId.value = null
  Object.assign(formData, { studentName: '', title: '', type: '奖学金', level: '', date: '', issuer: '', notes: '' })
  editorRef.value?.open()
}

function openEdit(record) {
  editingId.value = record.id
  Object.assign(formData, { studentName: record.studentName, title: record.title, type: record.type, level: record.level, date: record.date, issuer: record.issuer, notes: record.notes })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.honor.findIndex(h => h.id === editingId.value)
    if (idx >= 0) Object.assign(store.honor[idx], data, { updatedAt: new Date().toISOString() })
    ElMessage.success('荣誉已更新')
  } else {
    store.honor.push({ ...data, id: uid('honor'), createdAt: today() })
    ElMessage.success('荣誉已添加')
  }
  store.markDirty('honor')
}

async function confirmDelete(record) {
  try {
    await ElMessageBox.confirm(`确定删除 ${record.studentName} 的「${record.title}」吗？`, '确认删除', { type: 'warning' })
    const idx = store.honor.findIndex(h => h.id === record.id)
    if (idx >= 0) { store.honor.splice(idx, 1); store.markDirty('honor'); ElMessage.success('已删除') }
  } catch (_) {}
}
</script>

<style scoped>
.honor-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.honor-list { display: flex; flex-direction: column; gap: 8px; }
.honor-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.honor-item:hover { background: var(--card-2, #fafafa); }
.honor-item__info { flex: 1; min-width: 0; }
.honor-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.honor-item__title { font-size: 14px; color: var(--accent); margin-top: 2px; }
.honor-item__type { font-size: 12px; color: var(--text-3); }
.honor-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.honor-item__actions { display: flex; gap: 4px; }
</style>