<template>
  <div class="course-view">
    <div class="course-toolbar">
      <el-select v-model="term" size="small" aria-label="课程学期" style="width: 230px">
        <el-option label="全部学期" value="" />
        <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
      </el-select>
      <el-select v-model="className" size="small" aria-label="课程班级" style="width: 160px">
        <el-option label="全部班级" value="" />
        <el-option v-for="c in classOptions" :key="c" :label="c" :value="c" />
      </el-select>
      <el-input v-model="search" size="small" clearable placeholder="搜索课程或课程代码" style="width: 230px">
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
    </div>

    <div class="course-summary">
      <span><b>{{ summary.courses }}</b> 门课程</span>
      <span><b>{{ summary.scored }}</b> 人已有成绩</span>
      <span v-if="summary.missing"><b class="is-muted">{{ summary.missing }}</b> 人待补分</span>
      <span v-if="summary.fail"><b class="is-danger">{{ summary.fail }}</b> 人不及格</span>
      <span v-if="summary.archived"><b>{{ summary.archived }}</b> 门已归档</span>
    </div>

    <div v-if="courseRows.length" class="course-layout">
      <aside class="course-layout__list">
        <CourseList :courses="courseRows" :selected-id="selectedId" @select="selectCourse" />
      </aside>
      <section class="course-layout__detail" aria-live="polite">
        <div class="course-detail__head">
          <div>
            <h3>{{ selectedCourse.name }}</h3>
            <p>
              {{ selectedCourse.code ? `${selectedCourse.code} · ` : '' }}
              {{ selectedCourse.term || '学期待确认' }}
              <span>·</span> {{ selectedCourse.credit ? `${selectedCourse.credit} 学分` : '学分待确认' }}
              <span>·</span> {{ selectedCourse.assessmentMethod || '未设置考核方式' }}
            </p>
          </div>
          <div class="course-detail__stats">
            <span>均分 <b>{{ detail.stats.avg == null ? '—' : detail.stats.avg }}</b></span>
            <span>及格率 <b>{{ detail.stats.passRate == null ? '—' : `${detail.stats.passRate}%` }}</b></span>
            <span :class="{ 'is-danger': detail.stats.failCount }">不及格 <b>{{ detail.stats.failCount }}</b></span>
          </div>
        </div>

        <div class="course-detail__filters">
          <el-input v-model="studentSearch" size="small" clearable placeholder="搜索学生姓名或学号" style="width: 220px" />
          <el-checkbox v-model="onlyIssues" size="small">只看缺分或不及格</el-checkbox>
          <span class="course-detail__hint">{{ filteredRows.length }} 名学生</span>
        </div>

        <CourseStudentsTable :rows="filteredRows" @open-student="openStudent" />
      </section>
    </div>

    <EmptyState
      v-else
      icon="DataLine"
      title="还没有课程数据"
      description="课程会从现有成绩和课表中自动生成；也可以继续录入成绩后再回来查看。"
    />
  </div>
</template>

<script setup>
defineOptions({ name: 'CourseView' })
import { computed, ref, watch } from 'vue'
import { useAppStore } from '../../stores/appStore'
import { useWorkspaceClassSync, useWorkspaceContext } from '../../utils/workspaceContext'
import { buildCourseWorkspace, buildCourseRows, buildCourseDetail, buildCourseSummary } from '../../utils/courseIndex'
import CourseList from './CourseList.vue'
import CourseStudentsTable from './CourseStudentsTable.vue'
import EmptyState from '../feedback/EmptyState.vue'

const store = useAppStore()
const { semesterLabel } = useWorkspaceContext()
const { classOptions } = useWorkspaceContext()
const term = ref(semesterLabel.value || '')
const className = ref('')
const search = ref('')
const studentSearch = ref('')
const onlyIssues = ref(false)
const selectedId = ref('')

useWorkspaceClassSync(className)
watch(semesterLabel, next => { if (!term.value) term.value = next })

const workspace = computed(() => buildCourseWorkspace({
  courses: store.courses,
  scores: store.scores,
  students: store.students
}))

const courseRows = computed(() => buildCourseRows(workspace.value, {
  term: term.value,
  className: className.value,
  search: search.value
}))

const summary = computed(() => buildCourseSummary(courseRows.value))

const selectedCourse = computed(() => courseRows.value.find(c => c.id === selectedId.value) || courseRows.value[0] || {})

watch(courseRows, rows => {
  if (!rows.length) { selectedId.value = ''; return }
  if (!rows.some(c => c.id === selectedId.value)) selectedId.value = rows[0].id
}, { immediate: true })

const detail = computed(() => buildCourseDetail(workspace.value, selectedCourse.value, { className: className.value }))

const termOptions = computed(() => [...new Set(store.courses.map(c => c.term).filter(Boolean))]
  .sort((a, b) => b.localeCompare(a, 'zh')))

const filteredRows = computed(() => {
  const q = studentSearch.value.trim().toLowerCase()
  return detail.value.rows.filter(row => {
    if (onlyIssues.value && row.status === '正常') return false
    if (!q) return true
    return `${row.name} ${row.studentNo}`.toLowerCase().includes(q)
  })
})

function selectCourse(course) { selectedId.value = course.id }
function openStudent(row) {
  if (row.id) store.openGlobalProfile(String(row.id), 'scores')
}
</script>

<style scoped>
.course-view { display: flex; flex-direction: column; gap: 12px; }
.course-toolbar { display: flex; gap: 10px; flex-wrap: wrap; }
.course-summary {
  display: flex; gap: 16px; flex-wrap: wrap; padding: 9px 12px;
  border-radius: 10px; background: var(--card-2); color: var(--text-3); font-size: 12px;
}
.course-summary b { color: var(--text-1); font-weight: 650; }
.course-layout {
  display: grid; grid-template-columns: minmax(250px, 310px) minmax(0, 1fr);
  gap: 16px; align-items: start;
}
.course-layout__list {
  border: 1px solid var(--line); border-radius: 16px; padding: 10px;
  background: color-mix(in srgb, var(--card) 86%, transparent);
}
.course-layout__detail {
  min-width: 0; border: 1px solid var(--line); border-radius: 16px; padding: 16px;
  background: var(--card);
}
.course-detail__head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }
.course-detail__head h3 { margin: 0; font-size: 19px; color: var(--text-1); }
.course-detail__head p { margin: 5px 0 0; color: var(--text-3); font-size: 12px; }
.course-detail__stats { display: flex; gap: 14px; flex-wrap: wrap; font-size: 11px; color: var(--text-3); white-space: nowrap; }
.course-detail__stats b { margin-left: 3px; color: var(--text-1); font-size: 14px; }
.course-detail__filters { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 16px 0 10px; }
.course-detail__hint { margin-left: auto; color: var(--text-3); font-size: 11px; }
.is-danger { color: var(--danger-ink) !important; }
.is-muted { color: var(--text-mute) !important; }
@media (max-width: 980px) {
  .course-layout { grid-template-columns: 1fr; }
  .course-layout__list { max-height: 280px; overflow: auto; }
  .course-detail__head { flex-direction: column; }
}
</style>
