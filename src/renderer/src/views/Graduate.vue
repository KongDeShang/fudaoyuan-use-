<template>
  <div class="graduate-view">
    <div class="page-header">
      <h2 class="page-title">毕业生就业</h2>
      <div class="header-actions">
        <el-select v-model="filterStatus" placeholder="就业状态" clearable size="small" style="width: 140px">
          <el-option label="已签约" value="已签约" />
          <el-option label="待就业" value="待就业" />
          <el-option label="升学" value="升学" />
          <el-option label="创业" value="创业" />
          <el-option label="灵活就业" value="灵活就业" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <!-- 统计 -->
    <div class="grad-stats">
      <div class="grad-stat">
        <span class="grad-stat__value">{{ totalCount }}</span>
        <span class="grad-stat__label">总人数</span>
      </div>
      <div class="grad-stat">
        <span class="grad-stat__value">{{ employmentRate }}%</span>
        <span class="grad-stat__label">就业率</span>
      </div>
      <div class="grad-stat">
        <span class="grad-stat__value">{{ signedCount }}</span>
        <span class="grad-stat__label">已签约</span>
      </div>
      <div class="grad-stat">
        <span class="grad-stat__value">{{ pendingCount }}</span>
        <span class="grad-stat__label">待就业</span>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="grad-list">
        <div v-for="record in filteredRecords" :key="record.id" class="grad-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="grad-item__info">
            <div class="grad-item__name">{{ record.studentName }}</div>
            <div class="grad-item__company">{{ record.company || '未填写' }} · {{ record.position || '' }}</div>
            <div v-if="record.salary" class="grad-item__salary">¥{{ record.salary }}/月</div>
          </div>
          <StatusBadge :label="record.status" :variant="statusVariant(record.status)" />
          <div class="grad-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Suitcase" title="暂无就业记录" description="点击上方按钮新增记录">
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
const filterStatus = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  studentName: '', status: '已签约', company: '', position: '', salary: 0, city: '', signDate: '', notes: ''
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'status', label: '就业状态', type: 'select', options: ['已签约', '待就业', '升学', '创业', '灵活就业', '未就业'] },
  { key: 'company', label: '单位', type: 'input', placeholder: '签约单位' },
  { key: 'position', label: '岗位', type: 'input', placeholder: '岗位名称' },
  { key: 'salary', label: '月薪', type: 'number' },
  { key: 'city', label: '城市', type: 'input', placeholder: '工作城市' },
  { key: 'signDate', label: '签约日期', type: 'date' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const totalCount = computed(() => store.graduate.length)
const signedCount = computed(() => store.graduate.filter(g => g.status === '已签约').length)
const pendingCount = computed(() => store.graduate.filter(g => g.status === '待就业').length)
const employmentRate = computed(() => {
  if (!totalCount.value) return 0
  const employed = store.graduate.filter(g => g.status !== '待就业' && g.status !== '未就业').length
  return Math.round(employed / totalCount.value * 100)
})

const filteredRecords = computed(() => {
  let list = [...store.graduate]
  if (filterStatus.value) list = list.filter(g => g.status === filterStatus.value)
  return list.sort((a, b) => String(a.studentName).localeCompare(String(b.studentName)))
})

function statusVariant(s) {
  if (s === '已签约') return 'success'
  if (s === '升学') return 'info'
  if (s === '创业') return 'warning'
  return 'default'
}

function openAdd() { editingId.value = null; Object.assign(formData, { studentName: '', status: '已签约', company: '', position: '', salary: 0, city: '', signDate: '', notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { studentName: r.studentName, status: r.status, company: r.company, position: r.position, salary: r.salary, city: r.city, signDate: r.signDate, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.graduate.findIndex(g => g.id === editingId.value); if (idx >= 0) Object.assign(store.graduate[idx], data); ElMessage.success('已更新') }
  else { store.graduate.push({ ...data, id: uid('grad'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('graduate')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.graduate.findIndex(g => g.id === r.id); if (idx >= 0) { store.graduate.splice(idx, 1); store.markDirty('graduate'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.graduate-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.grad-stats { display: flex; gap: 24px; margin-bottom: 16px; }
.grad-stat { display: flex; align-items: baseline; gap: 6px; }
.grad-stat__value { font-size: 24px; font-weight: 700; color: var(--text-1); }
.grad-stat__label { font-size: 13px; color: var(--text-3); }
.grad-list { display: flex; flex-direction: column; gap: 8px; }
.grad-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.grad-item:hover { background: var(--card-2, #fafafa); }
.grad-item__info { flex: 1; min-width: 0; }
.grad-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.grad-item__company { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.grad-item__salary { font-size: 12px; color: var(--accent); font-weight: 600; }
.grad-item__actions { display: flex; gap: 4px; }
</style>