<template>
  <div class="focus-view">
    <div class="page-header">
      <h2 class="page-title">重点学生</h2>
      <div class="header-actions">
        <el-select v-model="filterLevel" placeholder="关注级别" clearable size="small" style="width: 120px">
          <el-option label="一级 (L1)" value="L1" />
          <el-option label="二级 (L2)" value="L2" />
          <el-option label="三级 (L3)" value="L3" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增关注
        </el-button>
      </div>
    </div>

    <!-- 统计 -->
    <div class="focus-stats">
      <div class="focus-stat focus-stat--l1">
        <span class="focus-stat__value">{{ l1Count }}</span>
        <span class="focus-stat__label">一级关注</span>
      </div>
      <div class="focus-stat focus-stat--l2">
        <span class="focus-stat__value">{{ l2Count }}</span>
        <span class="focus-stat__label">二级关注</span>
      </div>
      <div class="focus-stat focus-stat--l3">
        <span class="focus-stat__value">{{ l3Count }}</span>
        <span class="focus-stat__label">三级关注</span>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="focus-list">
        <div v-for="record in filteredRecords" :key="record.id" class="focus-item" :class="`focus-item--${record.level}`">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="focus-item__info">
            <div class="focus-item__name">{{ record.studentName }}</div>
            <div class="focus-item__category">{{ record.category }} · {{ record.reason || '未填写原因' }}</div>
            <div v-if="record.measures" class="focus-item__measures">干预措施：{{ record.measures }}</div>
          </div>
          <StatusBadge :label="record.level" :variant="record.level === 'L1' ? 'danger' : record.level === 'L2' ? 'warning' : 'info'" />
          <div class="focus-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="View" title="暂无重点学生" description="点击上方按钮新增关注学生">
        <template #action><el-button type="primary" @click="openAdd">新增关注</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑关注' : '新增关注'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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

const formData = reactive({ studentName: '', category: '心理', level: 'L2', reason: '', measures: '', notes: '' })
const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'category', label: '关注类别', type: 'select', options: ['心理', '学业', '经济', '身体', '行为', '情感', '安全'] },
  { key: 'level', label: '关注级别', type: 'select', options: [{ label: 'L1 (最高)', value: 'L1' }, { label: 'L2', value: 'L2' }, { label: 'L3', value: 'L3' }] },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2, placeholder: '关注原因' },
  { key: 'measures', label: '干预措施', type: 'textarea', rows: 2, placeholder: '已采取或计划采取的措施' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const l1Count = computed(() => store.focus.filter(f => f.level === 'L1').length)
const l2Count = computed(() => store.focus.filter(f => f.level === 'L2').length)
const l3Count = computed(() => store.focus.filter(f => f.level === 'L3').length)

const filteredRecords = computed(() => {
  let list = [...store.focus]
  if (filterLevel.value) list = list.filter(f => f.level === filterLevel.value)
  return list.sort((a, b) => {
    const order = { L1: 0, L2: 1, L3: 2 }
    return (order[a.level] ?? 3) - (order[b.level] ?? 3)
  })
})

function openAdd() { editingId.value = null; Object.assign(formData, { studentName: '', category: '心理', level: 'L2', reason: '', measures: '', notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { studentName: r.studentName, category: r.category, level: r.level, reason: r.reason, measures: r.measures, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.focus.findIndex(f => f.id === editingId.value); if (idx >= 0) Object.assign(store.focus[idx], data); ElMessage.success('已更新') }
  else { store.focus.push({ ...data, id: uid('focus'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('focus')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.focus.findIndex(f => f.id === r.id); if (idx >= 0) { store.focus.splice(idx, 1); store.markDirty('focus'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.focus-view { max-width: 1200px; margin: 0 auto; }
.focus-stats { display: flex; gap: 24px; margin-bottom: 16px; }
.focus-stat { display: flex; align-items: baseline; gap: 6px; }
.focus-stat__value { font-size: 24px; font-weight: 700; }
.focus-stat__label { font-size: 13px; color: var(--text-3); }
.focus-stat--l1 .focus-stat__value { color: var(--danger-ink, #b33431); }
.focus-stat--l2 .focus-stat__value { color: var(--warn-ink, #8a5d0a); }
.focus-stat--l3 .focus-stat__value { color: var(--info-ink, #3d5f9c); }
.focus-list { display: flex; flex-direction: column; gap: 8px; }
.focus-item { display: flex; align-items: flex-start; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.focus-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.focus-item--l1 { border-left: 3px solid var(--danger-ink, #b33431); }
.focus-item--l2 { border-left: 3px solid var(--warn-ink, #8a5d0a); }
.focus-item--l3 { border-left: 3px solid var(--info-ink, #3d5f9c); }
.focus-item__info { flex: 1; min-width: 0; }
.focus-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.focus-item__category { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.focus-item__measures { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.focus-item__actions { display: flex; gap: 4px; }
</style>