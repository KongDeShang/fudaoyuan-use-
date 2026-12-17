/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="attendance-view">
    <PageHeader title="考勤管理" />
    <ListToolbar>
      <template #filters>
        <FilterBar :chips="attFilterChips" :summary="attFilterSummary" @remove="removeAttFilter" @clear="clearAttFilters">
          <el-select v-if="canPickClass" v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
            <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
          </el-select>
          <el-select
            v-model="selectedStudentId"
            filterable
            clearable
            placeholder="选择学生" aria-label="选择学生"
            size="small"
            style="width: 230px"
            @change="onStudentChange"
          >
            <el-option v-for="s in studentOptions" :key="s.id" :label="`${s.name} · ${s.class}`" :value="s.id" />
          </el-select>
          <el-select v-model="filterType" placeholder="类型" aria-label="类型" clearable size="small" style="width: 110px">
            <el-option v-for="t in ATT_TYPES" :key="t" :label="t" :value="t" />
          </el-select>
          <template #presets>
            <FilterPresets scope="attendance" :ui="attPresetUi" :keys="['filterClass', 'filterType']" />
          </template>
        </FilterBar>
      </template>
      <template #actions>
        <div class="week-nav">
          <el-button size="small" aria-label="上一周" title="上一周" @click="shiftWeek(-1)">
            <el-icon aria-hidden="true"><ArrowLeft /></el-icon>
          </el-button>
          <el-date-picker v-model="selectedDate" type="date" value-format="YYYY-MM-DD" size="small" style="width: 140px" aria-label="查看日期" />
          <el-button size="small" aria-label="下一周" title="下一周" @click="shiftWeek(1)">
            <el-icon aria-hidden="true"><ArrowRight /></el-icon>
          </el-button>
        </div>
        <el-button type="primary" size="small" @click="openTimeLeave">
          <el-icon><Calendar /></el-icon> 按时间段请假
        </el-button>
        <el-button size="small" @click="openImport">
          <el-icon><Upload /></el-icon> 导入考勤
        </el-button>
        <el-button size="small" link type="primary" @click="downloadTemplate">下载模板</el-button>
      </template>
    </ListToolbar>

    <!-- P9：考勤数据分析面板（默认折叠，不占首屏）。S-2：单班口径下无班级对比，整块不渲染。 -->
    <DataPanel
      v-if="!singleClass"
      title="考勤数据分析"
      :brief="panelBrief"
      :kpis="panelKpis"
      :bars="panelBars"
      bar-legend="班级对比：条长=异常人次（请假+缺勤+迟到），数值=请假 / 缺勤"
    />

    <!-- 操作说明 -->
    <div class="attend-hint">
      <el-icon><Calendar /></el-icon>
      <span>默认全员正常上课，只登记异常：先在左侧选择学生，再点击课表中请假的课，或点「按时间段请假」</span>
    </div>

    <!-- 统计 -->
    <div class="attend-stats">
      <div class="attend-stat attend-stat--leave">
        <span class="attend-stat__value">{{ statOf('请假') }}</span>
        <span class="attend-stat__label">请假</span>
      </div>
      <div class="attend-stat attend-stat--absent">
        <span class="attend-stat__value">{{ statOf('缺勤') }}</span>
        <span class="attend-stat__label">缺勤</span>
      </div>
      <div class="attend-stat attend-stat--late">
        <span class="attend-stat__value">{{ statOf('迟到') }}</span>
        <span class="attend-stat__label">迟到</span>
      </div>
      <span class="attend-stats__hint">{{ selectedStudent ? `「${selectedStudent.name}」全部异常记录` : '全部学生异常记录' }}</span>
    </div>

    <!-- U-1：两张 10 节×7 天课表默认折叠——异常记录列表成为首屏主内容，需要课表再展开。 -->
    <el-collapse v-model="scheduleOpen" class="attendance-schedule-collapse">
      <el-collapse-item name="schedules">
        <template #title>
          <span class="attendance-schedule-collapse__title">考勤课表（10 节 × 7 天）</span>
          <span class="attendance-schedule-collapse__hint">点击展开 · 点格子看名单/登记请假</span>
        </template>

    <!-- B-25：异常热力图与班级考勤课表合并为同一张网格。 -->
    <el-card shadow="hover" class="schedule-card class-schedule-card attendance-board">
      <template #header>
        <div class="schedule-card__head">
          <span>{{ filterClass ? `${filterClass} · 考勤课表与异常` : '考勤课表与异常热力' }}</span>
          <span class="schedule-card__week">{{ weekLabel }} · 点击格子看名单</span>
        </div>
      </template>

      <div v-if="filterClass && classGrid">
        <div class="schedule-grid">
          <div class="schedule-cell schedule-cell--corner">节次 \ 星期</div>
          <div v-for="d in WEEK_DAYS" :key="d.value" class="schedule-cell schedule-cell--head">
            {{ d.label }}<br /><span class="schedule-cell__date">{{ mdLabel(d.date) }}</span>
          </div>

          <template v-for="p in PERIODS" :key="p.value">
            <div class="schedule-cell schedule-cell--period">
              <span class="schedule-cell__period-no">第 {{ p.value }} 节</span>
              <span class="schedule-cell__period-time">{{ p.time }}</span>
            </div>
            <div
              v-for="d in WEEK_DAYS"
              :key="`${p.value}-${d.value}`"
              class="schedule-cell schedule-cell--slot"
              :class="{
                'schedule-cell--occupied': cellOf(d.value, p.value)?.lesson,
                'schedule-cell--has-record': cellOf(d.value, p.value)?.total,
                [`is-heat-${heatLevel(cellOf(d.value, p.value)?.total || 0)}`]: !!cellOf(d.value, p.value)?.total
              }"
              v-activate @click="openClassLesson(d, p)"
            >
              <span v-if="cellOf(d.value, p.value)?.total" class="schedule-cell__heat">{{ cellOf(d.value, p.value).total }}</span>
              <template v-if="cellOf(d.value, p.value)?.lesson">
                <div class="lesson">
                  <span class="lesson__name">{{ cellOf(d.value, p.value).lesson.course }}</span>
                  <span class="lesson__meta">{{ cellOf(d.value, p.value).lesson.location }}</span>
                </div>
                <div v-if="cellOf(d.value, p.value).total" class="lesson__records">
                  <span v-for="(n, t) in cellOf(d.value, p.value).counts" :key="t" v-show="n" class="lesson__record" :class="`lesson__record--${t}`">
                    {{ t }} {{ n }} 人
                  </span>
                </div>
              </template>
            </div>
          </template>
        </div>
        <p class="attend-heat-insight">{{ heatInsight }}</p>
        <div class="class-schedule-card__hint">点击有异常的课程，查看具体请假 / 缺勤 / 迟到的同学</div>
      </div>
      <template v-else>
        <div class="attend-heat-grid">
          <div class="attend-heat-corner">节次 \ 星期</div>
          <div v-for="day in WEEK_DAYS" :key="`heat-${day.value}`" class="attend-heat-head">
            {{ day.label }}
          </div>
          <template v-for="row in heatGrid" :key="row.period.value">
            <div class="attend-heat-period">第 {{ row.period.value }} 节</div>
            <button
              v-for="day in WEEK_DAYS"
              :key="`heat-${row.period.value}-${day.value}`"
              type="button"
              class="attend-heat-cell"
              :class="`is-level-${heatLevel(row.cells[day.value - 1].count)}`"
              :disabled="!row.cells[day.value - 1].count"
              :aria-label="`${day.label}第 ${row.period.value} 节，${row.cells[day.value - 1].count} 条异常`"
              @click="openHeatCell(row, day)"
            >
              <span class="attend-heat-cell__count">{{ row.cells[day.value - 1].count || '·' }}</span>
            </button>
          </template>
        </div>
        <p class="attend-heat-insight">{{ heatInsight }}</p>
        <div v-if="canPickClass" class="class-schedule-card__hint">选择班级后，这里会叠加显示该班的课程与异常人数。</div>
      </template>
    </el-card>

    <!-- 班级课表某节课的异常名单 -->
    <el-dialog v-model="lessonDialog" :title="lessonDialogTitle" width="480px">
      <div v-if="lessonDialogRecords.length" class="lesson-att-list">
        <div v-for="r in lessonDialogRecords" :key="r.id" class="lesson-att-item">
          <StatusBadge :label="recType(r)" :variant="typeVariant(recType(r))" />
          <div class="lesson-att-item__info">
            <div class="lesson-att-item__name">{{ recStudent(r) }}</div>
            <div class="lesson-att-item__meta">
              {{ recDateRange(r) }} · {{ recPeriodRange(r) }}<template v-if="recReason(r)"> · {{ recReason(r) }}</template>
            </div>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="CircleCheck" title="本节课无异常" description="全员正常上课" />
    </el-dialog>

    <!-- 学生周课表：点击有课格子连续选中多节课，再统一登记请假 -->
    <el-card shadow="hover" class="schedule-card">
      <template #header>
        <div class="schedule-card__head">
          <span>{{ selectedStudent ? `${selectedStudent.name} · ${selectedStudent.class} 课表` : '学生周课表' }}</span>
          <span class="schedule-card__week">{{ weekLabel }}</span>
        </div>
      </template>

      <div v-if="selectedStudent">
        <div class="schedule-grid">
          <div class="schedule-cell schedule-cell--corner">节次 \ 星期</div>
          <div v-for="d in WEEK_DAYS" :key="d.value" class="schedule-cell schedule-cell--head">
            {{ d.label }}<br /><span class="schedule-cell__date">{{ mdLabel(d.date) }}</span>
          </div>

          <template v-for="p in PERIODS" :key="p.value">
            <div class="schedule-cell schedule-cell--period">
              <span class="schedule-cell__period-no">第 {{ p.value }} 节</span>
              <span class="schedule-cell__period-time">{{ p.time }}</span>
            </div>
            <div
              v-for="d in WEEK_DAYS"
              :key="`${p.value}-${d.value}`"
              class="schedule-cell schedule-cell--slot"
              :class="{
                'schedule-cell--occupied': lessonOf(d.value, p.value),
                'schedule-cell--has-record': recordOf(d.date, p.value),
                'schedule-cell--selected': isSelected(d.value, p.value)
              }"
              v-activate @click="onSlotClick(d, p)"
            >
              <template v-if="lessonOf(d.value, p.value)">
                <div class="lesson">
                  <span class="lesson__name">{{ lessonOf(d.value, p.value).course }}</span>
                  <span class="lesson__meta">{{ lessonOf(d.value, p.value).location }}</span>
                </div>
                <span v-if="recordOf(d.date, p.value)" class="lesson__record" :class="`lesson__record--${recType(recordOf(d.date, p.value))}`">
                  {{ recType(recordOf(d.date, p.value)) }}
                </span>
              </template>
              <span v-else class="schedule-cell__empty">+</span>
            </div>
          </template>
        </div>

        <!-- 批量操作条：连续点选多节课后统一登记 -->
        <div v-if="selectedLessons.length" class="bulk-bar">
          <span class="bulk-bar__count">已选 {{ selectedLessons.length }} 节课</span>
          <span class="bulk-bar__courses">{{ selectedLessons.map(l => l.lesson.course).join('、') }}</span>
          <!-- 「最后一厘米」4.1：批量条第一次出现时给一句内嵌说明（每会话一次） -->
          <span v-if="bulkHintVisible" class="bulk-bar__hint">连续选中多节课后，点右侧「登记请假」可一次处理，不用逐节登记。</span>
          <div class="bulk-bar__actions">
            <el-button size="small" type="primary" @click="openBulkLeave">
              <el-icon><Calendar /></el-icon> 登记请假
            </el-button>
            <el-button size="small" @click="clearSelection">清除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Calendar" title="选择学生查看课表" description="点击课表中的课程连续选中多节课，可一次登记请假 / 缺勤 / 迟到" />
    </el-card>
      </el-collapse-item>
    </el-collapse>

    <!-- 异常记录列表 -->
    <el-card shadow="hover" class="records-card">
      <template #header>
        <span>考勤异常记录{{ selectedStudent ? ` · ${selectedStudent.name}` : '' }}</span>
      </template>
      <template v-if="filteredRecords.length">
        <BatchUpdateBar
          :count="selectedIds.length"
          :fields="batchFields"
          label="考勤记录"
          @submit="onBatchSubmit"
          @clear="recordTableRef?.clear()"
          @select-page="recordTableRef?.selectPage()"
          @select-all="recordTableRef?.selectFiltered()"
        />
        <RecordTable
          ref="recordTableRef"
          state-key="attendance.records"
          v-model:selected="selectedIds"
          :records="filteredRecords"
          :columns="tableColumns"
          :row-actions="rowActions"
          module="attendance"
          module-label="考勤与离校"
          :page-size="200"
          empty-text="没有符合条件的考勤异常记录"
        >
          <template #col:studentName="{ row }">
            <span>{{ recStudent(row) || '—' }}</span>
          </template>
          <template #col:type="{ row }">
            <StatusBadge :label="recType(row)" :variant="typeVariant(recType(row))" />
          </template>
          <template #col:course="{ row }">{{ recCourse(row) || '（时间段请假）' }}</template>
          <template #col:dateRange="{ row }">{{ recDateRange(row) }}</template>
          <template #col:periodRange="{ row }">{{ recPeriodRange(row) }}</template>
          <template #col:reason="{ row }">
            <SensitiveText :value="recReason(row) || '—'" field="reason" label="说明" module="attendance" module-label="考勤与离校" />
          </template>
        </RecordTable>
      </template>
      <EmptyState v-else icon="CircleCheck" title="暂无异常记录" description="默认全员正常上课，有请假 / 缺勤 / 迟到时才登记" />
    </el-card>

    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑考勤记录' : '登记考勤异常'"
      :fields="formFields"
      :model-value="formData"
      @submit="onSubmit"
    />

    <!-- 批量请假：连续选中多节课后统一登记 -->
    <EditorModal
      ref="bulkEditorRef"
      :title="`为已选 ${selectedLessons.length} 节课登记请假`"
      :fields="bulkFields"
      :model-value="bulkForm"
      @submit="onBulkSubmit"
    />
    <ImportDialog v-model="importOpen" collection="attendance" />
  </div>
