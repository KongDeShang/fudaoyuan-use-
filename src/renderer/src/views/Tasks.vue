<template>
  <div class="tasks-view">
    <div class="page-header">
      <h2 class="page-title">工作任务</h2>
      <el-tabs v-model="tab" class="page-tabs">
        <el-tab-pane label="日程表" name="schedule" />
        <el-tab-pane label="备忘录" name="memo" />
      </el-tabs>
      <div class="header-actions">
        <template v-if="tab === 'schedule'">
          <el-select v-model="scheduleFilter" placeholder="分类" clearable size="small" style="width: 120px">
            <el-option v-for="c in scheduleCategories" :key="c" :label="c" :value="c" />
          </el-select>
          <el-button type="primary" @click="openScheduleAdd">
            <el-icon><Plus /></el-icon> 新建日程
          </el-button>
        </template>
        <template v-else>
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
            <el-icon><Plus /></el-icon> 新建备忘录
          </el-button>
        </template>
      </div>
    </div>

    <!-- ============ 日程表 ============ -->
    <template v-if="tab === 'schedule'">
      <!-- 月历 -->
      <el-card shadow="hover" class="schedule-calendar-card">
        <div class="calendar-header">
          <div class="calendar-header__nav">
            <el-button link @click="prevMonth"><el-icon><ArrowLeft /></el-icon></el-button>
            <span class="calendar-title">{{ currentYear }}年 {{ currentMonth + 1 }}月</span>
            <el-button link @click="nextMonth"><el-icon><ArrowRight /></el-icon></el-button>
          </div>
          <el-button size="small" @click="goToday">回到今天</el-button>
        </div>
        <div class="calendar-grid">
          <div
            v-for="day in ['一','二','三','四','五','六','日']"
            :key="day"
            class="calendar-day-header"
            :class="{ 'calendar-day-header--weekend': day === '六' || day === '日' }"
          >{{ day }}</div>
          <div
            v-for="cell in calendarCells"
            :key="cell.key"
            class="calendar-cell"
            :class="{
              'calendar-cell--today': cell.isToday,
              'calendar-cell--weekend': cell.isWeekend,
              'calendar-cell--other': !cell.isCurrentMonth,
              'calendar-cell--has-event': cell.events.length
            }"
            @click="cell.isCurrentMonth && openDay(cell.dateStr)"
          >
            <div class="calendar-date-row">
              <div class="calendar-date" :class="{ 'calendar-date--today': cell.isToday }">{{ cell.day }}</div>
              <span v-if="cell.isToday" class="calendar-today-tag">今天</span>
            </div>
            <div
              v-for="evt in cell.events.slice(0, 3)"
              :key="evt.key"
              class="calendar-event"
              :class="evt.kind === 'memo'
                ? ['calendar-event--memo', `calendar-event--memo-${(evt.priority || 'p1').toLowerCase()}`, { 'calendar-event--memo-done': evt.done }]
                : `calendar-event--${eventType(evt)}`"
              :title="evt.kind === 'memo' ? `备忘：${evt.title}（${evt.dueDate} 截止）` : `${evt.title}（${dateRangeLabel(evt)}）`"
            >{{ evt.kind === 'memo' ? `备忘 ${evt.title}` : evt.title }}</div>
            <div v-if="cell.events.length > 3" class="calendar-more">+{{ cell.events.length - 3 }}</div>
          </div>
        </div>
      </el-card>

      <!-- 日程列表 -->
      <el-card shadow="hover">
        <div class="card-title-row">
          <span class="card-title">日程安排</span>
          <span class="card-title__hint">点击日历某天可查看当日安排</span>
        </div>
        <div v-if="filteredSchedule.length" class="schedule-list">
          <div v-for="record in filteredSchedule" :key="record.id" class="schedule-item" :class="`schedule-item--${scheduleState(record)}`">
            <div class="schedule-item__date-badge">
              <div class="schedule-item__day">{{ nodeStart(record).slice(8, 10) || '--' }}</div>
              <div class="schedule-item__month">{{ nodeStart(record).slice(5, 7) || '--' }}月</div>
            </div>
            <div class="schedule-item__info">
              <div class="schedule-item__title">{{ record.title }}</div>
              <div class="schedule-item__meta">
                <StatusBadge :label="record.category" :variant="categoryVariant(record.category)" />
                <span>{{ dateRangeLabel(record) }}</span>
                <span v-if="scheduleState(record) === 'ongoing'" class="schedule-state schedule-state--ongoing">进行中</span>
                <span v-else-if="scheduleState(record) === 'upcoming'" class="schedule-state schedule-state--upcoming">未开始</span>
                <span v-else class="schedule-state schedule-state--done">已结束</span>
              </div>
              <div v-if="record.notes" class="schedule-item__notes">{{ record.notes }}</div>
            </div>
            <div class="schedule-item__actions">
              <el-button link size="small" @click="openScheduleEdit(record)">编辑</el-button>
              <el-button link size="small" type="danger" @click="confirmScheduleDelete(record)">删除</el-button>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="Calendar" title="暂无日程" description="点击上方「新建日程」添加学校活动、节假日等">
          <template #action><el-button type="primary" @click="openScheduleAdd">新建日程</el-button></template>
        </EmptyState>
      </el-card>
    </template>

    <!-- ============ 备忘录 ============ -->
    <template v-else>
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

      <el-card shadow="hover">
        <div v-if="filteredTasks.length" class="task-list">
          <div
            v-for="task in filteredTasks"
            :key="task.id"
            class="task-item"
            :class="{
              'task-item--done': task.status === 'done',
              'task-item--overdue': isTaskOverdue(task)
            }"
          >
            <el-checkbox :model-value="task.status === 'done'" @change="toggleTask(task)" />
            <div class="task-content">
              <div class="task-title">{{ task.title }}</div>
              <div class="task-meta">
                <StatusBadge :label="prioLabel(task.priority)" :variant="prioVariant(task.priority)" />
                <span v-if="task.dueDate" class="task-date" :class="{ 'text-danger': isTaskOverdue(task) }">
                  <el-icon><Clock /></el-icon> {{ task.dueDate }}
                </span>
                <span v-if="task.duty" class="task-duty">{{ task.duty }}</span>
                <span v-if="task.source" class="task-source">{{ task.source }}</span>
              </div>
            </div>
            <div class="task-actions">
              <el-button link size="small" @click="openEdit(task)"><el-icon><Edit /></el-icon></el-button>
              <el-button link size="small" type="danger" @click="confirmDelete(task)"><el-icon><Delete /></el-icon></el-button>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="List" title="暂无备忘录" description="点击上方按钮新建备忘录任务">
          <template #action><el-button type="primary" @click="openAdd">新建备忘录</el-button></template>
        </EmptyState>
      </el-card>

      <div v-if="selectedTasks.length" class="batch-bar">
        <span>已选 {{ selectedTasks.length }} 项</span>
        <el-button size="small" @click="batchComplete">批量完成</el-button>
        <el-button size="small" type="danger" @click="batchDelete">批量删除</el-button>
      </div>
    </template>

    <!-- 日程编辑弹窗 -->
    <EditorModal
      ref="scheduleEditorRef"
      :title="scheduleEditingId ? '编辑日程' : '新建日程'"
      :fields="scheduleFields"
      :model-value="scheduleForm"
      @submit="onScheduleSubmit"
    />
    <!-- 备忘录编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑备忘录' : '新建备忘录'"
      :fields="formFields"
      :model-value="formData"
      @submit="onSubmit"
    />

    <!-- 当日安排 -->
    <el-dialog v-model="dayDialogVisible" :title="dayDialogTitle" width="480px">
      <div v-if="dayEvents.length" class="day-section">
        <div class="day-section__title">当日日程</div>
        <div v-for="evt in dayEvents" :key="evt.id" class="day-item">
          <StatusBadge :label="evt.category" :variant="categoryVariant(evt.category)" />
          <div class="day-item__body">
            <div class="day-item__title">{{ evt.title }}</div>
            <div class="day-item__meta">{{ dateRangeLabel(evt) }}</div>
          </div>
        </div>
      </div>
      <div v-if="dayMemos.length" class="day-section">
        <div class="day-section__title">当天到期备忘录</div>
        <div v-for="m in dayMemos" :key="m.id" class="day-item">
          <StatusBadge :label="prioLabel(m.priority)" :variant="prioVariant(m.priority)" />
          <div class="day-item__body">
            <div class="day-item__title">{{ m.title }}</div>
            <div class="day-item__meta">{{ m.status === 'done' ? '已完成' : (m.status === 'doing' ? '进行中' : '待办') }}</div>
          </div>
        </div>
      </div>
      <EmptyState v-if="!dayEvents.length && !dayMemos.length" icon="Calendar" title="当天暂无安排" description="可在这天新建日程或备忘录" />
      <template #footer>
        <div class="day-dialog-actions">
          <el-button @click="createMemoOnDay">新建备忘录</el-button>
          <el-button type="primary" @click="createOnDay">在这天新建日程</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { today, uid } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { normalizeTask } from '../utils/normalize'
