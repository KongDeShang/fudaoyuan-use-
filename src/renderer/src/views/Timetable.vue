/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="timetable-view">
    <PageHeader title="课表管理" />
    <ListToolbar>
      <template #filters>
        <el-select v-model="selectedTerm" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 200px">
          <el-option v-for="t in termChoices" :key="t" :label="t" :value="t" />
        </el-select>
        <el-select v-if="canPickClass" v-model="selectedClass" placeholder="选择班级" aria-label="选择班级" size="small" style="width: 220px">
          <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-select v-model="selectedStudent" placeholder="选择学生" aria-label="选择学生" size="small" style="width: 180px" clearable>
          <el-option v-for="n in studentOptions" :key="n" :label="n" :value="n" />
        </el-select>
      </template>
      <template #actions>
        <el-button v-if="canEdit" size="small" @click="openImport">
          <el-icon><Upload /></el-icon> 导入课表
        </el-button>
        <el-button v-if="canEdit" size="small" link type="primary" @click="downloadTemplate">下载模板</el-button>
      </template>
    </ListToolbar>

    <div v-if="selectedClass" class="schedule-wrap">
      <div class="schedule-bar">
        <span class="schedule-bar__class">{{ selectedStudent ? `${selectedStudent} · ` : '' }}{{ selectedClass }} · {{ semesterLabel }} · {{ currentWeekLabel }}</span>
        <span class="schedule-bar__count">共 {{ classSchedule.length }} 节课</span>
        <span class="schedule-bar__hint">{{ canEdit ? '点击空格子新增、点已有课程的格子编辑；删课程用格子右上角的 ✕' : '当前为浏览模式，仅可查看课表' }}</span>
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
              :title="lessonTitle(day.value, p.value)"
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
                  v-if="canEdit"
                  type="button"
                  class="lesson__del"
                  :title="`删除「${lesson(day.value, p.value).course}」（${slotLabel(day.value, p.value)}）`"
                  :aria-label="`删除${slotLabel(day.value, p.value)}的课程：${lesson(day.value, p.value).course}`"
                  @click.stop="confirmDeleteLesson(lesson(day.value, p.value))"
                >✕</button>
              </template>
              <span v-else-if="canEdit" class="schedule-cell__empty">+</span>
            </div>
          </template>
        </div>
      </el-card>
    </div>

    <EmptyState
      v-else
      icon="Calendar"
      :title="canPickClass ? '选择班级查看课表' : '本班还没有课表'"
      :description="canPickClass ? '课表按班级维护，学生的全息档案会同步展示本班课表' : (canEdit ? '点右上角新增，给本班维护一份课表' : '当前为浏览模式，本班还没有课表')"
    />

    <!-- 课程编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑课程' : '新增课程'"
      :fields="lessonFields"
      :model-value="formData"
      width="520px"
      @submit="onSubmit"
    />

    <!-- 批量导入课表：与成绩/学生名单同一个对话框，只是换了一份声明。
         课表的文件里没有班级与学期（网格里只有星期与节次），所以这个对话框
         会**先让你选班级和学期**，再明说这次要替换掉该学期已有的多少条。 -->
    <ImportDialog v-model="importOpen" collection="timetable" @done="onImported" />
  </div>
</template>

<script setup>
import { ref, computed, reactive, watch } from 'vue'
import { useAppStore } from '../stores/appStore'
import { getMutationService } from '../stores/mutation'
import { ElMessage } from 'element-plus'
import { uid, today, weekOfDate } from '../utils/dates'
import { DAYS, PERIODS, DAY_OPTIONS, PERIOD_OPTIONS, slotLabel } from '../utils/schedule'
import { termOf, termForDate, termOptions as termOptionList, termsInUse, currentTermOf } from '../utils/term'
import { useWorkspaceContext, useWorkspaceClassSync } from '../utils/workspaceContext'
import { useCrud } from '../utils/useCrud'
import { sortStudentNamesByNo } from '../utils/studentSort'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import { buildCourseIndex, findCourseForScore } from '../utils/courseModel'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import ImportDialog from '../components/import/ImportDialog.vue'
import { canWriteRecords } from '../features/accessControl'

const store = useAppStore()
// 普通学生浏览身份只读：课表格子只读，不显示新增/导入/删除入口
const canEdit = computed(() => canWriteRecords({ collection: 'timetable' }))
const mutation = getMutationService(store)
const selectedClass = ref('')
const { canPickClass } = useWorkspaceClassSync(selectedClass)
const { semesterLabel: workspaceSemester } = useWorkspaceContext()
const selectedStudent = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  className: '', term: '', dayOfWeek: 1, period: 1, course: '',
  teacher: '', location: '', weeks: '每周', credit: '', notes: ''
})

