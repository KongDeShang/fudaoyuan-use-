<template>
  <div class="tasks-view">
    <div class="page-header">
      <h2 class="page-title">工作任务</h2>
      <div class="header-actions">
        <el-select v-model="filterPriority" placeholder="优先级" clearable size="small" style="width: 100px">
          <el-option label="紧急" value="P0" />
          <el-option label="常规" value="P1" />
          <el-option label="长期" value="P2" />
        </el-select>
        <el-select v-model="filterStatus" placeholder="状态" clearable size="small" style="width: 100px">
          <el-option label="待办" value="todo" />
          <el-option label="进行中" value="doing" />
          <el-option label="已完成" value="done" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新建任务
        </el-button>
      </div>
    </div>

    <!-- 统计条 -->
    <div class="task-stats">
      <div class="task-stat">
        <span class="task-stat__value">{{ todoCount }}</span>
        <span class="task-stat__label">待办</span>
      </div>
      <div class="task-stat">
        <span class="task-stat__value">{{ doingCount }}</span>
        <span class="task-stat__label">进行中</span>
      </div>
      <div class="task-stat">
        <span class="task-stat__value">{{ doneCount }}</span>
        <span class="task-stat__label">已完成</span>
      </div>
      <div class="task-stat">
        <span class="task-stat__value">{{ overdueCount }}</span>
        <span class="task-stat__label">逾期</span>
      </div>
    </div>

    <!-- 任务列表 -->
    <el-card shadow="hover">
      <div v-if="filteredTasks.length" class="task-list">
        <div
          v-for="task in filteredTasks"
          :key="task.id"
          class="task-item"
          :class="{
            'task-item--done': task.status === 'done',
            'task-item--overdue': isOverdue(task)
          }"
        >
          <el-checkbox
            :model-value="task.status === 'done'"
            @change="toggleTask(task)"
          />
          <div class="task-content">
            <div class="task-title">{{ task.title }}</div>
            <div class="task-meta">
              <StatusBadge
                :label="prioLabel(task.priority)"
                :variant="prioVariant(task.priority)"
              />
              <span v-if="task.dueDate" class="task-date" :class="{ 'text-danger': isOverdue(task) }">
                <el-icon><Clock /></el-icon> {{ task.dueDate }}
              </span>
              <span v-if="task.duty" class="task-duty">{{ task.duty }}</span>
              <span v-if="task.source" class="task-source">{{ task.source }}</span>
            </div>
          </div>
          <div class="task-actions">
            <el-button link size="small" @click="openEdit(task)">
              <el-icon><Edit /></el-icon>
            </el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(task)">
              <el-icon><Delete /></el-icon>
            </el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="List" title="暂无任务" description="点击上方按钮新建任务">
        <template #action>
          <el-button type="primary" @click="openAdd">新建任务</el-button>
        </template>
      </EmptyState>
    </el-card>

    <!-- 批量操作 -->
    <div v-if="selectedTasks.length" class="batch-bar">
      <span>已选 {{ selectedTasks.length }} 项</span>
      <el-button size="small" @click="batchComplete">批量完成</el-button>
      <el-button size="small" type="danger" @click="batchDelete">批量删除</el-button>
    </div>

    <!-- 编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑任务' : '新建任务'"
      :fields="formFields"
      :model-value="formData"
      @submit="onSubmit"
    />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { normalizeTask } from '../utils/normalize'
import { uid, today, isOverdue } from '../utils/dates'
import { PRIO_MAP } from '../utils/constants/status'
import { DUTIES } from '../utils/constants/duties'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterPriority = ref('')
const filterStatus = ref('')
const editorRef = ref(null)
const editingId = ref(null)
const selectedTasks = ref([])

const formData = reactive({
  title: '', duty: '', source: '', classScope: '',
  dueDate: '', priority: 'P1', status: 'todo', notes: ''
})