import { PRIO_MAP } from '../utils/constants/status'
import { DUTIES } from '../utils/constants/duties'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const tab = ref('schedule')

// ---------------- 日程表 ----------------
const scheduleCategories = ['学校活动', '节假日', '考试', '放假', '班会', '评优', '缴费', '其他']
const scheduleFilter = ref('')

const now = new Date()
const currentYear = ref(now.getFullYear())
const currentMonth = ref(now.getMonth())

// 旧数据只有 date，新数据用 startDate/endDate，统一兼容
function nodeStart(n) { return n.startDate || n.date || '' }
function nodeEnd(n) { return n.endDate || n.date || '' }
function dateRangeLabel(n) {
  const s = nodeStart(n)
  const e = nodeEnd(n)
  if (!s) return ''
  return s === e ? s : `${s} ~ ${e}`
}
function withinRange(n, dateStr) {
  const s = nodeStart(n)
  const e = nodeEnd(n)
  if (!s) return false
  return s <= dateStr && dateStr <= (e || s)
}

const scheduleEditorRef = ref(null)
const scheduleEditingId = ref('')
const scheduleForm = reactive({ title: '', category: '学校活动', startDate: '', endDate: '', notes: '' })

/**
 * 日程的先后校验必须写成字段规则，不能放在 onScheduleSubmit。
 *
 * EditorModal 的顺序是「validate → emit → 关弹窗」，页面的 onScheduleSubmit
 * 拿到 emit 时弹窗已经关了 —— 以前这段黄条就浮在空荡荡的页面上，
 * 用户填到一半的一屏内容全丢，得重开重填。
 * 挂成字段规则后校验发生在关闭之前，红字直接标在「结束日期」下面。
 */
