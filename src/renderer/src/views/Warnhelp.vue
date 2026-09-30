<template>
  <div class="warnhelp-view">
    <div class="page-header">
      <h2 class="page-title">学业预警</h2>
      <div class="header-actions">
        <el-select v-model="filterStatus" placeholder="状态" clearable size="small" style="width: 120px">
          <el-option label="预警中" value="预警中" />
          <el-option label="已帮扶" value="已帮扶" />
          <el-option label="已解除" value="已解除" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增预警
        </el-button>
      </div>
    </div>

    <!-- 统计 -->
    <div class="warn-stats">
      <div class="warn-stat warn-stat--active">
        <span class="warn-stat__value">{{ activeCount }}</span>
        <span class="warn-stat__label">预警中</span>
      </div>
      <div class="warn-stat warn-stat--helped">
        <span class="warn-stat__value">{{ helpedCount }}</span>
        <span class="warn-stat__label">已帮扶</span>
      </div>
      <div class="warn-stat warn-stat--resolved">
        <span class="warn-stat__value">{{ resolvedCount }}</span>
        <span class="warn-stat__label">已解除</span>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="warn-list">
        <div v-for="record in filteredRecords" :key="record.id" class="warn-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="warn-item__info">
            <div class="warn-item__name">{{ record.studentName }}</div>
            <div class="warn-item__type">{{ record.warnType }} · {{ record.course || '未指定课程' }}</div>
            <div v-if="record.measures" class="warn-item__measures">帮扶措施：{{ record.measures }}</div>
          </div>
          <StatusBadge :label="record.status" :variant="record.status === '预警中' ? 'danger' : record.status === '已帮扶' ? 'warning' : 'success'" />
          <div class="warn-item__date">{{ record.date }}</div>
          <div class="warn-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Warning" title="暂无学业预警" description="点击上方按钮新增预警记录">
        <template #action><el-button type="primary" @click="openAdd">新增预警</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑预警' : '新增预警'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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
  studentName: '', warnType: '成绩预警', course: '', level: '黄色', date: today(), reason: '', measures: '', status: '预警中', notes: ''
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'warnType', label: '预警类型', type: 'select', options: ['成绩预警', '学分预警', '出勤预警', '毕业预警'] },
  { key: 'course', label: '关联课程', type: 'input', placeholder: '课程名称' },
  { key: 'level', label: '预警等级', type: 'select', options: ['黄色', '橙色', '红色'] },
  { key: 'date', label: '预警日期', type: 'date' },
  { key: 'reason', label: '预警原因', type: 'textarea', rows: 2 },
  { key: 'measures', label: '帮扶措施', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: ['预警中', '已帮扶', '已解除'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const activeCount = computed(() => store.warnhelp.filter(w => w.status === '预警中').length)
const helpedCount = computed(() => store.warnhelp.filter(w => w.status === '已帮扶').length)
const resolvedCount = computed(() => store.warnhelp.filter(w => w.status === '已解除').length)

const filteredRecords = computed(() => {
  let list = [...store.warnhelp]
  if (filterStatus.value) list = list.filter(w => w.status === filterStatus.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function openAdd() {
  editingId.value = null
  Object.assign(formData, { studentName: '', warnType: '成绩预警', course: '', level: '黄色', date: today(), reason: '', measures: '', status: '预警中', notes: '' })
  editorRef.value?.open()
}

function openEdit(record) {
  editingId.value = record.id
  Object.assign(formData, { studentName: record.studentName, warnType: record.warnType, course: record.course, level: record.level, date: record.date, reason: record.reason, measures: record.measures, status: record.status, notes: record.notes })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.warnhelp.findIndex(w => w.id === editingId.value)
    if (idx >= 0) Object.assign(store.warnhelp[idx], data, { updatedAt: new Date().toISOString() })
    ElMessage.success('预警已更新')
  } else {
    store.warnhelp.push({ ...data, id: uid('warn'), createdAt: today() })
    ElMessage.success('预警已添加')
  }
  store.markDirty('warnhelp')
}

async function confirmDelete(record) {
  try {
    await ElMessageBox.confirm('确定删除此预警记录吗？', '确认删除', { type: 'warning' })
    const idx = store.warnhelp.findIndex(w => w.id === record.id)
    if (idx >= 0) { store.warnhelp.splice(idx, 1); store.markDirty('warnhelp'); ElMessage.success('已删除') }
  } catch (_) {}
}
</script>

<style scoped>
.warnhelp-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.warn-stats { display: flex; gap: 24px; margin-bottom: 16px; }
.warn-stat { display: flex; align-items: baseline; gap: 6px; }
.warn-stat__value { font-size: 24px; font-weight: 700; }
.warn-stat__label { font-size: 13px; color: var(--text-3); }
.warn-stat--active .warn-stat__value { color: var(--danger-ink, #b33431); }
.warn-stat--helped .warn-stat__value { color: var(--warn-ink, #8a5d0a); }
.warn-stat--resolved .warn-stat__value { color: var(--success-ink, #0b7a51); }
.warn-list { display: flex; flex-direction: column; gap: 8px; }
.warn-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.warn-item:hover { background: var(--card-2, #fafafa); }
.warn-item__info { flex: 1; min-width: 0; }
.warn-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.warn-item__type { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.warn-item__measures { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.warn-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.warn-item__actions { display: flex; gap: 4px; }
</style>