/**
 * 学期（批次 4b）。
 *
 * 课表按学期分开存之后，这一页的**每一处**都要落在某一学期里：下拉、格子、
 * 新增/编辑、同格覆盖。所以学期是这个页面的第一层范围，放在班级左边。
 *
 * 缺省值有三层回落：设置里填的当前学期 → 数据里最新的那个学期 → 按今天现算
 * （`termForDate`，任何年份都给得出来）。最后那层是给"新装的机器、还没填设置、
 * 也还没有任何课"用的：让新增的第一节课就落在本学期里，而不是永远没有学期。
 *
 * 老课表没有 `term` 字段，它们算哪一学期由 `legacyTerm` 决定 ——
 * **和页面上算的一样**（见 utils/term.js 的「读时回落」）。
 */
function defaultTerm () {
  return currentTermOf('timetable', store.timetable, store.settings?.semesterLabel) || termForDate(today())
}
const selectedTerm = ref(defaultTerm())
watch(workspaceSemester, (value) => {
  if (value && value !== selectedTerm.value) selectedTerm.value = value
}, { immediate: true })

// 选项 = 按今天现算的几个学期 ∪ 数据里已经出现过的学期。
// 不照抄写死的 TERM_OPTIONS：那张表用完就没了，过期之后用户选不到本学期。
const termChoices = computed(() => termOptionList({
  extra: [...termsInUse('timetable', store.timetable), store.settings?.semesterLabel]
}))

// 老课表（没有 term 字段的）算在哪个学期：设置里填的那个；设置没填就跟着
// 页面上选的那个走。`termOf` 与这里用同一个回落，格子与统计才对得上。
const legacyTerm = computed(() => store.settings?.semesterLabel || selectedTerm.value)

