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
        <span class="schedule-bar__hint">点击空格子新增、点已有课程的格子编辑；删课程用格子右上角的 ✕</span>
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
                <!-- 删课：悬停这一格才显出来（70 个格子常驻一排 ✕ 太吵）；
                     键盘 Tab 到它时靠 :focus-visible 显形。.stop 是必须的 ——
                     否则会连着触发格子的「编辑」。 -->
                <button
                  type="button"
                  class="lesson__del"
                  :title="`删除「${lesson(day.value, p.value).course}」（${slotLabel(day.value, p.value)}）`"
                  :aria-label="`删除${slotLabel(day.value, p.value)}的课程：${lesson(day.value, p.value).course}`"
                  @click.stop="confirmDeleteLesson(lesson(day.value, p.value))"
                >✕</button>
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
import { DAYS, PERIODS, DAY_OPTIONS, PERIOD_OPTIONS, slotLabel } from '../utils/schedule'
import { useCrud } from '../utils/useCrud'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const selectedClass = ref('')
const selectedStudent = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  className: '', dayOfWeek: 1, period: 1, course: '',
  teacher: '', location: '', weeks: '每周', notes: ''
})

// 星期 / 节次的下拉给的是**中文标签**（周一、第3节 10:00-10:45），值仍是 1~7 / 1~10。
// 原先 options 是 `DAYS.map(d => d.value)` —— 弹窗里只有裸数字，而格子表头
// 明明写着「周一」「第 3 节 10:00-10:45」，同一个值两种叫法（审查 C8）。
// 这张表只在 utils/schedule.js 里有一份，出勤页与档案小课表用的是同一份。
//
// 「所属班级」是批次 3 补上的：以前这一栏**不在表单里**，onSubmit 又硬把
// `className` 写成当前选中的班级，于是"这一节其实是 2 班的课"只能删掉重录，
// 而且录的时候人必须先在页头切到那个班 —— 录错班的高发路径。现在它是表单
// 里的一个必填下拉，录完若落到别的班会在提示里说清落在哪个班。
const lessonFields = [
  { key: 'className', label: '所属班级', type: 'select', options: () => classList.value, required: true, placeholder: '选择班级' },
  { key: 'course', label: '课程名称', type: 'input', placeholder: '如：高等数学', required: true },
  { key: 'teacher', label: '任课教师', type: 'input', placeholder: '如：张老师' },
  { key: 'location', label: '上课地点', type: 'input', placeholder: '如：数学楼A101' },
  { key: 'dayOfWeek', label: '星期', type: 'select', options: DAY_OPTIONS, required: true, placeholder: '选择星期' },
  { key: 'period', label: '节次', type: 'select', options: PERIOD_OPTIONS, required: true, placeholder: '选择节次' },
  { key: 'weeks', label: '周次', type: 'select', options: ['每周', '单周', '双周'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

/**
 * 删除课程。
 *
 * 以前课表**没有**删除入口：录错一格只能改成别的课名，或者去设置里恢复备份。
 * 这一件事由 useCrud 提供 —— B9 之后全应用的删除都长这一个样子：
 * 确认框点名是哪一节、说清"从列表与统计里一起消失"、并告诉用户
 * 误删可以去「操作日志」撤销（日志里留了 undoDelete 快照），成功提示带课程名。
 *
 * 增 / 改仍走本页自己的流程（按格子定位、"同格覆盖"的语义与列表页不同），
 * 所以这里只取 confirmDelete 一个。
 */
const { confirmDelete: confirmDeleteLesson } = useCrud(store, {
  collection: 'timetable',
  idPrefix: 'tt',
  subject: '课程',
  describe: (r) => `${r.course || '课程'}（${slotLabel(r.dayOfWeek, r.period)}）`
})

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
  // 班级以**表单里选的那个**为准（以前硬写成 selectedClass，等于锁死）。
  // 缺省仍回落到页头选中的班，保证"点空格子新增"这条主干道的行为一点没变。
  const target = String(data.className || selectedClass.value || '').trim()
  const payload = { ...data, className: target, dayOfWeek: Number(data.dayOfWeek), period: Number(data.period) }
  // 保存到别的班时说清落在哪 —— 否则录完这一格还是空的，看着像没保存上
  const elsewhere = target && target !== selectedClass.value ? `（已保存到「${target}」的课表）` : ''
  if (editingId.value) {
    const idx = store.timetable.findIndex(t => t.id === editingId.value)
    if (idx >= 0) Object.assign(store.timetable[idx], payload, { updatedAt: new Date().toISOString() })
    ElMessage.success(`课程已更新${elsewhere}`)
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
    ElMessage.success(`课程已添加${elsewhere}`)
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
  position: relative;   /* 删课的 ✕ 贴在格子右上角 */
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
  color: var(--accent-ink);
  background: var(--accent-soft, rgba(107,138,255,0.12));
  border-radius: var(--r-pill, 999px);
  padding: 0 6px;
}

/* 删课按钮：平时透明**且不吃点击**（pointer-events:none）—— 一格本来整块
   都是"点开编辑"，右上角留一个看不见却能点中的按钮，等于给误删挖坑。
   鼠标悬到格子上、或键盘 Tab 到它时（:focus-visible）才显形。 */
.lesson__del {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  line-height: 1;
  border: none;
  border-radius: var(--r-xs, 4px);
  background: transparent;
  color: var(--text-mute);
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-fast), color var(--dur-fast), background var(--dur-fast);
}
.schedule-cell--occupied:hover .lesson__del,
.lesson__del:focus-visible {
  opacity: 1;
  pointer-events: auto;
}
.lesson__del:hover {
  color: var(--danger-ink, #b33431);
  background: rgba(217, 48, 48, .12);
}
</style>