</template>

<script setup>
defineOptions({ name: 'Attendance' })
import { ref, reactive, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { ElMessage } from 'element-plus'
import { today, toDateStr, uid, weekOfDate, weekRangeOf } from '../utils/dates'
import { ATT_TYPES, attType, attStartDate, attEndDate, attStartPeriod, attEndPeriod, attReason, attCovers, attRecordsOf, bulkTypeSummary } from '../utils/attendanceFields'
import { PERIODS, PERIOD_OPTIONS } from '../utils/schedule'
import { termOf, currentTermOf } from '../utils/term'
import { useCrud } from '../utils/useCrud'
 import { getMutationService } from '../stores/mutation'
import { sortStudentsByNo } from '../utils/studentSort'
import { useWorkspaceClassSync, useWorkspaceContext, useWorkspaceCapabilities } from '../utils/workspaceContext'
import { applyBatchUpdate } from '../utils/batchUpdate'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import FilterBar from '../components/common/FilterBar.vue'
import FilterPresets from '../components/common/FilterPresets.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import DataPanel from '../components/analysis/DataPanel.vue'
import RecordTable from '../components/table/RecordTable.vue'
import SensitiveText from '../components/common/SensitiveText.vue'
import BatchUpdateBar from '../components/batch/BatchUpdateBar.vue'
import ImportDialog from '../components/import/ImportDialog.vue'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'

const store = useAppStore()
 const mutation = getMutationService(store)
const route = useRoute()
const router = useRouter()
const { setClassName: setWorkspaceClass } = useWorkspaceContext()

const importOpen = ref(false)
function openImport() { importOpen.value = true }
function downloadTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.attendance)) ElMessage.success('模板已下载')
}

