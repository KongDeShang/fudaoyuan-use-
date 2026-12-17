/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="psych-view">
    <PageHeader title="心理摸排" />
    <ListToolbar>
      <template #filters>
        <el-radio-group v-if="!singleClass" v-model="ui.viewMode" size="small">
          <el-radio-button value="risk">风险分层</el-radio-button>
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="period">按时间节点</el-radio-button>
        </el-radio-group>
        <el-tag v-if="!ui.level1" size="small" effect="plain">{{ granularity === 'week' ? '摸排周期：按周' : '摸排周期：按月' }}</el-tag>
        <el-select v-if="canPickClass && !ui.level1" v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
        </el-select>
      </template>
      <template #actions>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增摸排
        </el-button>
      </template>
    </ListToolbar>

    <!-- P9：心理摸排分析面板（默认折叠） -->
    <DataPanel
      title="心理摸排分析"
      :brief="panelBrief"
      :kpis="panelKpis"
      :bars="panelBars"
      bar-legend="班级摸排覆盖率：已摸排人数 / 班级总人数"
    />

    <!-- Q-8：班委端只保留本班平铺（按学号），不提供视图切换与班级层级 -->
    <div v-if="singleClass" class="psych-flat">
      <HorizontalTimelineRail
        v-if="flatPeriods.length"
        :items="flatTimelineItems"
        :model-value="flatSelectedPeriod"
        aria-label="摸排时间节点"
        all-label="全部"
        @update:model-value="flatSelectedPeriod = $event"
      >
        <template #item="{ item }">
          <span class="timeline-rail__label">{{ item.label }}</span>
          <span class="timeline-rail__meta">已摸排 {{ item.count }} 人次</span>
        </template>
      </HorizontalTimelineRail>

      <div v-if="flatSelectedPeriod" class="psych-risk-board">
        <section v-for="column in flatStatusColumns" :key="column.key" class="psych-risk-col">
          <header class="psych-risk-col__head">
            <span>{{ column.label }}</span>
            <b>{{ column.records.length }}</b>
          </header>
          <div class="psych-risk-col__list">
            <StudentIdentityCard
              v-for="record in column.records"
              :key="record.id"
              variant="compact"
              :identity="{
                name: record.studentName,
                className: store.classOf(record.studentName),
                studentNo: store.studentByName(record.studentName)?.studentNo,
                gender: store.genderOf(record.studentName)
              }"
              :status-text="psychLevelLabel(record)"
              :status-tone="psychLevelVariant(record)"
              @open="openTimeline(record)"
            >
              <template #detail>{{ record.date }} · {{ record.mood || '晴' }}<template v-if="record.assessment"> · <SensitiveText :value="record.assessment" field="assessment" label="心理评估" module="psych" module-label="心理摸排" /></template></template>
            </StudentIdentityCard>
            <p v-if="!column.records.length" class="psych-risk-col__empty">暂无</p>
          </div>
        </section>
      </div>

      <template v-else>
        <StudentIdentityCard
          v-for="item in flatList"
          :key="item.record.id"
          variant="compact"
          :identity="{
            name: item.record.studentName,
            className: store.classOf(item.record.studentName),
            studentNo: item.student?.studentNo,
            gender: store.genderOf(item.record.studentName)
          }"
          :status-text="psychLevelLabel(item.record)"
          :status-tone="psychLevelVariant(item.record)"
          @open="openTimeline(item.record)"
        >
          <template #detail>{{ item.record.date }} · {{ item.record.mood || '晴' }}<template v-if="item.record.assessment"> · <SensitiveText :value="item.record.assessment" field="assessment" label="心理评估" module="psych" module-label="心理摸排" /></template></template>
        </StudentIdentityCard>
        <EmptyState v-if="!flatList.length" icon="Cherry" title="尚无摸排记录" description="新增一条心理摸排记录后会显示在这里" />
      </template>
    </div>

    <div v-else-if="ui.viewMode === 'risk'" class="psych-risk-board">
      <section v-for="column in riskColumns" :key="column.key" class="psych-risk-col">
        <header class="psych-risk-col__head">
          <span>{{ column.label }}</span>
          <b>{{ column.records.length }}</b>
        </header>
        <div class="psych-risk-col__list">
          <StudentIdentityCard
            v-for="record in column.records"
            :key="record.id"
            variant="compact"
            :identity="{
              name: record.studentName,
              className: store.classOf(record.studentName),
              studentNo: store.studentByName(record.studentName)?.studentNo,
              gender: store.genderOf(record.studentName)
            }"
            :status-text="psychLevelLabel(record)"
            :status-tone="psychLevelVariant(record)"
            @open="openTimeline(record)"
          >
            <template #detail>
              {{ record.date }} · {{ record.mood || '晴' }}<template v-if="record.assessment"> · <SensitiveText :value="record.assessment" field="assessment" label="心理评估" module="psych" module-label="心理摸排" /></template>
            </template>
          </StudentIdentityCard>
          <p v-if="!column.records.length" class="psych-risk-col__empty">暂无</p>
        </div>
      </section>
    </div>

    <!-- 一级卡片：按班级视图=班级卡片；按时间节点视图=节点卡片 -->
    <template v-else-if="!ui.level1">
      <div class="psych-period-bar">
        <span class="psych-period-bar__label">本期（{{ currentPeriodLabel }}）</span>
        <span class="psych-period-bar__done">已摸排 <b>{{ screenedCount }}</b> 人</span>
        <el-button link type="primary" @click="showPending = !showPending">
          待摸排 {{ pendingList.length }} 人
          <el-icon><ArrowDown v-if="!showPending" /><ArrowUp v-else /></el-icon>
        </el-button>
        <el-button link type="primary" @click="openAdd">＋ 补录本期摸排</el-button>
        <!-- 一次摸排的完整闭环：把本期待摸排的名单发出去 → 填完导回来 -->
        <el-button link type="primary" @click="exportRoster">导出待摸排名单</el-button>
        <el-button link type="primary" @click="importOpen = true">导入回收</el-button>
      </div>
      <div v-if="showPending && pendingList.length" class="psych-pending">
        <div class="psych-pending__tip">以下学生本期尚未摸排，点击卡片直接补录：</div>
        <div class="psych-student-grid">
          <StudentIdentityCard
            v-for="s in pendingList"
            :key="s.id"
            variant="compact"
            :identity="{
              name: s.name,
              className: s.class,
              studentNo: s.studentNo,
              gender: s.gender,
              photo: s.photo
            }"
            status-text="待摸排"
            status-tone="warning"
            @open="openAddFor(s.name)"
          />
        </div>
      </div>
      <ClassGrid class="psych-groups">
        <ClassCard
          v-for="g in groups"
          :key="g.key"
          v-activate
          v-bind="cardProps(g, ui.viewMode === 'class')"
          @click="ui.level1 = g.key"
        />
        <EmptyState v-if="!groups.length" icon="FirstAidKit" title="暂无心理摸排记录" description="点击右上角按钮新增摸排记录">
          <template #action><el-button type="primary" @click="openAdd">新增摸排</el-button></template>
        </EmptyState>
      </ClassGrid>
    </template>

    <!-- 二级卡片：按班级视图=班内时间节点；按时间节点视图=节点下班级 -->
    <template v-else-if="!ui.level2">
      <div class="sub-back">
        <el-button link @click="ui.level1 = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ level1Title }}</span>
        <ActiveFilterTag label="班级" :value="ui.level1 ? ui.filterClass : ''" @clear="ui.filterClass = ''" />
      </div>
      <ClassGrid class="psych-groups">
        <ClassCard
          v-for="g in groups2"
          :key="g.key"
          v-activate
          v-bind="cardProps(g, ui.viewMode === 'period')"
          @click="ui.level2 = g.key"
        />
        <EmptyState v-if="!groups2.length" icon="FirstAidKit" title="暂无摸排记录" description="该分组暂无心理摸排记录" />
      </ClassGrid>
    </template>

    <!-- 学生列表 -->
    <template v-else>
      <div class="sub-back">
        <el-button link @click="ui.level2 = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ level2Title }}</span>
        <ActiveFilterTag label="班级" :value="ui.filterClass" @clear="ui.filterClass = ''" />
      </div>
      <div v-if="studentList.length" class="psych-table-wrap">
        <BatchUpdateBar
          :count="selectedIds.length"
          :fields="batchFields"
          label="心理摸排记录"
          @submit="onBatchSubmit"
          @clear="recordTableRef?.clear()"
          @select-page="recordTableRef?.selectPage()"
          @select-all="recordTableRef?.selectFiltered()"
        />
        <RecordTable
          ref="recordTableRef"
          state-key="psych.records"
          v-model:selected="selectedIds"
          :records="studentList"
          :columns="tableColumns"
          :row-actions="rowActions"
          module="psych"
          module-label="心理摸排"
          :page-size="200"
          empty-text="该分组暂无学生摸排记录"
        >
          <template #col:studentName="{ row }">
            <AvatarChip :name="row.studentName || ''" :gender="store.genderOf(row.studentName)" size="small" />
          </template>
          <template #col:mood="{ row }">
            <span class="mood-badge" :class="`mood-badge--${row.mood || '晴'}`">{{ moodEmoji(row.mood) }} {{ row.mood || '晴' }}</span>
          </template>
          <template #col:riskLevel="{ row }">
            <StatusBadge :label="psychLevelLabel(row)" :variant="psychLevelVariant(row)" />
          </template>
          <template #col:source="{ row }">{{ psychSourceOf(row) }}</template>
        </RecordTable>
      </div>
      <div v-else class="psych-student-grid">
        <EmptyState v-if="!studentList.length" icon="FirstAidKit" title="暂无摸排记录" description="该分组暂无学生摸排记录" />
      </div>
    </template>

    <!-- 学生状态时间线抽屉 -->
    <el-drawer v-model="drawerOpen" :title="timelineTitle" size="440px" destroy-on-close>
      <div v-if="studentTimeline.length" class="psych-tl-list">
        <div v-for="r in studentTimeline" :key="r.id" class="psych-tl-card">
          <div class="psych-tl-top">
            <span class="mood-badge" :class="`mood-badge--${r.mood || '晴'}`">{{ moodEmoji(r.mood) }} {{ r.mood || '晴' }}</span>
            <StatusBadge :label="psychLevelLabel(r)" :variant="psychLevelVariant(r)" />
            <span class="psych-tl-date">{{ r.date }}</span>
          </div>
          <div v-if="r.scale" class="psych-tl-scale">{{ r.scale }} · 得分：{{ r.score ?? '-' }}</div>
          <div v-else class="psych-tl-scale">心情晴雨表周摸排</div>
          <div v-if="r.assessment" class="psych-tl-notes"><SensitiveText :value="r.assessment" field="assessment" label="心理评估" module="psych" module-label="心理摸排" /></div>
          <div v-if="r.intervention" class="psych-tl-notes"><SensitiveText :value="r.intervention" field="intervention" label="心理干预" module="psych" module-label="心理摸排" /></div>
          <div class="psych-tl-actions">
            <!-- 「这分数是学生自己填的、还是我记的」在复盘时是要紧的：
                 回收表上写着"高危"与谈完话记的"高危"，分量不一样 -->
            <span class="psych-tl-source">{{ psychSourceOf(r) }}</span>
            <el-button link size="small" @click="openEdit(r)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(r)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="FirstAidKit" title="暂无记录" description="该学生暂无心理摸排记录">
        <template #action><el-button type="primary" size="small" @click="openAdd">新增摸排</el-button></template>
      </EmptyState>
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑摸排' : '新增摸排'" :fields="formFields" :model-value="formData" @submit="onSubmit" />

    <!-- 导入回收：走的是全站那一个对话框（认列 → 预演 → 落库 → 可撤销），
         范围那一步先选「哪一期」，圈进来的只有这一期的老记录 -->
    <ImportDialog v-model="importOpen" collection="psych" />
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { groupCount } from '../utils/group'
import { useViewState } from '../utils/useViewState'
import { useWorkspaceClassSync, useWorkspaceCapabilities } from '../utils/workspaceContext'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { applyBatchUpdate } from '../utils/batchUpdate'
import { isPsychCrisis, isPsychWatch, psychLevelLabel, psychLevelVariant, psychSourceOf, PSYCH_SOURCE_SELF } from '../utils/psych'
import { PSYCH_RISK_LEVELS, PSYCH_MOODS } from '../utils/constants/status'
import { PSYCH_FOCUS_CATEGORIES } from '../utils/riskRadar'
import { PSYCH_SCALES } from '../utils/constants/dict'
import {
  currentPeriod, periodLabel, periodOf, pendingStudentsOf, psychGranularity, screenedNamesOf
} from '../utils/psychPeriod'
import { getSheet } from '../utils/dataSheets'
import { downloadSheetRoster } from '../utils/sheetDownload'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import SensitiveText from '../components/common/SensitiveText.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import ActiveFilterTag from '../components/data-display/ActiveFilterTag.vue'
import DataPanel from '../components/analysis/DataPanel.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import ImportDialog from '../components/import/ImportDialog.vue'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import StudentIdentityCard from '../components/student/StudentIdentityCard.vue'
import HorizontalTimelineRail from '../components/common/HorizontalTimelineRail.vue'
import RecordTable from '../components/table/RecordTable.vue'
import BatchUpdateBar from '../components/batch/BatchUpdateBar.vue'
import { classStats, EMPTY_STATS, classNameOf, classGroupSort } from '../utils/classList'