// 选着的那个学期从选项里消失时（数据被清空/换库）回到缺省，避免下拉里
// 显示一个列表中没有的值 —— 那会让表格空着而没人知道为什么。
watch(termChoices, (list) => {
  if (list.length && !list.includes(selectedTerm.value)) selectedTerm.value = defaultTerm()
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
  // 学期与班级是一对：同一格在不同学期是两节课。选填 —— 留空就跟着页头选的学期，
  // 于是主干道（点空格子新增）仍然是"填空当"。
  { key: 'term', label: '学期', type: 'select', options: () => termOptionList(), placeholder: '留空按页头选中的学期' },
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

// 班级清单：改从 store 取（批次 1 起「哪些班算我的班」只有一个来源，且是自然序）。
// 原先这里自己 `Set + sort()` —— 字符串排序会把「计算机10班」排到「计算机2班」前面，
// 而且这份清单与导入对话框里那个「班级」下拉必须是同一批值，否则会出现
// "页面上有的班，导入时选不到"。
const classList = computed(() => store.classList || [])

// 学生筛选：选项跟随当前班级；选学生自动联动班级
const studentOptions = computed(() => {
  const students = store.students.filter(s => !selectedClass.value || s.class === selectedClass.value)
  return sortStudentNamesByNo(students, students.map(s => s.name))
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

// 这个班的这张表 = 本班 + **本学期的**课。
// 学期这一维必须走 `termOf`（读时回落）：老课表没有 term 字段，直接读
// `t.term === selectedTerm` 会让升级上来的用户整页课表都不见了。
const classSchedule = computed(() =>
  (store.timetable || [])
    .filter(t => t.className === selectedClass.value)
    .filter(t => termOf('timetable', t, legacyTerm.value) === selectedTerm.value)
)

const courseIndex = computed(() => buildCourseIndex(store.courses || []))
function courseOfLesson(row) {
  if (!row) return null
  return findCourseForScore(courseIndex.value, {
    courseId: row.courseId,
    subject: row.course,
    term: termOf('timetable', row, legacyTerm.value)
  })
}
function lessonCredit(row) {
  const course = courseOfLesson(row)
  const credit = Number(course?.credit ?? row?.credit)
  return Number.isFinite(credit) && credit > 0 ? credit : ''
}

// 页头那句话里的学期：就是页面上选的那个（周次仍依据设置）。
//
// 兜底以前写死 `'2025-2026学年'` —— 第三套学期命名（既不是 dates.js 的
// `第一/第二学期`，也不是旧的 `秋季/春季学期`）。后来改成按日期推断，
// 现在直接读页面选的学期 —— 否则会出现"表格是 A 学期的课、标题写着 B 学期"。
const semesterLabel = computed(() => selectedTerm.value || '本学期')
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
  if (!canEdit.value) return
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
    term: selectedTerm.value,
    course: '', teacher: '', location: '', weeks: '每周', credit: '', notes: ''
  })
  editorRef.value?.open()
}

function openEdit(lesson) {
  editingId.value = lesson.id
  Object.assign(formData, {
    className: lesson.className, dayOfWeek: lesson.dayOfWeek, period: lesson.period,
    // 老课表没有 term：显示它**现在算**的那一学期（与格子里看到的一致）。
    // 保存时这个值会被固化下来 —— 这正是 D2「只有编辑或导入才把值写死」。
    term: termOf('timetable', lesson, legacyTerm.value),
    course: lesson.course, teacher: lesson.teacher, location: lesson.location,
    weeks: lesson.weeks || '每周', credit: lesson.credit ?? '', notes: lesson.notes || ''
  })
  editorRef.value?.open()
}

function lessonTitle(day, period) {
  const l = lesson(day, period)
  if (!l) return ''
  const bits = [
    l.course,
    l.teacher,
    l.location,
    lessonCredit(l) ? `${lessonCredit(l)} 学分` : '',
    l.weeks && l.weeks !== '每周' ? l.weeks : ''
  ].filter(Boolean)
  return bits.join(' · ')
}

async function onSubmit(data) {
  // 班级以**表单里选的那个**为准（以前硬写成 selectedClass，等于锁死）。
  // 缺省仍回落到页头选中的班，保证"点空格子新增"这条主干道的行为一点没变。
  const target = String(data.className || selectedClass.value || '').trim()
  // 学期同一条规矩：表单里选了就用它，留空跟着页头选中的学期
  const term = String(data.term || selectedTerm.value || '').trim()
  const existing = editingId.value ? store.timetable.find(t => t.id === editingId.value) : null
  const course = findCourseForScore(courseIndex.value, {
    courseId: existing?.courseId,
    subject: data.course,
    term
  })
  const payload = {
    ...data,
    className: target,
    term,
    dayOfWeek: Number(data.dayOfWeek),
    period: Number(data.period),
    courseId: course?.id || existing?.courseId || '',
    credit: course?.credit || existing?.credit || ''
  }
  // 保存到别的班/别的学期时说清落在哪 —— 否则录完这一格还是空的，看着像没保存上
  const elsewhere = target && target !== selectedClass.value
    ? `（已保存到「${target}」的课表）`
    : (term && term !== selectedTerm.value ? `（已保存到 ${term} 的课表）` : '')
  // 同一班级、同一学期、同一格已有课程 → 覆盖而非重复插入（只有"新增"这一支用得上）。
  // 学期这一维同样走 termOf：老课表没有 term 字段，算哪一学期由 legacyTerm 决定 ——
  // 不这么写的话，编辑一节老课会认不出那一格，在同一格里多出一节来。
  const dup = editingId.value ? null : store.timetable.find(t =>
    t.className === payload.className && t.dayOfWeek === payload.dayOfWeek && t.period === payload.period &&
    termOf('timetable', t, legacyTerm.value) === term
  )
  if (editingId.value) {
    const idx = store.timetable.findIndex(t => t.id === editingId.value)
    if (idx < 0) {
      ElMessage.error('这节课程已不存在，可能已在别处被删除')
      return
    }
    const result = mutation.updateRecord({
      collection: 'timetable',
      id: editingId.value,
      patch: { ...payload, updatedAt: new Date().toISOString() },
      expectedRevision: store.timetable[idx].revision,
      reason: 'timetable:update'
    })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || '课程更新失败')
      return
    }
    ElMessage.success(`课程已更新${elsewhere}`)
  } else {
    const result = dup
      ? mutation.updateRecord({
          collection: 'timetable',
          id: dup.id,
          patch: payload,
          expectedRevision: dup.revision,
          reason: 'timetable:overwrite-slot'
        })
      : mutation.createRecord({
          collection: 'timetable',
          record: { ...payload, id: uid('tt') },
          reason: 'timetable:create'
        })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || '课程添加失败')
      return
    }
    ElMessage.success(`课程已添加${elsewhere}`)
  }
}

// 批量导入课表（批次 4b）。一个班一个学期就是 50 来格，每学期都要重导一遍，
// 手输不现实；表头对列、预演、失败行明细、一键撤销都在共用对话框里。
// 课表的文件里没有班级与学期（见 utils/scheduleGrid.js），所以对话框会先让用户
// 选这两样，并明说这次要替换掉该学期已有的多少条。
const importOpen = ref(false)
function openImport() {
  importOpen.value = true
}
function downloadTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.timetable)) ElMessage.success('模板已下载')
}

// 导完把页面切到**这次导的那一块**：否则用户还停在 A 班的旧学期上，
// 只看到"导入成功"的提示，却一节课都没多出来。
function onImported({ scope } = {}) {
  if (scope?.className) selectedClass.value = scope.className
  if (scope?.term) selectedTerm.value = scope.term
}
</script>

<style scoped>
.timetable-view { max-width: var(--content-max-wide); margin: 0 auto; }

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