const filterClass = ref('')
const { canPickClass } = useWorkspaceClassSync(filterClass)
// S-2/D-7：班委端单班口径——不渲染班级对比。
const { singleClass } = useWorkspaceCapabilities()

// （类型枚举 ATT_TYPES 已挪到 utils/attendanceFields.js，与预警规则、记录编辑器共用一份）

// 节次时间表在 utils/schedule.js ——「与课表管理一致」以前是靠手抄一致的，
// 两处各改一遍是必然要漏的（审查 C8 把这张表收成了一份）

const selectedStudentId = ref('')
const selectedDate = ref(today())
const filterType = ref('')

// 常用视图组件按对象读写；考勤的筛选是独立 ref，用一个轻量访问器桥接，
// 不复制第二份筛选状态。
const attPresetUi = {
  get filterClass() { return filterClass.value },
  set filterClass(v) { filterClass.value = v },
  get filterType() { return filterType.value },
  set filterType(v) { filterType.value = v }
}

const attFilterChips = computed(() => {
  const out = []
  if (filterClass.value) out.push({ key: 'class', label: `班级：${filterClass.value}` })
  if (selectedStudentId.value) {
    const s = studentOptions.value.find(x => x.id === selectedStudentId.value)
    out.push({ key: 'student', label: `学生：${s ? s.name : '已选学生'}` })
  }
  if (filterType.value) out.push({ key: 'type', label: `类型：${filterType.value}` })
  return out
})
const attFilterSummary = computed(() => `共 ${(store.attendance || []).length} 条 · 筛选后 ${filteredRecords.value.length} 条`)
function removeAttFilter(key) {
  if (key === 'class') filterClass.value = ''
  if (key === 'student') { selectedStudentId.value = ''; onStudentChange() }
  if (key === 'type') filterType.value = ''
}
function clearAttFilters() {
  removeAttFilter('class')
  removeAttFilter('student')
  removeAttFilter('type')
}

// 命令面板「看某学生的考勤」：带学生名进入，直接定位到该学生。
watch(() => route.query.student, (name) => {
  if (!name) return
  const s = store.studentByName(String(name))
  if (s) {
    selectedStudentId.value = s.id
    if (s.class) setWorkspaceClass(s.class)
  }
  router.replace({ query: { ...route.query, student: undefined } })
}, { immediate: true })