const store = useAppStore()

// 视图状态走共享存储（模块 B）：跨「按班级/按时间节点」双视图一致、切页回来不丢。
// 一律用 ui.xxx（reactive 属性），不要解构成普通变量。drawerOpen / showPending 是临时 UI 态，保持本地。
const ui = useViewState('psych', { viewMode: 'risk', filterClass: '', level1: '', level2: '', studentFocus: null })
const { canPickClass } = useWorkspaceClassSync(ui)
const { singleClass } = useWorkspaceCapabilities()
const scopedStudents = computed(() => {
  if (!ui.filterClass) return [...(store.students || [])]
  return (store.students || []).filter(s => String(s.class || '') === ui.filterClass)
})

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openAddFor, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'psych',
  idPrefix: 'psych',
  subject: '心理记录',
  describe: (r) => r.studentName,
  defaults: () => ({
    studentName: '', mood: '晴', scale: '', score: 0, riskLevel: '正常',
    date: today(), assessment: '', intervention: '', followUp: false, relieved: false, notes: '',
    // 这一页上录的算「本人录入」（导入回收的那条由 utils/dataSheets.js 的
    // normalizePsych 写成「导入回收」）。编辑一条回收来的记录时，defaults 里
    // 有这一栏，useCrud 才会把它**原样带回去** —— 表单里没有它，但
    // EditorModal 提交的是整份 formData，所以来源不会被编辑动作悄悄改掉。
    source: PSYCH_SOURCE_SELF
  })
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'mood', label: '心情', type: 'select', options: PSYCH_MOODS },
  // 空串在最前：量表可以不填（摸排不一定带量表），留空是合法值，不是"没选"
  { key: 'scale', label: '量表', type: 'select', options: ['', ...PSYCH_SCALES] },
  { key: 'score', label: '得分', type: 'number' },
  { key: 'riskLevel', label: '风险等级', type: 'select', options: PSYCH_RISK_LEVELS },
  { key: 'date', label: '摸排日期', type: 'date' },
  { key: 'assessment', label: '评估', type: 'textarea', rows: 2, placeholder: '评估结果' },
  { key: 'intervention', label: '干预措施', type: 'textarea', rows: 2 },
  { key: 'followUp', label: '需跟进', type: 'switch' },
  // 「已缓解」原先只有档案抽屉里有，栏目页没有 —— 而全项目的危机口径都按它算
  // （utils/psych.js 的 isCrisis：relieved === true 就不再计入危机；档案页的
  // 心理标签也据此加"已缓解"）。页面录入的摸排因此永远无法标记缓解，
  // 一条已经稳定下来的高危记录会一直挂在危机人数里。
  { key: 'relieved', label: '已缓解', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const tableColumns = [
  { key: 'studentName', label: '学生', minWidth: 150 },
  { key: 'mood', label: '心情', width: 120 },
  { key: 'riskLevel', label: '风险等级', width: 120, sortable: true },
  { key: 'date', label: '摸排日期', width: 120, sortable: true },
  { key: 'scale', label: '量表', minWidth: 140 },
  { key: 'score', label: '得分', width: 90, align: 'right', sortable: true },
  { key: 'source', label: '来源', width: 110 }
]
const rowActions = [
  { key: 'timeline', label: '时间线', handler: row => openTimeline(row) },
  { key: 'edit', label: '编辑', handler: row => openEdit(row) },
  { key: 'delete', label: '删除', type: 'danger', handler: row => confirmDelete(row) }
]

const recordTableRef = ref(null)
const selectedIds = ref([])
const batchFields = formFields.filter(f => f.key !== 'studentName' && f.type !== 'switch')
const fieldLabelOf = (key) => (formFields.find(f => f.key === key) || {}).label || key

function onBatchSubmit({ patch }) {
  let r
  try {
    r = applyBatchUpdate(store, {
      collection: 'psych', ids: selectedIds.value, patch,
      label: '心理摸排', fieldLabel: fieldLabelOf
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
    `已修改 ${r.updated} 条心理摸排记录` +
    (r.missing ? `，另有 ${r.missing} 条已不存在` : '') +
    '，可在「操作日志」里整体撤销'
  )
  recordTableRef.value?.clear()
}

// 双视图 + 四级钻取；摸排周期为全局设置（设置页设置，按月/按周）
//
// 「哪一期」「这一期谁摸过了」的算法**不在这页里**：批次 4c 给这一页加了
// 「导出待摸排名单 / 导入回收」，而导入那边圈范围用的是同一套口径。原先页内的
// `periodOf` / `periodLabel` 是一份私有副本，导入再抄一份的话，页面上算作本期、
// 导入时算作别期 —— 同一份数据两个答案。现在统一走 utils/psychPeriod.js。
const granularity = computed(() => psychGranularity(store.settings))
const drawerOpen = ref(false)
// 本期摸排进度（按设置的周期）
const showPending = ref(false)
const importOpen = ref(false)
const currentPeriodKey = computed(() => currentPeriod(store.settings))
const currentPeriodLabel = computed(() => periodLabel(currentPeriodKey.value, granularity.value))
const screenedNames = computed(() => {
  const visible = new Set(scopedStudents.value.map(s => s.name))
  return new Set([...screenedNamesOf(store.psych, currentPeriodKey.value, granularity.value)]
    .filter(name => visible.has(name)))
})
const screenedCount = computed(() => screenedNames.value.size)

// ---- P9 分析面板 ----
/**
 * 「L1 心理关注」人数（审计 M19）。
 *
 * ⚠️ 原先读的是 `s.focusLevel` / `s.attention` / `s.focusCategory` / `s.category`
 * —— 学生档案上**根本没有这些键**（`normalize/student.js` 的已知键表里没有，
 * 未知键一律进 `customFields`），所以这个 KPI **恒为 0**：一个看起来一直在正常
 * 工作的统计，谁也看不出它永远是零（0 人"当前没有需要重点关注的"听上去完全合理）。
 *
 * 关注等级与类别的真实来源是**关注名单** `store.focus`（`alertRules.js` 的
 * `focusLevel`/`focusCategory`、`riskRadar.js` 的评分都从那里取）。
 * 这里与它们同源：等级 L1、类别取 `PSYCH_FOCUS_CATEGORIES`（唯一一份名单），
 * 按学生去重（一个人多条关注记录只算 1 人），且只数仍在名册里的学生。
 */
const l1PsychCount = computed(() => {
  const ids = new Set()
  const names = new Set()
  for (const f of store.focus || []) {
    if (f.level !== 'L1') continue
    if (!PSYCH_FOCUS_CATEGORIES.includes(f.category)) continue
    if (f.studentId) ids.add(f.studentId)
    if (f.studentName || f.student_name) names.add(f.studentName || f.student_name)
  }
  if (!ids.size && !names.size) return 0
  return scopedStudents.value.filter(s =>
    (s.id && ids.has(s.id)) || (s.name && names.has(s.name))
  ).length
})

const panelKpis = computed(() => [
  { label: '本期已摸排', value: screenedCount.value, hint: `${currentPeriodLabel.value}` },
  { label: '待摸排', value: pendingList.value.length, hint: '本期未填写晴雨表' },
  { label: 'L1 心理关注', value: l1PsychCount.value, hint: '重点学生（心理类）' }
])

const panelBars = computed(() => {
  if (singleClass) return []
  const map = new Map()
  for (const s of store.students || []) {
    const cls = s.class || '未分班'
    if (!map.has(cls)) map.set(cls, { label: cls, total: 0, done: 0 })
    map.get(cls).total++
  }
  for (const r of store.psych || []) {
    const s = store.studentByName(r.studentName)
    const cls = s?.class || '未分班'
    if (map.has(cls)) map.get(cls).done++
  }
  return [...map.values()]
    .map(g => ({
      label: g.label,
      value: g.total ? Math.round(g.done / g.total * 100) : 0,
      valueText: `${g.done}/${g.total}`
    }))
    .sort((a, b) => (b.value || 0) - (a.value || 0))
    .slice(0, 12)
})

const panelBrief = computed(() => {
  const total = scopedStudents.value.length
  const pct = total ? Math.round(screenedCount.value / total * 100) : 0
  return `本期摸排 ${screenedCount.value}/${total} 人（${pct}%）`
})
// 待摸排名单：与「导出待摸排名单」导出的那份**同一个人群**（都走 psychPeriod.js
// 的 pendingStudentsOf）—— 页头写 40 人、导出来 41 行这种事不发生。
const pendingList = computed(() => pendingStudentsOf(
  scopedStudents.value, store.psych, currentPeriodKey.value, granularity.value
))

// 预填新增统一走 useCrud 的 openAddFor（它按 defaults 重置、再覆盖姓名）。
// 原先这里手写了一份 Object.assign 副本，漏掉了 relieved —— 上一条编辑留下的
// 「已缓解」会残留到新记录上，而全项目按 relieved 排除危机，于是新摸排被静默
// 排除、首页危机人数少算。删掉副本，从根上不再有"漏一个字段"的机会。

// 切视图只重置「视角」（钻到哪一层），不动 filterClass：
// 班级筛选在两种视图下都成立（先收窄再分组），换了视图它还是有意义的条件，
// 清掉反而会让用户以为自己没筛过。它在下拉里一直看得见（见页头）。
watch(() => ui.viewMode, () => { ui.level1 = ''; ui.level2 = ''; ui.studentFocus = null })

/**
 * 「导出待摸排名单」：本期还没交的学生，学号/姓名/班级/日期预填好，
 * 发下去给班干部填 —— 填完再从「导入回收」导回来。
 *
 * 名单怎么算是**声明的活**（dataSheets 里的 roster.payload），这里只把"本期"
 * 递进去。页头那个「待摸排 N 人」与这份名单因此必然是同一批人。
 */
const rosterSheet = computed(() => getSheet('psych'))

function exportRoster() {
  if (!pendingList.value.length) {
    ElMessage.info('本期学生都摸排过了，没有要发出去的名单')
    return
  }
  if (downloadSheetRoster(rosterSheet.value, store, { period: currentPeriodKey.value })) {
    ElMessage.success(`已导出待摸排名单（${pendingList.value.length} 人）`)
  }
}

const scopedRecords = computed(() => {
  let list = [...store.psych]
  if (ui.filterClass) list = list.filter(p => store.classOf(p.studentName) === ui.filterClass)
  return list
})

// Q-8：班委端本班平铺——每人一条最新记录，按学号升序（无学号垫底）。
const flatList = computed(() => {
  const latest = new Map()
  for (const record of scopedRecords.value) {
    const key = record.studentId || record.studentName
    const prev = latest.get(key)
    if (!prev || String(record.date || '') > String(prev.date || '')) latest.set(key, record)
  }
  return [...latest.values()]
    .map(record => ({ record, student: store.studentByName(record.studentName) }))
    .sort((a, b) => String(a.student?.studentNo || 'zzzz').localeCompare(String(b.student?.studentNo || 'zzzz'), 'zh-Hans-CN', { numeric: true }))
})

const flatSelectedPeriod = ref('')
const flatPeriodInitialized = ref(false)
const flatPeriods = computed(() => {
  const map = new Map()
  for (const record of scopedRecords.value) {
    const key = periodOf(record.date, granularity.value)
    if (!key) continue
    const prev = map.get(key) || { key, label: periodLabel(key, granularity.value), count: 0 }
    prev.count += 1
    map.set(key, prev)
  }
  return [...map.values()].sort((a, b) => String(b.key).localeCompare(String(a.key)))
})
const flatTimelineItems = computed(() => flatPeriods.value.map(period => ({
  key: period.key,
  label: period.label,
  count: period.count
})))
watch(flatPeriods, (periods) => {
  if (!periods.length) {
    flatSelectedPeriod.value = ''
    flatPeriodInitialized.value = false
    return
  }
  const keys = new Set(periods.map(period => period.key))
  if (!flatPeriodInitialized.value) {
    flatSelectedPeriod.value = periods[0].key
    flatPeriodInitialized.value = true
    return
  }
  if (flatSelectedPeriod.value && !keys.has(flatSelectedPeriod.value)) {
    flatSelectedPeriod.value = periods[0].key
  }
}, { immediate: true })

function buildStatusColumns(records, labels = ['高危', '观察', '一般']) {
  const latest = new Map()
  for (const record of records) {
    const key = record.studentId || record.studentName
    const prev = latest.get(key)
    if (!prev || String(record.date || '') > String(prev.date || '')) latest.set(key, record)
  }
  const columns = [
    { key: 'high', label: labels[0], records: [] },
    { key: 'watch', label: labels[1], records: [] },
    { key: 'normal', label: labels[2], records: [] }
  ]
  for (const record of latest.values()) {
    if (isPsychCrisis(record)) columns[0].records.push(record)
    else if (isPsychWatch(record)) columns[1].records.push(record)
    else columns[2].records.push(record)
  }
  for (const col of columns) {
    col.records.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  }
  return columns
}

const riskColumns = computed(() => buildStatusColumns(scopedRecords.value))
const flatStatusColumns = computed(() => {
  const records = flatSelectedPeriod.value
    ? scopedRecords.value.filter(r => periodOf(r.date, granularity.value) === flatSelectedPeriod.value)
    : scopedRecords.value
  return buildStatusColumns(records, ['高危', '关注', '正常'])
})

// 一级卡片
const groups = computed(() => {
  const byClass = ui.viewMode === 'class'
  return groupCount(
    scopedRecords.value,
    byClass ? (r) => classNameOf(store, r.studentName) : (r) => periodOf(r.date, granularity.value),
    {
      labelOf: (key) => (byClass ? key : periodLabel(key, granularity.value)),
      // 按班级：班名自然序（「未分班」垫底）；按时间：节点从近到远
      sort: byClass
        ? classGroupSort
        : (a, b) => String(b.key).localeCompare(String(a.key)),
      // 没有日期的记录进不了任何时间节点
      skipEmptyKey: true
    }
  )
})

const level1Title = computed(() => {
  if (!ui.level1) return ''
  return ui.viewMode === 'class'
    ? `${ui.level1} · ${granularity.value === 'month' ? '按月' : '按周'}节点`
    : `${periodLabel(ui.level1, granularity.value)} · 班级`
})

// 二级卡片
const groups2 = computed(() => {
  if (!ui.level1) return []
  if (ui.viewMode === 'class') {
    // 选中的班级下，再按时间节点分
    const records = scopedRecords.value.filter(r => classNameOf(store, r.studentName) === ui.level1)
    return groupCount(records, (r) => periodOf(r.date, granularity.value), {
      labelOf: (key) => periodLabel(key, granularity.value),
      sort: (a, b) => String(b.key).localeCompare(String(a.key)),
      skipEmptyKey: true
    })
  }
  // 选中的时间节点下，再按班级分
  const records = scopedRecords.value.filter(r => periodOf(r.date, granularity.value) === ui.level1)
  return groupCount(records, (r) => classNameOf(store, r.studentName), { sort: classGroupSort })
})

/**
 * 卡片的入参。
 *
 * 「这一层是按班级分的吗」由调用方判断（一级看 viewMode，二级正好相反），
 * 因为分组键是班名时才有班级级的数字可言：人数 / 男女 / 重点关注来自学生
 * 档案（`classStats`），而这一层自己的数（摸排 N 人次）走 chips。
 * 按时间节点分的那一层只是一张「有几个数」的小卡片，硬塞班级数字是错的。
 *
 * 这些卡片原先每页各画一份（`.psych-group-card` 等八个页面八份样式），
 * 统一到 ClassCard 之后，圆角 / 列宽 / hover 只有一个来源。
 */
const classStatsMap = computed(() => classStats(store))
function cardProps(g, isClass) {
  if (!isClass) return { name: g.label, count: g.count, countLabel: '人次', variant: 'group' }
  const st = classStatsMap.value.get(g.key) || EMPTY_STATS
  return {
    name: g.key,
    count: st.total,
    countLabel: '人',
    statusText: `摸排 ${g.count} 人次`,
    statusTone: 'info'
  }
}

const level2Title = computed(() => {
  if (!ui.level1 || !ui.level2) return ''
  if (ui.viewMode === 'class') {
    return `${ui.level1} · ${periodLabel(ui.level2, granularity.value)} · 学生摸排`
  }
  return `${periodLabel(ui.level1, granularity.value)} · ${ui.level2} · 学生摸排`
})

// 学生列表
const studentList = computed(() => {
  if (!ui.level1 || !ui.level2) return []
  let list = scopedRecords.value
  if (ui.viewMode === 'class') {
    list = list.filter(r => classNameOf(store, r.studentName) === ui.level1
      && periodOf(r.date, granularity.value) === ui.level2)
  } else {
    list = list.filter(r => periodOf(r.date, granularity.value) === ui.level1
      && classNameOf(store, r.studentName) === ui.level2)
  }
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// 学生时间线（抽屉）
const timelineTitle = computed(() => ui.studentFocus ? `${ui.studentFocus.name} · 心情晴雨表时间线` : '')
const studentTimeline = computed(() => {
  if (!ui.studentFocus) return []
  return [...store.psych]
    .filter(r => r.studentName === ui.studentFocus.name)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
})

function openTimeline(rec) {
  ui.studentFocus = { id: rec.id, name: rec.studentName }
  drawerOpen.value = true
}

// 心情晴雨表
const MOOD_MAP = { '晴': '😊', '多云': '😐', '阴': '😔', '雨': '😢' }
function moodEmoji(mood) { return MOOD_MAP[mood] || '😊' }

// 风险等级的文字与色档统一走 utils/psych.js（psychLevelLabel / psychLevelVariant）：
// 本页以前只读 rec.riskLevel，导入旧备份（写的是 level:'危机'）后每条都显示
// 「正常」，而首页 KPI 却算它危机 —— 两页互相打脸。判定已提到共用模块。
</script>

<style scoped>
.psych-view { max-width: var(--content-max-wide); margin: 0 auto; }

.psych-risk-board {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}
.psych-risk-col {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card-2);
}
.psych-risk-col__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px 10px;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
}
.psych-risk-col__head b {
  color: var(--text-1);
  font-variant-numeric: tabular-nums;
}
.psych-risk-col__list { display: grid; gap: 8px; }
.psych-risk-col__empty {
  margin: 4px;
  color: var(--text-mute);
  font-size: 12.5px;
}

/* 本期摸排进度条 */
.psych-period-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  background: var(--card, #fff);
  border: 1px solid var(--line-2);
  border-radius: 12px;
  padding: 10px 14px;
  margin-bottom: 12px;
  font-size: 13px;
  color: var(--text-2);
}
.psych-period-bar__label { font-weight: 600; color: var(--text-1); }
.psych-period-bar__done b { color: var(--accent, #3a7afe); font-size: 15px; }
.psych-pending { margin-bottom: 12px; }
.psych-pending__tip { font-size: 12px; color: var(--text-3); margin-bottom: 8px; }
.pending-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--warn-soft);
  color: var(--warn-ink);
  white-space: nowrap;
}

/* .psych-groups（分组卡片栅格）与 .psych-group-card 于 2026-10-07 删除：
   换成共享的 ClassGrid + ClassCard（本页此前那份与其他七页逐字相同）。
   `class="psych-groups"` 仍留在 <ClassGrid> 上，只是给这一层一个可寻址的名字。 */

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* 学生卡片 */
.psych-student-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 248px));
  gap: 12px;
  justify-content: start;
}

