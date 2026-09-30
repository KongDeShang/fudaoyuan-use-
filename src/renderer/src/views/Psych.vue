<template>
  <div class="psych-view">
    <div class="page-header">
      <h2 class="page-title">心理摸排</h2>
      <div class="header-actions">
        <el-select v-model="filterLevel" placeholder="风险等级" clearable size="small" style="width: 120px">
          <el-option label="高危" value="高危" />
          <el-option label="中危" value="中危" />
          <el-option label="低危" value="低危" />
          <el-option label="正常" value="正常" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增摸排
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="psych-list">
        <div v-for="record in filteredRecords" :key="record.id" class="psych-item" :class="`psych-item--${record.riskLevel}`">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="psych-item__info">
            <div class="psych-item__name">{{ record.studentName }}</div>
            <div class="psych-item__scale">{{ record.scale || '量表' }} · 得分：{{ record.score ?? '-' }}</div>
            <div v-if="record.assessment" class="psych-item__assessment">{{ record.assessment }}</div>
            <div v-if="record.intervention" class="psych-item__intervention">干预：{{ record.intervention }}</div>
          </div>
          <StatusBadge :label="record.riskLevel || '正常'" :variant="riskVariant(record.riskLevel)" />
          <div class="psych-item__date">{{ record.date }}</div>
          <div class="psych-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="FirstAidKit" title="暂无心理摸排记录" description="点击上方按钮新增摸排记录">
        <template #action><el-button type="primary" @click="openAdd">新增摸排</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑摸排' : '新增摸排'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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
const filterLevel = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  studentName: '', scale: 'SCL-90', score: 0, riskLevel: '正常',
  date: today(), assessment: '', intervention: '', followUp: false, notes: ''
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'scale', label: '量表', type: 'select', options: ['SCL-90', 'SDS', 'SAS', 'PHQ-9', 'UPI', '其他'] },
  { key: 'score', label: '得分', type: 'number' },
  { key: 'riskLevel', label: '风险等级', type: 'select', options: ['高危', '中危', '低危', '正常'] },
  { key: 'date', label: '摸排日期', type: 'date' },
  { key: 'assessment', label: '评估', type: 'textarea', rows: 2, placeholder: '评估结果' },
  { key: 'intervention', label: '干预措施', type: 'textarea', rows: 2 },
  { key: 'followUp', label: '需跟进', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.psych]
  if (filterLevel.value) list = list.filter(p => p.riskLevel === filterLevel.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function riskVariant(level) {
  if (level === '高危') return 'danger'
  if (level === '中危') return 'warning'
  if (level === '低危') return 'info'
  return 'success'
}

function openAdd() { editingId.value = null; Object.assign(formData, { studentName: '', scale: 'SCL-90', score: 0, riskLevel: '正常', date: today(), assessment: '', intervention: '', followUp: false, notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { studentName: r.studentName, scale: r.scale, score: r.score, riskLevel: r.riskLevel, date: r.date, assessment: r.assessment, intervention: r.intervention, followUp: r.followUp, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.psych.findIndex(p => p.id === editingId.value); if (idx >= 0) Object.assign(store.psych[idx], data); ElMessage.success('已更新') }
  else { store.psych.push({ ...data, id: uid('psych'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('psych')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.psych.findIndex(p => p.id === r.id); if (idx >= 0) { store.psych.splice(idx, 1); store.markDirty('psych'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.psych-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.psych-list { display: flex; flex-direction: column; gap: 8px; }
.psych-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.psych-item:hover { background: var(--card-2, #fafafa); }
.psych-item--高危 { border-left: 3px solid var(--danger-ink, #b33431); }
.psych-item--中危 { border-left: 3px solid var(--warn-ink, #8a5d0a); }
.psych-item__info { flex: 1; min-width: 0; }
.psych-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.psych-item__scale { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.psych-item__assessment { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.psych-item__intervention { font-size: 12px; color: var(--text-3); margin-top: 2px; font-style: italic; }
.psych-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.psych-item__actions { display: flex; gap: 4px; }
</style>