const { editorRef, editingId, formData, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'attendance',
  idPrefix: 'att',
  defaults: () => ({
    studentName: '', studentId: '', type: '请假',
    startDate: today(), endDate: today(),
    startPeriod: 1, endPeriod: 1, course: '', reason: ''
  }),
  messages: { added: '考勤记录已登记', updated: '考勤记录已更新' },
  subject: '考勤记录',
  describe: (r) => `${r.studentName || ''} ${recType(r)}`.trim(),
  confirmText: (r) => `确定删除「${r.studentName}」的${recType(r)}记录吗？`
})

/** 结束日期不能早于开始日期（两者都是 YYYY-MM-DD，直接比字符串即可） */
function endDateAfterStart(value, form) {
  const start = form.startDate
  if (!value || !start) return true
  return String(value) >= String(start) || '结束日期不能早于开始日期'
}

/**
 * 结束节次不能早于开始节次。
 *
 * 考勤的检索是「日期区间 × 节次区间」的矩形（见 recordOf / classGrid），
 * 任一边填反矩形就是空的 —— 这条记录会从周视图与班级考勤网格里彻底消失，
 * 而考勤列表照样显示「2026-10-10 ~ 2026-10-01」，看不出任何异常。
 */
function endPeriodAfterStart(value, form) {
  const start = form.startPeriod
  if (value == null || start == null) return true
  return Number(value) >= Number(start) || '结束节次不能早于开始节次'
}

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'type', label: '类型', type: 'select', options: ATT_TYPES },
  { key: '_hint', label: '连续多天：开始/结束日期可跨天（如 10-08 ~ 10-10），开始/结束节次可跨节（如第 1-4 节）', type: 'group' },
  { key: 'startDate', label: '开始日期', type: 'date' },
  { key: 'endDate', label: '结束日期', type: 'date', validator: endDateAfterStart },
  { key: 'startPeriod', label: '开始节次', type: 'select', options: PERIOD_OPTIONS },
  { key: 'endPeriod', label: '结束节次', type: 'select', options: PERIOD_OPTIONS, validator: endPeriodAfterStart },
  { key: 'course', label: '课程', type: 'input', placeholder: '按课请假自动填入；连续多天请假可留空' },
  { key: 'reason', label: '请假理由 / 说明', type: 'textarea', rows: 2, required: true }
]

const tableColumns = [
  { key: 'studentName', label: '学生', minWidth: 180 },
  { key: 'type', label: '类型', width: 100, sortable: true },
  { key: 'course', label: '课程', minWidth: 150 },
  { key: 'dateRange', label: '日期', width: 170, sortable: true, sortValue: attStartDate },
  { key: 'periodRange', label: '节次', width: 110 },
  { key: 'reason', label: '说明', minWidth: 180 }
]
const rowActions = [
  { key: 'edit', label: '编辑', handler: row => openEdit(row) },
  { key: 'delete', label: '删除', type: 'danger', handler: row => confirmDelete(row) }
]

const recordTableRef = ref(null)
const selectedIds = ref([])
// U-1：课表折叠默认收起
const scheduleOpen = ref([])
const batchFields = formFields
  .filter(f => f.key !== 'studentName' && f.type !== 'group')
  .map(f => f.key === 'reason' ? { ...f, required: false } : f)
const fieldLabelOf = (key) => (formFields.find(f => f.key === key) || {}).label || key

function onBatchSubmit({ patch }) {
  let r
  try {
    r = applyBatchUpdate(store, {
      collection: 'attendance', ids: selectedIds.value, patch,
      label: '考勤', fieldLabel: fieldLabelOf
    })
  } catch (e) {
    ElMessage.error(e.message || '批量修改失败')
    return
  }
  if (!r.changed) {
    ElMessage.warning('勾选的记录里没有需要改的（要改的值和现在一样）')
    return
  }
  ElMessage.success(
    `已修改 ${r.updated} 条考勤记录` +
    (r.missing ? `，另有 ${r.missing} 条已不存在` : '') +
    '，可在「操作日志」里整体撤销'
  )
  recordTableRef.value?.clear()
}

const studentOptions = computed(() => {
  return sortStudentsByNo(store.students.filter(s => s.status === '在读'))
})

const selectedStudent = computed(() => {
  if (!selectedStudentId.value) return null
  return store.students.find(s => s.id === selectedStudentId.value) || null
})

const WEEK_DAYS = computed(() => {
  // 周一的日期取自 dates.weekRangeOf（周一为一周开始），不再本地另写一份 ——
  // 原来那份 weekStartOf 与它算法相同，改一处忘一处就会让考勤周视图与档案抽屉
  // 的"本周范围"在跨周边界上错开一天。日期读不出来时返回空表，调用方全是遍历。
  const start = weekRangeOf(selectedDate.value)?.start
  if (!start) return []
  return [1, 2, 3, 4, 5, 6, 7].map((d, i) => ({ value: d, label: `周${'一二三四五六日'[i]}`, date: addDaysStr(start, i) }))
})

// 2026-09-28 -> 9月28日
function mdLabel(dateStr) {
  const [, m, d] = (dateStr || '').split('-')
  return m && d ? `${Number(m)}月${Number(d)}日` : dateStr || ''
}

const weekLabel = computed(() => {
  const days = WEEK_DAYS.value
  if (!days.length) return ''
  const start = days[0].date
  const end = days[6].date
  const sem = store.settings?.semesterLabel || ''
  const wk = weekOfDate(start, store.settings?.semesterStart)
  const weekPart = wk ? `第 ${wk} 周 · ` : ''
  const rangePart = `${start} ~ ${end}`
  return sem ? `${sem} · ${weekPart}${rangePart}` : `${weekPart}${rangePart}`
})

