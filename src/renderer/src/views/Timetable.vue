<template>
  <div class="timetable-view">
    <div class="page-header">
      <h2 class="page-title">课表管理</h2>
      <div class="header-actions">
        <el-select v-model="selectedClass" placeholder="选择班级" aria-label="选择班级" size="small" style="width: 220px">
          <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-select v-model="selectedStudent" placeholder="选择学生" aria-label="选择学生" size="small" style="width: 180px" clearable>
          <el-option v-for="n in studentOptions" :key="n" :label="n" :value="n" />
        </el-select>
      </div>
    </div>

    <div v-if="selectedClass" class="schedule-wrap">
      <div class="schedule-bar">
        <span class="schedule-bar__class">{{ selectedStudent ? `${selectedStudent} · ` : '' }}{{ selectedClass }} · {{ semesterLabel }} · {{ currentWeekLabel }}</span>
        <span class="schedule-bar__count">共 {{ classSchedule.length }} 节课</span>
        <span class="schedule-bar__hint">点击任意格子新增 / 编辑课程</span>
      </div>

      <el-card shadow="hover" class="schedule-card">
        <div class="schedule-grid">
          <!-- 表头：星期 -->
          <div class="schedule-cell schedule-cell--corner">节次 \ 星期</div>
          <div v-for="day in DAYS" :key="day.value" class="schedule-cell schedule-cell--head">
            {{ day.label }}
          </div>

          <!-- 每节次一行 -->
          <template v-for="p in PERIODS" :key="p.value">
            <div class="schedule-cell schedule-cell--period">
              <span class="schedule-cell__period-no">第 {{ p.value }} 节</span>
              <span class="schedule-cell__period-time">{{ p.time }}</span>
            </div>
            <div
              v-for="day in DAYS"
              :key="`${p.value}-${day.value}`"
              class="schedule-cell schedule-cell--slot"
              :class="{ 'schedule-cell--occupied': hasLesson(day.value, p.value) }"
              v-activate @click="openCell(day.value, p.value)"
            >
              <template v-if="hasLesson(day.value, p.value)">
                <div class="lesson">
                  <span class="lesson__name">{{ lesson(day.value, p.value).course }}</span>
                  <span class="lesson__meta">{{ lesson(day.value, p.value).teacher }} · {{ lesson(day.value, p.value).location }}</span>
                  <span v-if="lesson(day.value, p.value).weeks && lesson(day.value, p.value).weeks !== '每周'" class="lesson__weeks">
                    {{ lesson(day.value, p.value).weeks }}
                  </span>
                </div>
              </template>
              <span v-else class="schedule-cell__empty">+</span>
            </div>
          </template>
        </div>
      </el-card>
    </div>

    <EmptyState v-else icon="Calendar" title="选择班级查看课表" description="课表按班级维护，学生的全息档案会同步展示本班课表" />

    <!-- 课程编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑课程' : '新增课程'"
      :fields="lessonFields"
      :model-value="formData"
      width="520px"
      @submit="onSubmit"
    />
  </div>
</template>

<script setup>
import { ref, computed, reactive, watch } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage } from 'element-plus'
import { uid, today, weekOfDate, termOfDate } from '../utils/dates'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const DAYS = [
  { label: '周一', value: 1 }, { label: '周二', value: 2 }, { label: '周三', value: 3 },
  { label: '周四', value: 4 }, { label: '周五', value: 5 }, { label: '周六', value: 6 },
  { label: '周日', value: 7 }
]

const PERIODS = [
  { value: 1, time: '08:00-08:45' }, { value: 2, time: '08:55-09:40' },
  { value: 3, time: '10:00-10:45' }, { value: 4, time: '10:55-11:40' },
  { value: 5, time: '14:00-14:45' }, { value: 6, time: '14:55-15:40' },
  { value: 7, time: '16:00-16:45' }, { value: 8, time: '16:55-17:40' },
  { value: 9, time: '19:00-19:45' }, { value: 10, time: '19:55-20:40' }
]

const store = useAppStore()
const selectedClass = ref('')
const selectedStudent = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  className: '', dayOfWeek: 1, period: 1, course: '',
  teacher: '', location: '', weeks: '每周', notes: ''
})

