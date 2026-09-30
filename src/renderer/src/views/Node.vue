<template>
  <div class="node-view">
    <div class="page-header">
      <h2 class="page-title">工作节点</h2>
      <div class="header-actions">
        <el-select v-model="filterCategory" placeholder="分类" clearable size="small" style="width: 120px">
          <el-option v-for="c in categories" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增节点
        </el-button>
      </div>
    </div>

    <!-- 日历视图 -->
    <el-card shadow="hover" class="node-calendar-card">
      <div class="node-calendar">
        <div class="calendar-header">
          <el-button link @click="prevMonth"><el-icon><ArrowLeft /></el-icon></el-button>
          <span class="calendar-title">{{ currentYear }}年 {{ currentMonth + 1 }}月</span>
          <el-button link @click="nextMonth"><el-icon><ArrowRight /></el-icon></el-button>
        </div>
        <div class="calendar-grid">
          <div v-for="day in ['一','二','三','四','五','六','日']" :key="day" class="calendar-day-header">{{ day }}</div>
          <div
            v-for="cell in calendarCells"
            :key="cell.key"
            class="calendar-cell"
            :class="{ 'calendar-cell--today': cell.isToday, 'calendar-cell--other': !cell.isCurrentMonth, 'calendar-cell--has-event': cell.events.length }"
          >
            <div class="calendar-date">{{ cell.day }}</div>
            <div v-for="evt in cell.events.slice(0, 2)" :key="evt.id" class="calendar-event">{{ evt.title }}</div>
            <div v-if="cell.events.length > 2" class="calendar-more">+{{ cell.events.length - 2 }}</div>
          </div>
        </div>
      </div>
    </el-card>

    <!-- 节点列表 -->
    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="node-list">
        <div v-for="record in filteredRecords" :key="record.id" class="node-item">
          <div class="node-item__date-badge" :class="{ 'node-item__date-badge--urgent': isUrgent(record) }">
            <div class="node-item__day">{{ record.date?.slice(8, 10) || '--' }}</div>
            <div class="node-item__month">{{ record.date?.slice(5, 7) || '--' }}月</div>
          </div>
          <div class="node-item__info">
            <div class="node-item__title">{{ record.title }}</div>
            <div class="node-item__meta">{{ record.category }} · {{ record.repeat || '不重复' }}</div>
            <div v-if="record.notes" class="node-item__notes">{{ record.notes }}</div>
          </div>
          <StatusBadge :label="record.category" variant="info" />
          <div class="node-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Calendar" title="暂无工作节点" description="点击上方按钮新增节点">
        <template #action><el-button type="primary" @click="openAdd">新增节点</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑节点' : '新增节点'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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
const filterCategory = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const categories = ['开学', '考试', '放假', '评优', '缴费', '班会', '活动', '其他']

const now = new Date()
const currentYear = ref(now.getFullYear())
const currentMonth = ref(now.getMonth())

const formData = reactive({ title: '', category: '其他', date: today(), repeat: '不重复', remind: true, notes: '' })
const formFields = [
  { key: 'title', label: '节点名称', type: 'input', placeholder: '如：期中考试' },
  { key: 'category', label: '分类', type: 'select', options: categories },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'repeat', label: '重复', type: 'select', options: ['不重复', '每年', '每学期', '每月', '每周'] },
  { key: 'remind', label: '提醒', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.node]
  if (filterCategory.value) list = list.filter(n => n.category === filterCategory.value)
  return list.sort((a, b) => String(a.date).localeCompare(String(b.date)))
})

function isUrgent(record) {
  if (!record.date) return false
  const diff = (new Date(record.date).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  return diff >= 0 && diff <= 7
}

// 日历逻辑
const calendarCells = computed(() => {
  const cells = []
  const firstDay = new Date(currentYear.value, currentMonth.value, 1)
  const lastDay = new Date(currentYear.value, currentMonth.value + 1, 0)
  const startWeekday = (firstDay.getDay() + 6) % 7 // 周一=0
  const todayStr = today()

  // 上月补齐
  const prevMonthLast = new Date(currentYear.value, currentMonth.value, 0)
  for (let i = startWeekday - 1; i >= 0; i--) {
    const d = prevMonthLast.getDate() - i
    cells.push({ key: `p${d}`, day: d, isCurrentMonth: false, isToday: false, events: [] })
  }

  // 本月
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const dateStr = `${currentYear.value}-${String(currentMonth.value + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const events = store.node.filter(n => n.date === dateStr)
    cells.push({ key: dateStr, day: d, isCurrentMonth: true, isToday: dateStr === todayStr, events })
  }

  // 下月补齐
  const remaining = 42 - cells.length
  for (let d = 1; d <= remaining; d++) {
    cells.push({ key: `n${d}`, day: d, isCurrentMonth: false, isToday: false, events: [] })
  }

  return cells
})

function prevMonth() { if (currentMonth.value === 0) { currentMonth.value = 11; currentYear.value-- } else { currentMonth.value-- } }
function nextMonth() { if (currentMonth.value === 11) { currentMonth.value = 0; currentYear.value++ } else { currentMonth.value++ } }

function openAdd() { editingId.value = null; Object.assign(formData, { title: '', category: '其他', date: today(), repeat: '不重复', remind: true, notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { title: r.title, category: r.category, date: r.date, repeat: r.repeat, remind: r.remind, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.node.findIndex(n => n.id === editingId.value); if (idx >= 0) Object.assign(store.node[idx], data); ElMessage.success('已更新') }
  else { store.node.push({ ...data, id: uid('node'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('node')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.node.findIndex(n => n.id === r.id); if (idx >= 0) { store.node.splice(idx, 1); store.markDirty('node'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.node-view { max-width: 1200px; margin: 0 auto; }

.node-calendar-card { margin-bottom: 16px; }
.calendar-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.calendar-title { font-size: 16px; font-weight: 600; color: var(--text-1); }
.calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 1px; background: var(--line, #eee); border-radius: var(--r-sm, 8px); overflow: hidden; }
.calendar-day-header { background: var(--card-2, #fafafa); padding: 8px; text-align: center; font-size: 12px; font-weight: 600; color: var(--text-3); }
.calendar-cell { background: var(--card, #fff); padding: 6px; min-height: 60px; }
.calendar-cell--today { background: var(--accent-soft, rgba(107,138,255,0.05)); }
.calendar-cell--other { opacity: 0.3; }
.calendar-cell--has-event { border-top: 2px solid var(--accent); }
.calendar-date { font-size: 12px; color: var(--text-2); margin-bottom: 2px; }
.calendar-event { font-size: 10px; color: var(--accent); background: var(--accent-soft, rgba(107,138,255,0.1)); border-radius: 2px; padding: 1px 4px; margin-bottom: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.calendar-more { font-size: 10px; color: var(--text-mute); }

.node-list { display: flex; flex-direction: column; gap: 12px; }
.node-item { display: flex; align-items: flex-start; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.node-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.node-item__date-badge { min-width: 48px; text-align: center; background: var(--accent-soft, rgba(107,138,255,0.1)); border-radius: var(--r-sm, 8px); padding: 8px; }
.node-item__date-badge--urgent { background: rgba(248,113,113,0.1); }
.node-item__date-badge--urgent .node-item__day { color: var(--danger-ink, #b33431); }
.node-item__day { font-size: 20px; font-weight: 700; color: var(--accent); }
.node-item__month { font-size: 11px; color: var(--text-3); }
.node-item__info { flex: 1; min-width: 0; }
.node-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.node-item__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.node-item__notes { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.node-item__actions { display: flex; gap: 4px; flex-shrink: 0; }
</style>