/* 心情晴雨表徽章 */
.mood-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}
.mood-badge--晴 { background: var(--ok-soft); color: var(--success-ink); }
.mood-badge--多云 { background: var(--warn-soft); color: var(--warn-ink); }
.mood-badge--阴 { background: var(--line-2); color: var(--text-3); }
.mood-badge--雨 { background: var(--info-soft); color: var(--info-ink); }

/* 学生时间线 */
.psych-tl-list { display: flex; flex-direction: column; gap: 10px; }
.psych-tl-card {
  border: 1px solid var(--line-2);
  border-radius: 12px;
  padding: 12px 14px;
  background: var(--card, #fff);
}
.psych-tl-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.psych-tl-date { margin-left: auto; font-size: 12px; color: var(--text-mute); }
.psych-tl-scale { font-size: 13px; color: var(--text-2); margin-top: 6px; }
.psych-tl-notes { font-size: 12px; color: var(--text-3); margin-top: 3px; }
.psych-tl-actions { display: flex; align-items: center; gap: 4px; margin-top: 6px; }
/* 来源推到最左，编辑/删除两个按钮留在右边：一行里先看清"这条是怎么来的" */
.psych-tl-source { margin-right: auto; font-size: 12px; color: var(--text-mute); }

@media (max-width: 900px) {
  .psych-risk-board { grid-template-columns: 1fr; }
}
</style>