const formFields = [
  { key: 'title', label: '标题', type: 'input', placeholder: '请输入任务标题' },
  { key: 'duty', label: '职责', type: 'select', options: DUTIES.map(d => ({ label: d.s, value: d.k })) },
  { key: 'source', label: '来源', type: 'select', options: ['学校下发', '学院安排', '自主计划', '学生诉求'] },
  { key: 'classScope', label: '班级', type: 'input', placeholder: '适用班级' },
  { key: 'dueDate', label: '截止日期', type: 'date' },
  { key: 'priority', label: '优先级', type: 'select', options: [
    { label: '紧急 (P0)', value: 'P0' },
    { label: '常规 (P1)', value: 'P1' },
    { label: '长期 (P2)', value: 'P2' }
  ]},
  { key: 'status', label: '状态', type: 'select', options: [
    { label: '待办', value: 'todo' },
    { label: '进行中', value: 'doing' },
    { label: '已完成', value: 'done' }
  ]},
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 统计
const todoCount = computed(() => store.tasks.filter(t => t.status === 'todo').length)
const doingCount = computed(() => store.tasks.filter(t => t.status === 'doing').length)
const doneCount = computed(() => store.tasks.filter(t => t.status === 'done').length)
const overdueCount = computed(() => store.tasks.filter(t => t.status !== 'done' && isOverdue(t.dueDate)).length)

// 筛选
const filteredTasks = computed(() => {
  let list = [...store.tasks]
  if (filterPriority.value) list = list.filter(t => t.priority === filterPriority.value)
  if (filterStatus.value) list = list.filter(t => t.status === filterStatus.value)
  // 排序：P0 > P1 > P2，然后按截止日期
  list.sort((a, b) => {
    const pa = { P0: 0, P1: 1, P2: 2 }[a.priority] ?? 1
    const pb = { P0: 0, P1: 1, P2: 2 }[b.priority] ?? 1
    if (pa !== pb) return pa - pb
    return String(a.dueDate || 'z').localeCompare(String(b.dueDate || 'z'))
  })
  return list
})

function prioLabel(p) { return PRIO_MAP[p]?.n || p }
function prioVariant(p) {
  if (p === 'P0') return 'danger'
  if (p === 'P1') return 'warning'
  return 'default'
}

function toggleTask(task) {
  task.status = task.status === 'done' ? 'todo' : 'done'
  task.completedAt = task.status === 'done' ? new Date().toISOString() : ''
  store.markDirty('tasks')
}

function openAdd() {
  editingId.value = null
  Object.assign(formData, {
    title: '', duty: '', source: '', classScope: '',
    dueDate: '', priority: 'P1', status: 'todo', notes: ''
  })
  editorRef.value?.open()
}

function openEdit(task) {
  editingId.value = task.id
  Object.assign(formData, {
    title: task.title,
    duty: task.duty,
    source: task.source,
    classScope: task.classScope,
    dueDate: task.dueDate,
    priority: task.priority,
    status: task.status,
    notes: task.notes
  })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.tasks.findIndex(t => t.id === editingId.value)
    if (idx >= 0) {
      Object.assign(store.tasks[idx], data, { updatedAt: new Date().toISOString() })
    }
    ElMessage.success('任务已更新')
  } else {
    const task = normalizeTask({ ...data, id: uid('task') })
    store.tasks.push(task)
    ElMessage.success('任务已创建')
  }
  store.markDirty('tasks')
}

async function confirmDelete(task) {
  try {
    await ElMessageBox.confirm(`确定删除任务「${task.title}」吗？`, '确认删除', { type: 'warning' })
    const idx = store.tasks.findIndex(t => t.id === task.id)
    if (idx >= 0) {
      store.tasks.splice(idx, 1)
      store.markDirty('tasks')
      ElMessage.success('已删除')
    }
  } catch (_) {}
}

function batchComplete() {
  for (const task of selectedTasks.value) {
    task.status = 'done'
    task.completedAt = new Date().toISOString()
  }
  store.markDirty('tasks')
  selectedTasks.value = []
  ElMessage.success('已批量完成')
}

async function batchDelete() {
  try {
    await ElMessageBox.confirm(`确定删除选中的 ${selectedTasks.value.length} 个任务吗？`, '批量删除', { type: 'warning' })
    const ids = new Set(selectedTasks.value.map(t => t.id))
    store.tasks = store.tasks.filter(t => !ids.has(t.id))
    store.markDirty('tasks')
    selectedTasks.value = []
    ElMessage.success('已批量删除')
  } catch (_) {}
}
</script>

<style scoped>
.tasks-view {
  max-width: 1200px;
  margin: 0 auto;
}

.task-stats {
  display: flex;
  gap: 24px;
  margin-bottom: 16px;
}

.task-stat {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.task-stat__value {
  font-size: 24px;
  font-weight: 700;
  color: var(--text-1);
}

.task-stat__label {
  font-size: 13px;
  color: var(--text-3);
}

.task-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.task-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: var(--r-sm, 8px);
  transition: background var(--dur-fast);
}

.task-item:hover {
  background: var(--card-2, #fafafa);
}

.task-item--done {
  opacity: 0.6;
}

.task-item--done .task-title {
  text-decoration: line-through;
}

.task-item--overdue {
  background: rgba(248, 113, 113, 0.04);
}

.task-content {
  flex: 1;
  min-width: 0;
}

.task-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
  margin-bottom: 4px;
}

.task-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.task-date {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-3);
}

.text-danger {
  color: var(--danger-ink, #b33431) !important;
}

.task-duty, .task-source {
  font-size: 12px;
  color: var(--text-mute);
}

.task-actions {
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity var(--dur-fast);
}

.task-item:hover .task-actions,
.task-item:focus-within .task-actions {
  opacity: 1;
}

.batch-bar {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r, 16px);
  padding: 12px 24px;
  display: flex;
  align-items: center;
  gap: 16px;
  box-shadow: var(--sh-lg);
  z-index: 100;
}
</style>