function scheduleEndAfterStart(value, form) {
  const start = form.startDate
  if (!value || !start) return true
  return String(value) >= String(start) || '结束日期不能早于开始日期'
}

const scheduleFields = [
  { key: 'title', label: '日程名称', type: 'input', placeholder: '如：秋季运动会', required: true },
  { key: 'category', label: '分类', type: 'select', options: scheduleCategories },
  { key: 'startDate', label: '开始日期', type: 'date', required: true },
  { key: 'endDate', label: '结束日期', type: 'date', required: true, validator: scheduleEndAfterStart },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

function openScheduleAdd(prefill = {}) {
  scheduleEditingId.value = ''
  Object.assign(scheduleForm, {
    title: '', category: '学校活动', startDate: today(), endDate: today(), notes: ''
  }, prefill)
  scheduleEditorRef.value?.open()
}
function openScheduleEdit(record) {
  scheduleEditingId.value = record.id
  Object.assign(scheduleForm, {
    title: record.title || '',
    category: record.category || '其他',
    startDate: nodeStart(record),
    endDate: nodeEnd(record),
    notes: record.notes || ''
  })
  scheduleEditorRef.value?.open()
}
function onScheduleSubmit(payload) {
  // 弹窗内修改的数据以 submit payload 为准（EditorModal 内部维护独立表单副本，
  // 不会写回本组件的 scheduleForm）
  //
  // 「名称必填」「结束不能早于开始」两条校验已经移进 scheduleFields，
  // 由 EditorModal 在关闭弹窗前执行；能走到这里就说明都通过了，
  // 不再重复判一遍（重复的守卫会让人以为那里才是真正的关口）。
  const data = payload && payload.title !== undefined ? payload : { ...scheduleForm }
  if (scheduleEditingId.value) {
    const target = store.node.find(n => n.id === scheduleEditingId.value)
    if (target) Object.assign(target, data)
    ElMessage.success('日程已更新')
  } else {
    store.node.push({ id: uid('node'), ...data })
    ElMessage.success('日程已创建')
  }
  store.markDirty('node')
  scheduleEditingId.value = ''
}
async function confirmScheduleDelete(record) {
  try {
    await ElMessageBox.confirm(`确定删除日程「${record.title}」吗？`, '删除日程', { type: 'warning' })
    store.node = store.node.filter(n => n.id !== record.id)
    store.markDirty('node')
    ElMessage.success('日程已删除')
  } catch (_) {}
}

const filteredSchedule = computed(() => {
  let list = [...store.node]
  if (scheduleFilter.value) list = list.filter(n => n.category === scheduleFilter.value)
  return list.sort((a, b) => String(nodeStart(a)).localeCompare(String(nodeStart(b))))
})

function scheduleState(n) {
  const t = today()
  const s = nodeStart(n)
  const e = nodeEnd(n)
  if (!s) return 'done'
  if (e && e < t) return 'done'
  if (s > t) return 'upcoming'
  return 'ongoing'
}

function categoryVariant(c) {
  if (c === '节假日' || c === '放假') return 'danger'
  if (c === '考试') return 'warning'
  if (c === '学校活动' || c === '班会') return 'info'
  if (c === '评优') return 'success'
  return 'default'
}
function eventType(n) {
  const c = n.category || ''
  if (c === '节假日' || c === '放假') return 'holiday'
  if (c === '考试') return 'exam'
  if (c === '学校活动') return 'activity'
  return 'other'
}

// 日历（日程 + 当天到期的备忘录任务共享视图）
const calendarCells = computed(() => {
  const cells = []
  const firstDay = new Date(currentYear.value, currentMonth.value, 1)
  const lastDay = new Date(currentYear.value, currentMonth.value + 1, 0)
  const startWeekday = (firstDay.getDay() + 6) % 7 // 周一=0
  const todayStr = today()

  const prevMonthLast = new Date(currentYear.value, currentMonth.value, 0)
  for (let i = startWeekday - 1; i >= 0; i--) {
    const d = prevMonthLast.getDate() - i
    cells.push({ key: `p${d}`, day: d, isCurrentMonth: false, isToday: false, isWeekend: false, dateStr: '', events: [] })
  }
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const dateStr = `${currentYear.value}-${String(currentMonth.value + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const date = new Date(`${dateStr}T00:00:00`)
    const isWeekend = date.getDay() === 0 || date.getDay() === 6
    const scheduleEvents = store.node.filter(n => withinRange(n, dateStr)).map(n => ({ ...n, kind: 'schedule', key: n.id }))
    const memoEvents = store.tasks
      .filter(t => t.dueDate === dateStr)
      .map(t => ({
        kind: 'memo',
        key: `memo_${t.id}`,
        title: t.title,
        priority: t.priority,
        done: t.status === 'done',
        dueDate: t.dueDate
      }))
    const events = [...scheduleEvents, ...memoEvents]
    cells.push({ key: dateStr, day: d, isCurrentMonth: true, isToday: dateStr === todayStr, isWeekend, dateStr, events })
  }
  const remaining = 42 - cells.length
  for (let d = 1; d <= remaining; d++) {
    cells.push({ key: `n${d}`, day: d, isCurrentMonth: false, isToday: false, isWeekend: false, dateStr: '', events: [] })
  }
  return cells
})

function prevMonth() { if (currentMonth.value === 0) { currentMonth.value = 11; currentYear.value-- } else { currentMonth.value-- } }
function nextMonth() { if (currentMonth.value === 11) { currentMonth.value = 0; currentYear.value++ } else { currentMonth.value++ } }
function goToday() {
  const t = new Date()
  currentYear.value = t.getFullYear()
  currentMonth.value = t.getMonth()
}

// 当日安排
const dayDialogVisible = ref(false)
const dayDialogDate = ref('')
const dayDialogTitle = computed(() => dayDialogDate.value ? `${dayDialogDate.value.slice(5)} 的安排` : '当日安排')
const dayEvents = computed(() => store.node.filter(n => withinRange(n, dayDialogDate.value)))
const dayMemos = computed(() => store.tasks.filter(t => t.dueDate === dayDialogDate.value))

function openDay(dateStr) {
  dayDialogDate.value = dateStr
  dayDialogVisible.value = true
}
function createOnDay() {
  dayDialogVisible.value = false
  openScheduleAdd({ startDate: dayDialogDate.value, endDate: dayDialogDate.value })
}
function createMemoOnDay() {
  dayDialogVisible.value = false
  openAdd()
  formData.dueDate = dayDialogDate.value
}

// ---------------- 备忘录 ----------------
const filterPriority = ref('')
const filterStatus = ref('')
const selectedTasks = ref([])

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'tasks',
  idPrefix: 'task',
  touch: true,
  messages: { added: '备忘录已创建', updated: '备忘录已更新' },
  confirmText: (t) => `确定删除备忘录「${t.title}」吗？`,
  mapCreate: (draft) => normalizeTask(draft),
  defaults: {
    title: '', duty: '', source: '', classScope: '',
    dueDate: '', priority: 'P1', status: 'todo', notes: ''
  }
})

const formFields = [
  { key: 'title', label: '标题', type: 'input', placeholder: '请输入备忘录标题' },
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

/**
 * 备忘录是否逾期（未完成 + 截止日已过）。
 *
 * 注意不要改回 `dates.js` 的 `isOverdue`：那个函数签名是"收一个日期字符串"，
 * 做的是 `new Date(date) < new Date(today())`。本页原来三处都传了整个 task 对象，
 * `new Date({...})` 得到 Invalid Date，比较恒为 false —— 于是列表里逾期行
 * 永远不高亮、日期也不变红，而下面 overdueCount 恰好传的是 t.dueDate 所以计数是对的，
 * 结果就是「顶部写着逾期 11 条，列表里一条都不标」。
 * utils/useDashboard.js 里还有一个同名但收 task 对象的 isOverdue，两个同名反契约，
 * 索性在本页自持一份，语义与首页（useDashboard.isTaskOverdue）保持一致：
 * 用 YYYY-MM-DD 字符串直接比大小，不比 Date，顺带避开 UTC/本地时区的边界问题。
 */
const isTaskOverdue = (t) => t.status !== 'done' && !!t.dueDate && t.dueDate < today()

const todoCount = computed(() => store.tasks.filter(t => t.status === 'todo').length)
const doingCount = computed(() => store.tasks.filter(t => t.status === 'doing').length)
const doneCount = computed(() => store.tasks.filter(t => t.status === 'done').length)
const overdueCount = computed(() => store.tasks.filter(isTaskOverdue).length)

const filteredTasks = computed(() => {
  let list = [...store.tasks]
  if (filterPriority.value) list = list.filter(t => t.priority === filterPriority.value)
  if (filterStatus.value) list = list.filter(t => t.status === filterStatus.value)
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
    await ElMessageBox.confirm(`确定删除选中的 ${selectedTasks.value.length} 个备忘录吗？`, '批量删除', { type: 'warning' })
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

.page-tabs { margin-left: 24px; }
.page-tabs :deep(.el-tabs__header) { margin-bottom: 0; }

/* 日历 */
.schedule-calendar-card { margin-bottom: 16px; }
.calendar-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.calendar-header__nav { display: flex; align-items: center; gap: 4px; }
.calendar-title { font-size: 17px; font-weight: 700; color: var(--text-1); letter-spacing: 0.5px; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; background: transparent; border-radius: 14px; }
.calendar-day-header { padding: 8px 0 4px; text-align: center; font-size: 12px; font-weight: 600; color: var(--text-3); }
.calendar-day-header--weekend { color: var(--danger-ink, #b33431); }
.calendar-cell { background: var(--card, #fff); border: 1px solid var(--line-soft, #f0efec); border-radius: 10px; padding: 6px 8px; min-height: 78px; cursor: pointer; transition: box-shadow var(--dur-fast), transform var(--dur-fast); }
.calendar-cell:hover { box-shadow: 0 2px 8px rgba(0,0,0,.06); transform: translateY(-1px); }
.calendar-cell--weekend { background: var(--card-2, #fafaf8); }
.calendar-cell--today {
  border-color: #6B8AFF;
  background: rgba(107, 138, 255, 0.08);
}
.calendar-cell--other { opacity: 0.35; cursor: default; }
.calendar-cell--other:hover { box-shadow: none; transform: none; }
.calendar-cell--has-event { border-top: 3px solid var(--accent); }
.calendar-date-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.calendar-date { font-size: 13px; color: var(--text-2); width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; border-radius: 50%; }
.calendar-date--today {
  background: linear-gradient(135deg, #6B8AFF, #8EA8FF);
  color: #fff;
  font-weight: 700;
  box-shadow: 0 1px 6px rgba(107, 138, 255, 0.35);
}
.calendar-today-tag {
  font-size: 10px;
  line-height: 1.6;
  color: #fff;
  background: linear-gradient(135deg, #6B8AFF, #8EA8FF);
  border-radius: 4px;
  padding: 1px 6px;
  font-weight: 600;
  box-shadow: 0 1px 4px rgba(107, 138, 255, 0.3);
}
.calendar-event { font-size: 11px; border-radius: 4px; padding: 2px 6px; margin-bottom: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #fff; line-height: 16px; }
.calendar-event:hover { filter: brightness(1.05); }
.calendar-event--holiday { background: #ea6668; }
.calendar-event--exam { background: #e6a23c; }
.calendar-event--activity { background: #409eff; }
.calendar-event--other { background: #8bc8ea; }
/* 备忘录任务（当天到期）以卡片样式共享显示 */
.calendar-event--memo { background: var(--card, #fff); color: var(--text-1); border: 1px solid var(--line); border-left: 3px solid #909399; box-shadow: 0 1px 2px rgba(0,0,0,.04); }
.calendar-event--memo-p0 { border-left-color: #ea6668; }
.calendar-event--memo-p1 { border-left-color: #e6a23c; }
.calendar-event--memo-p2 { border-left-color: #67c23a; }
.calendar-event--memo-done { opacity: 0.5; text-decoration: line-through; }
.calendar-more { font-size: 10px; color: var(--text-mute); }

/* 日程列表 */
.card-title-row { display: flex; align-items: baseline; gap: 12px; margin-bottom: 12px; }
.card-title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.card-title__hint { font-size: 12px; color: var(--text-3); }
.schedule-list { display: flex; flex-direction: column; gap: 10px; }
.schedule-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px 16px; border-radius: 12px; background: var(--card, #fff); border: 1px solid var(--line-soft, #f0efec); border-left: 3px solid var(--accent); transition: box-shadow var(--dur-fast); }
.schedule-item:hover { box-shadow: 0 2px 10px rgba(0,0,0,.05); }
.schedule-item__date-badge { min-width: 48px; text-align: center; background: var(--accent-soft, rgba(107,138,255,0.1)); border-radius: 10px; padding: 8px; }
.schedule-item__day { font-size: 20px; font-weight: 700; color: var(--accent); }
.schedule-item__month { font-size: 11px; color: var(--text-3); }
.schedule-item__info { flex: 1; min-width: 0; }
.schedule-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.schedule-item__meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--text-3); margin-top: 2px; }
.schedule-item__notes { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.schedule-item__actions { display: flex; gap: 4px; flex-shrink: 0; }
.schedule-state { font-size: 11px; padding: 1px 6px; border-radius: 10px; }
.schedule-state--ongoing { color: #409eff; background: rgba(64,158,255,0.1); }
.schedule-state--upcoming { color: #e6a23c; background: rgba(230,162,60,0.1); }
.schedule-state--done { color: var(--text-mute); background: var(--card-2, #fafafa); }

/* 当日安排 */
.day-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
.day-section { margin-bottom: 12px; }
.day-section__title { font-size: 13px; font-weight: 600; color: var(--text-2); margin-bottom: 8px; }
.day-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; background: var(--card-2, #fafafa); margin-bottom: 6px; }
.day-item__body { flex: 1; min-width: 0; }
.day-item__title { font-size: 14px; font-weight: 500; color: var(--text-1); }
.day-item__meta { font-size: 12px; color: var(--text-3); margin-top: 1px; }

/* 备忘录 */
.task-stats { display: flex; gap: 24px; margin-bottom: 16px; }
.task-stat { display: flex; align-items: baseline; gap: 6px; }
.task-stat__value { font-size: 24px; font-weight: 700; color: var(--text-1); }
.task-stat__label { font-size: 13px; color: var(--text-3); }
.task-list { display: flex; flex-direction: column; gap: 6px; }
.task-item { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast); }
.task-item:hover { background: var(--card-2, #fafafa); }
.task-item--done { opacity: 0.6; }
.task-item--done .task-title { text-decoration: line-through; }
.task-item--overdue { background: rgba(248, 113, 113, 0.04); }
.task-content { flex: 1; min-width: 0; }
.task-title { font-size: 14px; font-weight: 500; color: var(--text-1); margin-bottom: 4px; }
.task-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.task-date { display: flex; align-items: center; gap: 4px; font-size: 12px; color: var(--text-3); }
.text-danger { color: var(--danger-ink, #b33431) !important; }
.task-duty, .task-source { font-size: 12px; color: var(--text-mute); }
.task-actions { display: flex; gap: 4px; opacity: 0; transition: opacity var(--dur-fast); }
.task-item:hover .task-actions,
.task-item:focus-within .task-actions { opacity: 1; }
.batch-bar { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); background: var(--card); border: 1px solid var(--line); border-radius: var(--r, 16px); padding: 12px 24px; display: flex; align-items: center; gap: 16px; box-shadow: var(--sh-lg); z-index: 100; }
</style>