// ---- 日期工具 ----
// 周一的求法已归到 utils/dates.js 的 weekRangeOf（见 WEEK_DAYS 处的说明）；
// 这里只留"加 n 天"，它服务的是"周一到周日铺七天"这个网格，dates.js 里没有对应函数。
function addDaysStr(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00`)
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

// ---- 课表 ----
//
// 课表按学期分开存（批次 4b），而这一页只有一张按周排的网格：它上面不能同时
// 趴着上学期和本学期的课（同一格会打架）。所以先收出**当前学期**那一份，
// 下面的个人网格与班级考勤网格都从它筛 —— 与课表页看到的是同一份。
//
// 回落规则走 currentTermOf（utils/term.js）：设置里填的当前学期 → 数据里最新的
// 那一学期 → ''。老课表没有 term 字段，回落成 '' 时照常显示，升级上来不会空。
const currentLessons = computed(() => {
  const term = currentTermOf('timetable', store.timetable, store.settings?.semesterLabel)
  return (store.timetable || []).filter(t => termOf('timetable', t, term) === term)
})
const classLessons = computed(() => {
  if (!selectedStudent.value) return []
  return currentLessons.value.filter(t => t.className === selectedStudent.value.class)
})
function lessonOf(day, period) {
  return classLessons.value.find(t => t.dayOfWeek === day && t.period === period) || null
}

// ---- 格子上的既有记录 ----
//
// 先按学生预筛一次（评审 2.3）：原先这里每次调用都对**全表** attendance 做 find，
// 而模板里每个格子要调它三次（class 绑定一次、显示记录类型两次），
// 一屏 7×N 个格子就是数百次全表扫描。现在只扫这个学生自己的那几十条。
const myRecords = computed(() => attRecordsOf(store.attendance, selectedStudentId.value))
function recordOf(dateStr, period) {
  return myRecords.value.find(a => attCovers(a, dateStr, period)) || null
}

// ---- 班级考勤课表：每节课统计该班请假/缺勤/迟到人数 ----
const classGrid = computed(() => {
  const cls = filterClass.value
  if (!cls) return null
  const lessons = currentLessons.value.filter(t => t.className === cls)
  const days = WEEK_DAYS.value
  const daySet = days.map(d => d.date)
  const weekRecs = (store.attendance || []).filter(a => {
    const ac = a.className || store.classOf(a.studentName)
    if (ac !== cls) return false
    const sd = attStartDate(a)
    const ed = attEndDate(a)
    return daySet.some(d => d >= sd && d <= ed)
  })
  const grid = {}
  for (const day of days) {
    for (const p of PERIODS) {
      const lesson = lessons.find(t => t.dayOfWeek === day.value && t.period === p.value) || null
      const records = lesson ? weekRecs.filter(r => {
        const sp = attStartPeriod(r) ?? -1
        const ep = attEndPeriod(r) ?? 999
        if (!(sp <= p.value && p.value <= ep)) return false
        return !r.course || r.course === lesson.course
      }) : []
      const counts = { 请假: 0, 缺勤: 0, 迟到: 0 }
      for (const r of records) if (counts[recType(r)] !== undefined) counts[recType(r)]++
      grid[`${day.value}-${p.value}`] = { lesson, records, counts, total: records.length }
    }
  }
  return grid
})
function cellOf(day, period) {
  return classGrid.value ? classGrid.value[`${day}-${period}`] : null
}

const heatGrid = computed(() => {
  const days = WEEK_DAYS.value
  const records = (store.attendance || []).filter(a => {
    if (selectedStudentId.value) return a.studentId === selectedStudentId.value
    if (filterClass.value) return (a.className || store.classOf(a.studentName)) === filterClass.value
    return true
  })
  // U-6：单遍分桶（此前每条记录 × 每格各 filter 一遍，PERIODS×DAYS 次全表扫）。
  const buckets = PERIODS.map(period => ({
    period,
    cells: days.map(() => ({ count: 0, records: [] }))
  }))
  for (const record of records) {
    const start = attStartPeriod(record) ?? 1
    const end = attEndPeriod(record) ?? PERIODS.length
    const startDate = attStartDate(record)
    const endDate = attEndDate(record)
    days.forEach((day, dayIndex) => {
      if (day.date < startDate || day.date > endDate) return
      buckets.forEach(row => {
        if (row.period.value >= start && row.period.value <= end) {
          row.cells[dayIndex].count += 1
          row.cells[dayIndex].records.push(record)
        }
      })
    })
  }
  return buckets
})

function heatLevel(count) {
  const max = Math.max(1, ...heatGrid.value.flatMap(row => row.cells.map(cell => cell.count)))
  if (!count) return 0
  if (count >= Math.ceil(max * 0.75)) return 3
  if (count >= Math.ceil(max * 0.35)) return 2
  return 1
}

const heatInsight = computed(() => {
  let best = null
  for (const row of heatGrid.value) {
    row.cells.forEach((cell, index) => {
      if (!best || cell.count > best.count) best = { count: cell.count, period: row.period.value, day: WEEK_DAYS.value[index] }
    })
  }
  if (!best?.count) return '本周还没有异常记录。'
  return `本周异常最集中在${best.day.label}第 ${best.period} 节，共 ${best.count} 条。`
})

function openHeatCell (row, day) {
  const cell = row.cells[day.value - 1]
  if (!cell.count) return
  lessonDialogRecords.value = [...cell.records].sort((a, b) =>
    String(attStartDate(b)).localeCompare(String(attStartDate(a))))
  lessonDialogTitle.value = `${day.label} 第${row.period.value}节 · ${cell.count} 条异常`
  lessonDialog.value = true
}

// ---- 班级课表：点击有异常的格子，查看具体学生名单 ----
const lessonDialog = ref(false)
const lessonDialogRecords = ref([])
const lessonDialogTitle = ref('')
function openClassLesson(d, p) {
  const cell = cellOf(d.value, p.value)
  if (!cell || !cell.lesson || !cell.total) return
  lessonDialogRecords.value = [...cell.records].sort((a, b) =>
    String(b.startDate || b.date || '').localeCompare(String(a.startDate || a.date || '')))
  lessonDialogTitle.value = `${cell.lesson.course} · ${mdLabel(d.date)} 第${p.value}节（${cell.total} 人异常）`
  lessonDialog.value = true
}

// ---- 点击格子：无课 → 忽略；已有记录 → 编辑；无记录 → 选中（可连续多选） ----
const selectedLessons = ref([])
function isSelected(day, period) {
  return selectedLessons.value.some(l => l.day === day && l.period === period)
}
function onSlotClick(d, p) {
  if (!selectedStudent.value) {
    ElMessage.warning('请先选择学生')
    return
  }
  const lesson = lessonOf(d.value, p.value)
  const existing = recordOf(d.date, p.value)
  if (existing) {
    openEdit(existing)
    return
  }
  if (!lesson) {
    ElMessage.info('该时段没有课程')
    return
  }
  const key = `${d.value}-${p.value}`
  const idx = selectedLessons.value.findIndex(l => l.key === key)
  if (idx >= 0) {
    selectedLessons.value.splice(idx, 1)
  } else {
    selectedLessons.value.push({
      key,
      day: d.value,
      period: p.value,
      date: d.date,
      lesson
    })
  }
}
function clearSelection() {
  selectedLessons.value = []
}

// ---- 批量条首次说明（「最后一厘米」4.1）----
// 「连续点选多节课」这个用法靠用户自己发现；批量条第一次出现时补一句按法说明。
// 每**会话**只提示一次：用 sessionStorage 而不是 localStorage —— 后者会让这台
// 机器此后永远不再提示（"每会话一次"是产品口径）。
const BULK_HINT_KEY = 'edu-workbench:attendance:bulk-hint-seen'
function readBulkHintSeen() {
  try { return sessionStorage.getItem(BULK_HINT_KEY) === '1' } catch (_) { return true }
}
let bulkHintSeen = readBulkHintSeen()
const bulkHintVisible = ref(false)
watch(() => selectedLessons.value.length, (n) => {
  if (n === 0) {
    bulkHintVisible.value = false
    return
  }
  if (bulkHintSeen) return
  bulkHintSeen = true
  bulkHintVisible.value = true
  try { sessionStorage.setItem(BULK_HINT_KEY, '1') } catch (_) { /* 隐私模式：不记忆 */ }
})

// ---- 批量登记（连续选中多节课） ----
const bulkEditorRef = ref(null)
const bulkForm = reactive({
  type: '请假',
  reason: ''
})
const bulkFields = computed(() => [
  { key: '_courses', label: `已选课程：${selectedLessons.value.map(l => l.lesson.course).join('、')}`, type: 'group' },
  { key: 'type', label: '类型', type: 'select', options: ATT_TYPES },
  { key: 'reason', label: '请假理由 / 说明', type: 'textarea', rows: 2, required: true }
])

function openBulkLeave() {
  if (!selectedLessons.value.length) {
    ElMessage.warning('请先在课表中点击选中要请假的课')
    return
  }
  bulkForm.type = '请假'
  bulkForm.reason = ''
  bulkEditorRef.value?.open()
}

function onBulkSubmit(data) {
  if (!selectedStudent.value || !selectedLessons.value.length) return
  const type = data.type || '请假'
  const reason = data.reason || ''
  const rows = selectedLessons.value.map(l => ({
    id: uid('att'),
    studentId: selectedStudent.value.id,
    studentName: selectedStudent.value.name,
    className: selectedStudent.value.class,
    type,
    reason,
    startDate: l.date, endDate: l.date,
    startPeriod: l.period, endPeriod: l.period,
    course: l.lesson.course,
    dayOfWeek: l.day,
    createdAt: today()
  }))
   const result = mutation.applyBatch(
     rows.map(record => ({ type: 'create', collection: 'attendance', record })),
     { notifyAudit: false, reason: 'attendance:bulk' }
   )
   if (!result.ok) {
     ElMessage.error(result.conflict?.message || '批量考勤登记失败')
     return
   }
   store.addLog({
     module: '考勤',
     action: '批量登记',
     target: selectedStudent.value.name,
     count: rows.length,
     detail: `为${selectedStudent.value.name}登记 ${rows.length} 节课的${type}`,
     source: 'manual',
     operationIds: result.operationIds,
     undoImport: {
       kind: 'batch',
       collection: 'attendance',
       journal: { addedIds: rows.map(row => row.id), updated: [] }
     }
   })
  selectedLessons.value = []
  // 「最后一厘米」4.2：回显按类型分桶，用户一眼知道这几节各登记成了什么。
  const summary = bulkTypeSummary(rows)
  ElMessage.success(summary ? `已登记 ${rows.length} 节：${summary}` : `已登记 ${rows.length} 节`)
}

// ---- 按时间段请假（连续多天） ----
function openTimeLeave() {
  if (!selectedStudent.value) {
    ElMessage.warning('请先选择学生')
    return
  }
  // 默认当天；用户可把结束日期改到后面实现连续多天
  openAddWith({
    type: '请假',
    startDate: selectedDate.value, endDate: selectedDate.value,
    startPeriod: 1, endPeriod: 10, course: ''
  })
}

// 带预填值的新增
function openAddWith(overrides) {
  editingId.value = null
  Object.assign(formData, {
    studentName: '', studentId: '', type: '请假',
    startDate: today(), endDate: today(),
    startPeriod: 1, endPeriod: 1, course: '', reason: ''
  }, overrides, {
    studentName: selectedStudent.value.name,
    studentId: selectedStudent.value.id,
    className: selectedStudent.value.class
  })
  editorRef.value?.open()
}

// ---- P9 分析面板 ----
const panelKpis = computed(() => [
  { label: '请假人次', value: statOf('请假'), hint: '含时间段请假与单节请假' },
  { label: '缺勤人次', value: statOf('缺勤'), hint: '未请假未到课' },
  {
    label: '涉及学生',
    value: new Set((store.attendance || []).map(a => a.studentId || a.studentName).filter(Boolean)).size,
    hint: '去重后'
  }
])

const panelBars = computed(() => {
  const map = new Map()
  for (const a of store.attendance || []) {
    const cls = a.className || store.classOf(a.studentName) || '未分班'
    if (!map.has(cls)) map.set(cls, { label: cls, leave: 0, absent: 0 })
    const g = map.get(cls)
    if (recType(a) === '缺勤') g.absent++
    else g.leave++
  }
  return [...map.values()]
    .map(g => ({
      label: g.label,
      value: g.leave + g.absent,
      valueText: `${g.leave} / ${g.absent}`
    }))
    .sort((a, b) => (b.value || 0) - (a.value || 0))
    .slice(0, 12)
})

const panelBrief = computed(() => {
  const l = statOf('请假')
  const ab = statOf('缺勤')
  const late = statOf('迟到')
  return `${l + ab + late} 人次异常 · 请假 ${l} · 缺勤 ${ab} · 迟到 ${late}`
})

// ---- 列表 ----
/**
 * 筛选 + 倒序，**不截断**。
 *
 * 末尾那句 `.slice(0, 200)` 是把这页按"一个人"设计的遗留：300 人一学期的考勤
 * 记录轻松过千条，第 201 条往后**根本不显示**，而且界面上没有任何迹象 ——
 * 用户只会以为"后面的记录没登记上"。批次 3 换成下面的分页渲染，
 * 数据一条不少，只是不一次画出来。
 */
const filteredRecords = computed(() => {
  let list = [...(store.attendance || [])]
  if (selectedStudentId.value) list = list.filter(a => a.studentId === selectedStudentId.value)
  if (filterType.value) list = list.filter(a => recType(a) === filterType.value)
  if (filterClass.value) list = list.filter(a => (a.className || store.classOf(a.studentName)) === filterClass.value)
  return list.sort((a, b) => String(attStartDate(b)).localeCompare(String(attStartDate(a))))
})

function statOf(type) {
  return (store.attendance || []).filter(a =>
    recType(a) === type && (!selectedStudentId.value || a.studentId === selectedStudentId.value)
  ).length
}

// ---- 展示兼容（旧记录：date/status/notes；新记录：startDate/endDate/type/reason） ----
// "读哪个键"统一走 utils/attendanceFields.js —— 这套兼容以前只写在本页里，
// 别的读取方（预警规则、学生档案）各写各的，于是漂成两套 schema，
// 「连续缺勤」「本月出勤率」「缺勤次数」三处一起哑火。兜底文案（没填类型就显示
// 请假、没填节次就显示"全天"）留在这里，因为那是**展示**选择，不是数据语义。
function recType(r) { return attType(r) || '请假' }
function recStudent(r) {
  const name = r.studentName || ''
  const s = store.studentByName(name)
  const cls = r.className || s?.class || ''
  const gender = s?.gender || ''
  return [name, cls, gender].filter(Boolean).join(' · ')
}
function recCourse(r) { return r.course || '' }
function recReason(r) { return attReason(r) }
function recDateRange(r) {
  const s = attStartDate(r)
  const e = attEndDate(r)
  return s === e ? s : `${s} ~ ${e}`
}
function recPeriodRange(r) {
  const s = attStartPeriod(r)
  const e = attEndPeriod(r)
  if (!s) return '全天'
  return s === e ? `第${s}节` : `第${s}-${e}节`
}
function typeVariant(t) {
  if (t === '请假') return 'warning'
  if (t === '缺勤') return 'danger'
  if (t === '迟到') return 'info'
  return 'info'
}

function shiftWeek(n) {
  selectedDate.value = addDaysStr(selectedDate.value, n * 7)
}
function onStudentChange() {
  filterType.value = ''
  selectedLessons.value = []
}
</script>

<style scoped>
.attendance-view { max-width: var(--content-max-wide); margin: 0 auto; }

.attend-heat-card { margin-bottom: 16px; }
.attend-heat-grid {
  display: grid;
  grid-template-columns: 86px repeat(7, minmax(44px, 1fr));
  gap: 5px;
}
.attend-heat-corner,
.attend-heat-head,
.attend-heat-period {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  color: var(--text-3);
  font-size: 11.5px;
}
.attend-heat-corner { justify-content: flex-start; }
.attend-heat-cell {
  min-height: 34px;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: var(--card-2);
  color: var(--text-mute);
  font: inherit;
  cursor: pointer;
}
.attend-heat-cell.is-level-1 { background: var(--warn-soft); color: var(--warn-ink); }
.attend-heat-cell.is-level-2 { background: var(--danger-soft); color: var(--danger-ink); }
.attend-heat-cell.is-level-3 { background: var(--danger-line); color: var(--danger-ink); font-weight: 700; }
.attend-heat-cell:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.attend-heat-cell__count { font-variant-numeric: tabular-nums; }
.attend-heat-insight {
  margin: 10px 2px 0;
  color: var(--text-2);
  font-size: 12.5px;
}

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */
.week-nav { display: flex; align-items: center; gap: 4px; }

.attend-hint {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 10px 14px; margin-bottom: 12px;
  background: var(--accent-soft, rgba(107,138,255,0.06));
  border: 1px solid var(--accent-line, rgba(107,138,255,0.18));
  border-radius: var(--r-sm, 8px);
  font-size: 13px; color: var(--text-2);
}

.attend-stats { display: flex; align-items: baseline; gap: 24px; margin-bottom: 16px; }
.attend-stat { display: flex; align-items: baseline; gap: 6px; }
.attend-stat__value { font-size: 24px; font-weight: 700; }
.attend-stat__label { font-size: 13px; color: var(--text-3); }
.attend-stat--leave .attend-stat__value { color: var(--info-ink, #3d5f9c); }
.attend-stat--absent .attend-stat__value { color: var(--danger-ink, #b33431); }
.attend-stat--late .attend-stat__value { color: var(--warn-ink, #8a5d0a); }
.attend-stats__hint { margin-left: auto; font-size: 12px; color: var(--text-mute); }

/* 课表 */
.schedule-card__head { display: flex; justify-content: space-between; align-items: center; }
.schedule-card__week { font-size: 12px; color: var(--text-mute); font-weight: 400; }

.schedule-grid {
  display: grid;
  grid-template-columns: 90px repeat(7, 1fr);
  gap: 4px;
}
.schedule-cell {
  border-radius: var(--r-sm, 8px);
  padding: 8px 6px;
  font-size: 12px;
  min-height: 44px;
  box-sizing: border-box;
}
.schedule-cell--corner,
.schedule-cell--head {
  background: var(--card-2, #fafafa);
  color: var(--text-2);
  text-align: center;
  display: flex; align-items: center; justify-content: center;
  font-weight: 600;
}
.schedule-cell--head { flex-direction: column; line-height: 1.5; }
.schedule-cell__date { font-size: 11px; color: var(--text-mute); font-weight: 400; }

.schedule-cell--period {
  display: flex; flex-direction: column; justify-content: center;
  background: var(--card-2, #fafafa);
  color: var(--text-2);
  padding: 8px;
}
.schedule-cell__period-no { font-size: 12px; font-weight: 600; }
.schedule-cell__period-time { font-size: 11px; color: var(--text-mute); }

.schedule-cell--slot {
  border: 1px dashed var(--line, #e5e5e5);
  cursor: default;
  position: relative;
  transition: border-color var(--dur-fast, 0.2s), background var(--dur-fast, 0.2s);
}
.schedule-cell--occupied {
  border-style: solid;
  border-color: var(--accent-line, rgba(107,138,255,0.25));
  background: var(--accent-soft, rgba(107,138,255,0.05));
  cursor: pointer;
}
.schedule-cell--occupied:hover { background: var(--accent-soft); }
.schedule-cell--has-record { border-color: var(--danger-line, rgba(179,52,49,0.4)); }
.schedule-cell.is-heat-1 { background: var(--warn-soft); }
.schedule-cell.is-heat-2 { background: var(--danger-soft); }
.schedule-cell.is-heat-3 { background: var(--danger-line); }
.schedule-cell__heat {
  position: absolute;
  top: 4px;
  right: 4px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--danger-ink);
  color: var(--accent-contrast);
  font-size: 10px;
  line-height: 18px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.schedule-cell--selected {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--accent);
}

/* 批量操作条 */
.bulk-bar {
  display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
  margin-top: 12px; padding: 10px 14px;
  background: var(--accent-soft, rgba(107,138,255,0.08));
  border: 1px solid var(--accent-line, rgba(107,138,255,0.25));
  border-radius: var(--r-sm, 8px);
}
.bulk-bar__count { font-size: 13px; font-weight: 700; color: var(--accent-ink); }
.bulk-bar__courses { font-size: 12px; color: var(--text-2); }
.bulk-bar__actions { margin-left: auto; display: flex; gap: 8px; }
/* 「最后一厘米」4.1：说明独占一行，不挤按钮 */
.bulk-bar__hint { width: 100%; font-size: 12px; color: var(--text-3); }

.lesson { display: flex; flex-direction: column; gap: 2px; }
.lesson__name { font-size: 12px; font-weight: 600; color: var(--text-1); }
.lesson__meta { font-size: 11px; color: var(--text-mute); }
.lesson__record {
  position: absolute; top: 4px; right: 4px;
  padding: 1px 6px; border-radius: var(--r-pill, 999px);
  font-size: 11px; font-weight: 600;
}
.lesson__record--请假 { background: rgba(64, 158, 255, 0.14); color: var(--info-ink, #3d5f9c); }
.lesson__record--缺勤 { background: rgba(248, 113, 113, 0.16); color: var(--danger-ink, #b33431); }
.lesson__record--迟到 { background: rgba(250, 173, 20, 0.16); color: var(--warn-ink, #8a5d0a); }

.schedule-cell__empty { color: var(--text-mute); font-size: 14px; }

/* 班级考勤课表 */
.class-schedule-card { margin-bottom: 16px; }
.class-schedule-card__hint { margin-top: 10px; font-size: 12px; color: var(--text-mute); }
.lesson__records { display: flex; gap: 4px; margin-top: 4px; flex-wrap: wrap; }
.lesson__records .lesson__record { position: static; }
.lesson-att-list { display: flex; flex-direction: column; gap: 8px; }
.lesson-att-item { display: flex; align-items: flex-start; gap: 10px; padding: 8px 10px; border: 1px solid var(--line, #eee); border-radius: var(--r-sm, 8px); }
.lesson-att-item__info { flex: 1; min-width: 0; }
.lesson-att-item__name { font-size: 13px; font-weight: 600; color: var(--text-1); }
.lesson-att-item__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }

/* 记录列表 */
.att-records { display: flex; flex-direction: column; gap: 8px; }
.att-record {
  display: flex; align-items: flex-start; gap: 12px;
  padding: 12px 14px; border-radius: var(--r-sm, 8px);
  border: 1px solid var(--line, #eee);
}
.att-record:hover { background: var(--card-2, #fafafa); }
.att-record__info { flex: 1; min-width: 0; }
.att-record__student { font-size: 12px; font-weight: 600; color: var(--text-1); margin-bottom: 1px; }
.att-record__course { font-size: 14px; font-weight: 600; color: var(--text-1); }
.att-record__meta { font-size: 12px; color: var(--text-2); margin-top: 2px; }
.att-record__reason { font-size: 12px; color: var(--text-3); margin-top: 4px; }
/* 行操作（编辑/删除）hover 显现：记录行是高频浏览对象，操作按钮常显会
   分散注意力（P1 列表行操作收敛）。hover 行或键盘聚焦到按钮上时显现。 */
.att-record__actions {
  display: flex; gap: 4px; flex-shrink: 0;
  opacity: 0; transition: opacity .15s ease;
}
.att-record:hover .att-record__actions,
.att-record__actions:focus-within { opacity: 1; }

/* 「已到底」那一行。以前记录被悄悄砍到 200 条，界面上没有任何迹象；
   这行字是给「我明明记得还有更多」一个明确的答复。 */
.att-records__end {
  margin-top: 10px;
  text-align: center;
  font-size: 12px;
  color: var(--text-mute);
}

/* U-1：课表折叠 */
.attendance-schedule-collapse { margin-bottom: 12px; }
.attendance-schedule-collapse__title { font-weight: 600; color: var(--text-1); }
.attendance-schedule-collapse__hint { margin-left: 12px; font-size: 12px; color: var(--text-3); }
</style>