const lessonFields = [
  { key: 'course', label: '课程名称', type: 'input', placeholder: '如：高等数学', required: true },
  { key: 'teacher', label: '任课教师', type: 'input', placeholder: '如：张老师' },
  { key: 'location', label: '上课地点', type: 'input', placeholder: '如：数学楼A101' },
  {
    key: 'dayOfWeek', label: '星期', type: 'select', options: DAYS.map(d => d.value), required: true,
    placeholder: '选择星期'
  },
  { key: 'period', label: '节次', type: 'select', options: PERIODS.map(p => p.value), required: true },
  { key: 'weeks', label: '周次', type: 'select', options: ['每周', '单周', '双周'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const classList = computed(() => {
  const classes = new Set(store.students.map(s => s.class).filter(Boolean))
  return [...classes].sort()
})

// 学生筛选：选项跟随当前班级；选学生自动联动班级
const studentOptions = computed(() => {
  const names = store.students
    .filter(s => !selectedClass.value || s.class === selectedClass.value)
    .map(s => s.name)
  return [...new Set(names)].sort()
})
watch(selectedClass, () => {
  if (selectedStudent.value) {
    const s = store.studentByName(selectedStudent.value)
    if (!s || s.class !== selectedClass.value) selectedStudent.value = ''
  }
})
watch(selectedStudent, name => {
  if (!name) return
  const s = store.studentByName(name)
  if (s && s.class && s.class !== selectedClass.value) selectedClass.value = s.class
})

const classSchedule = computed(() =>
  (store.timetable || []).filter(t => t.className === selectedClass.value)
)

// 当前学期与周次（依据设置）
//
// 兜底以前写死 `'2025-2026学年'` —— 第三套学期命名（既不是 dates.js 的
// `第一/第二学期`，也不是旧的 `秋季/春季学期`）。改成按日期推断当前学期，
// 与设置页、成绩、预警、周次用的是同一套。
const semesterLabel = computed(
  () => store.settings?.semesterLabel || termOfDate(today()) || '本学期'
)
const currentWeekLabel = computed(() => {
  const wk = weekOfDate(today(), store.settings?.semesterStart)
  return wk ? `第 ${wk} 周` : '周次未设置'
})

function lesson(day, period) {
  return classSchedule.value.find(t => t.dayOfWeek === day && t.period === period)
}

function hasLesson(day, period) {
  return !!lesson(day, period)
}

function openCell(day, period) {
  const existing = lesson(day, period)
  if (existing) {
    openEdit(existing)
  } else {
    openAdd(day, period)
  }
}

function openAdd(day, period) {
  editingId.value = null
  Object.assign(formData, {
    className: selectedClass.value, dayOfWeek: day, period,
    course: '', teacher: '', location: '', weeks: '每周', notes: ''
  })
  editorRef.value?.open()
}

function openEdit(lesson) {
  editingId.value = lesson.id
  Object.assign(formData, {
    className: lesson.className, dayOfWeek: lesson.dayOfWeek, period: lesson.period,
    course: lesson.course, teacher: lesson.teacher, location: lesson.location,
    weeks: lesson.weeks || '每周', notes: lesson.notes || ''
  })
  editorRef.value?.open()
}

async function onSubmit(data) {
  const payload = { ...data, className: selectedClass.value, dayOfWeek: Number(data.dayOfWeek), period: Number(data.period) }
  if (editingId.value) {
    const idx = store.timetable.findIndex(t => t.id === editingId.value)
    if (idx >= 0) Object.assign(store.timetable[idx], payload, { updatedAt: new Date().toISOString() })
    ElMessage.success('课程已更新')
  } else {
    // 同一班级同一格已有课程时，覆盖而非重复插入
    const dup = store.timetable.find(t =>
      t.className === payload.className && t.dayOfWeek === payload.dayOfWeek && t.period === payload.period
    )
    if (dup) {
      Object.assign(dup, payload)
    } else {
      store.timetable.push({ ...payload, id: uid('tt') })
    }
    ElMessage.success('课程已添加')
  }
  store.markDirty('timetable')
}
</script>

<style scoped>
.timetable-view { max-width: 1200px; margin: 0 auto; }

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */

.schedule-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
  flex-wrap: wrap;
  font-size: 13px;
}
.schedule-bar__class { font-weight: 600; color: var(--text-1); }
.schedule-bar__count { color: var(--text-3); }
.schedule-bar__hint { margin-left: auto; color: var(--text-mute); font-size: 12px; }

.schedule-card { overflow-x: auto; }

.schedule-grid {
  display: grid;
  grid-template-columns: 92px repeat(7, minmax(96px, 1fr));
  gap: 4px;
  min-width: 800px;
}

.schedule-cell {
  border: 1px solid var(--line);
  border-radius: var(--r-xs, 6px);
  min-height: 52px;
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.schedule-cell--corner,
.schedule-cell--head {
  background: var(--card-2, #f7f7f7);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
  min-height: 34px;
  justify-content: center;
}

.schedule-cell--period {
  flex-direction: column;
  gap: 2px;
  background: var(--card-2, #f7f7f7);
  font-size: 12px;
  min-height: 52px;
}
.schedule-cell__period-no { font-weight: 600; color: var(--text-2); }
.schedule-cell__period-time { font-size: 11px; color: var(--text-mute); }

.schedule-cell--slot {
  cursor: pointer;
  background: var(--card, #fff);
  transition: border-color var(--dur-fast), box-shadow var(--dur-fast);
}
.schedule-cell--slot:hover {
  border-color: var(--accent);
  box-shadow: var(--sh);
}

.schedule-cell--occupied {
  background: var(--accent-soft, rgba(107,138,255,0.08));
  border-color: var(--accent-line, rgba(107,138,255,0.25));
}

.schedule-cell__empty {
  color: var(--text-mute);
  font-size: 16px;
  line-height: 1;
}

.lesson { display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; }
.lesson__name { font-size: 13px; font-weight: 600; color: var(--text-1); }
.lesson__meta { font-size: 11px; color: var(--text-3); }
.lesson__weeks {
  font-size: 10px;
  color: var(--accent-ink, #3d5f9c);
  background: var(--accent-soft, rgba(107,138,255,0.12));
  border-radius: var(--r-pill, 999px);
  padding: 0 6px;
}
</style>
