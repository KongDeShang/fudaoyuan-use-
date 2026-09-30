<template>
  <div class="safety-view">
    <div class="page-header">
      <h2 class="page-title">安全事件</h2>
      <div class="header-actions">
        <el-select v-model="filterLevel" placeholder="级别" clearable size="small" style="width: 120px">
          <el-option label="重大" value="重大" />
          <el-option label="较大" value="较大" />
          <el-option label="一般" value="一般" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增事件
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="safety-list">
        <div v-for="record in filteredRecords" :key="record.id" class="safety-item" :class="`safety-item--${record.level}`">
          <div class="safety-item__info">
            <div class="safety-item__title">{{ record.title }}</div>
            <div class="safety-item__meta">
              <span>{{ record.type }}</span>
              <span>{{ record.level }}</span>
              <span>{{ record.date }}</span>
            </div>
            <div v-if="record.description" class="safety-item__desc">{{ record.description }}</div>
            <div v-if="record.handling" class="safety-item__handling">处理：{{ record.handling }}</div>
          </div>
          <StatusBadge :label="record.status || '处理中'" :variant="record.status === '已处理' ? 'success' : record.status === '已上报' ? 'warning' : 'danger'" />
          <div class="safety-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Shield" title="暂无安全事件" description="点击上方按钮新增事件记录">
        <template #action><el-button type="primary" @click="openAdd">新增事件</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑事件' : '新增事件'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { uid, today } from '../utils/dates'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const filterLevel = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  title: '', type: '人身安全', level: '一般', date: today(),
  description: '', handling: '', status: '处理中', reported: false, notes: ''
})

const formFields = [
  { key: 'title', label: '事件标题', type: 'input', placeholder: '事件标题' },
  { key: 'type', label: '事件类型', type: 'select', options: ['人身安全', '财产安全', '消防安全', '网络安全', '心理危机', '自然灾害', '其他'] },
  { key: 'level', label: '级别', type: 'select', options: ['重大', '较大', '一般'] },
  { key: 'date', label: '发生日期', type: 'date' },
  { key: 'description', label: '事件描述', type: 'textarea', rows: 3, placeholder: '详细描述' },
  { key: 'handling', label: '处理措施', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: ['处理中', '已处理', '已上报', '已关闭'] },
  { key: 'reported', label: '已上报学校', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.safety]
  if (filterLevel.value) list = list.filter(s => s.level === filterLevel.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function openAdd() { editingId.value = null; Object.assign(formData, { title: '', type: '人身安全', level: '一般', date: today(), description: '', handling: '', status: '处理中', reported: false, notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { title: r.title, type: r.type, level: r.level, date: r.date, description: r.description, handling: r.handling, status: r.status, reported: r.reported, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.safety.findIndex(s => s.id === editingId.value); if (idx >= 0) Object.assign(store.safety[idx], data); ElMessage.success('已更新') }
  else { store.safety.push({ ...data, id: uid('safe'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('safety')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.safety.findIndex(s => s.id === r.id); if (idx >= 0) { store.safety.splice(idx, 1); store.markDirty('safety'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.safety-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.safety-list { display: flex; flex-direction: column; gap: 8px; }
.safety-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.safety-item:hover { background: var(--card-2, #fafafa); }
.safety-item--重大 { border-left: 3px solid var(--danger-ink, #b33431); }
.safety-item--较大 { border-left: 3px solid var(--warn-ink, #8a5d0a); }
.safety-item__info { flex: 1; min-width: 0; }
.safety-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.safety-item__meta { font-size: 12px; color: var(--text-3); margin-top: 4px; display: flex; gap: 12px; }
.safety-item__desc { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.safety-item__handling { font-size: 12px; color: var(--text-3); margin-top: 4px; font-style: italic; }
.safety-item__actions { display: flex; gap: 4px; flex-shrink: 0; }
</style>