/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="talks-view">
    <PageHeader title="谈心谈话" />
    <ListToolbar>
      <template #search>
        <SearchBox v-model="ui.searchQuery" placeholder="搜索学生/主题/内容…" style="width: 100%" />
      </template>
      <template #filters>
        <FilterBar :chips="talkFilterChips" :summary="talkFilterSummary" @remove="removeTalkFilter" @clear="clearFilters">
        <el-popover v-model:visible="filterOpen" placement="bottom-end" :width="320" trigger="click">
          <template #reference>
            <el-button>
              筛选<span v-if="filterCount" class="filter-count">{{ filterCount }}</span>
            </el-button>
          </template>
          <div class="talk-filter-pop">
            <label class="talk-filter-pop__label">班级</label>
            <el-select v-if="canPickClass" v-model="ui.filterClass" placeholder="全部班级" clearable size="small" style="width: 100%">
              <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
            </el-select>
            <label class="talk-filter-pop__label">谈话方式</label>
            <el-select v-model="ui.filterWay" placeholder="全部方式" clearable size="small" style="width: 100%">
              <el-option v-for="w in TALK_WAYS" :key="w" :label="w" :value="w" />
            </el-select>
            <label class="talk-filter-pop__label">谈心日期</label>
            <el-date-picker
              v-model="dateRange"
              type="daterange"
              range-separator="至"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              value-format="YYYY-MM-DD"
              :shortcuts="rangeShortcuts()"
              size="small"
              style="width: 100%"
              aria-label="谈心日期区间"
            />
            <div class="talk-filter-pop__foot">
              <el-button link size="small" :disabled="!hasFilter" @click="clearFilters">清除筛选</el-button>
            </div>
          </div>
        </el-popover>
          <template #presets>
            <FilterPresets scope="talks" :ui="ui" :keys="['filterClass', 'filterWay', 'searchQuery']" />
          </template>
        </FilterBar>
      </template>
      <template #actions>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增谈话
        </el-button>
        <ImportAction collection="talks" @done="onImported" />
        <ExportMenu :items="talkExportItems" @command="onHeaderMore" />
      </template>
    </ListToolbar>

    <!-- P9：谈话分析面板（默认折叠） -->
    <DataPanel
      title="谈话数据分析"
      :brief="panelBrief"
      :kpis="panelKpis"
      :bars="panelBars"
      :bar-legend="singleClass
        ? '本班时间趋势：条长=谈话人次，数值=人次 / 覆盖学生数'
        : '班级对比：条长=谈话人次，数值=人次 / 覆盖学生数'"
    />

    <!-- P11：批量登记谈话（多选学生 → 同一次谈话内容） -->
    <BatchBar
      :student-options="batchStudents"
      :fields="batchFields"
      title="批量登记谈话"
      @submit="onBatchSubmit"
    />

    <!-- 统计：口径与下面的班级卡片、钻取完全一致（都读 filteredTalks），
         所以筛选一变这几个数就跟着变（D：不再挂「已按筛选统计」标识）。 -->
    <div class="talk-stats">
      <div class="talk-stat">
        <span class="talk-stat__value">{{ stat.total }}</span>
        <span class="talk-stat__label">总记录</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value">{{ stat.month }}</span>
        <span class="talk-stat__label">本月</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value text-warn">{{ stat.followUp }}</span>
        <span class="talk-stat__label">待回访</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value text-danger">{{ stat.overdue }}</span>
        <span class="talk-stat__label">回访逾期</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value">{{ stat.students }}</span>
        <span class="talk-stat__label">覆盖学生</span>
      </div>
    </div>

    <!-- 按班级浏览：放在优先跟进上方，压成一行横向班级条；
         不再铺一屏大卡片，优先跟进的人始终在首屏可见。 -->
    <section v-if="classGroups.length" class="talk-class-strip" aria-label="按班级浏览">
      <div class="talk-class-strip__head">
        <span class="talk-class-strip__title">按班级浏览</span>
        <span class="talk-class-strip__hint">点班级查看该班学生</span>
      </div>
      <div class="talk-class-strip__list">
        <button
          v-for="g in classGroups"
          :key="g.className"
          class="talk-class-chip"
          :class="{ 'is-active': ui.filterClass === g.className }"
          type="button"
          @click="openClass(g.className)"
        >
          <span class="talk-class-chip__name">{{ g.className }}</span>
          <span class="talk-class-chip__meta">{{ g.students.length }} 人 · {{ g.records.length }} 次</span>
        </button>
      </div>
    </section>
    <!-- 两种"空"分开说：一条都没有，与"筛掉了"。上面那排统计与 StatScopeTag 也
         都归零了，三个信号说的是同一件事，文案不能反而说成"暂无谈话记录"——
         那会让人以为记录没了（或者又去新增一条重复的）。 -->
    <EmptyState
      v-else
      icon="ChatDotRound"
      :title="hasFilter ? '没有符合筛选条件的谈话记录' : '暂无谈话记录'"
      :description="hasFilter ? '清掉筛选条件，或换个日期区间看看' : '点击上方按钮新增谈话记录'"
      :guide="hasFilter ? [] : ['谈话记录支持从「学生档案」导入历史数据', '也可以点下面的按钮手动新增第一条', '记录会自动算入学生的近期动态与预警']"
    >
      <template #action>
        <el-button v-if="hasFilter" @click="clearFilters">清除筛选</el-button>
        <el-button type="primary" @click="openAdd">新增谈话</el-button>
      </template>
    </EmptyState>

    <section v-if="followupRows.length" class="talk-followup-board">
      <div class="talk-followup-board__head">
        <div>
          <h2>优先跟进</h2>
          <p>按学生聚合最近谈话，先看逾期与待回访。</p>
        </div>
        <span>{{ followupRows.length }} 名学生</span>
      </div>
      <div class="talk-followup-grid">
        <StudentIdentityCard
          v-for="row in followupRows"
          :key="row.studentName"
          variant="compact"
          :identity="{
            name: row.studentName,
            className: store.classOf(row.studentName),
            studentNo: store.studentByName(row.studentName)?.studentNo,
            gender: store.genderOf(row.studentName)
          }"
          :status-text="row.statusText"
          :status-tone="row.statusTone"
          @open="openStudent(row.studentName)"
        >
          <template #detail>
            最近谈话 {{ row.latest.date }} · {{ row.latest.topic || row.latest.content || '未填主题' }} · 共 {{ row.count }} 次
          </template>
        </StudentIdentityCard>
      </div>
    </section>

    <!-- 班级抽屉：学生列表 -->
    <el-drawer v-model="classDrawer" :title="classDrawerName" size="420px">
      <div v-if="classStudents.length" class="talk-student-list">
        <div
          v-for="s in classStudents"
          :key="s.studentName"
          class="talk-student"
          :class="{ 'talk-student--hit': s.hit }"
          v-activate @click="openStudent(s.studentName)"
        >
          <AvatarChip :name="s.studentName" size="small" />
          <div class="talk-student__info">
            <div class="talk-student__meta">谈话 {{ s.count }} 次 · 最近 {{ s.lastDate }}</div>
          </div>
          <el-icon class="talk-student__arrow"><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-else icon="ChatDotRound" title="该班暂无谈话记录" description="点击「新增谈话」录入" />
    </el-drawer>

    <!-- 学生抽屉：谈话时间线 -->
    <el-drawer v-model="studentDrawer" size="540px">
      <template #header>
        <div class="talk-student-drawer-head">
          <AvatarChip :name="studentDrawerName" size="small" />
          <div class="talk-student-drawer-head__info">
            <div class="talk-student-drawer-head__meta">共谈话 {{ studentTalks.length }} 次</div>
          </div>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">
            <el-icon><Plus /></el-icon> 新增谈话
          </el-button>
        </div>
      </template>
      <div v-if="studentTalks.length" class="talk-timeline">
        <el-timeline>
          <el-timeline-item
            v-for="talk in studentTalks"
            :key="talk.id"
            :timestamp="talk.date"
            placement="top"
            :type="tlType(talk)"
          >
            <div class="tl-card" :class="{ 'tl-card--overdue': isFollowUpOverdue(talk) }">
              <div class="tl-card__head">
                <StatusBadge :label="talk.way || '面谈'" variant="info" size="small" />
                <el-tag v-if="talk.followUp && !talk.followUpDone" type="warning" size="small" effect="plain">
                  <el-icon><Bell /></el-icon> 待回访
                </el-tag>
                <el-tag v-if="isFollowUpOverdue(talk)" type="danger" size="small" effect="dark">
                  逾期 {{ followUpOverdueDays(talk) }} 天
                </el-tag>
                <el-tag v-if="talk.followUpDone" type="success" size="small" effect="plain">已回访</el-tag>
                <span class="tl-card__topic">{{ talk.topic || '未填写主题' }}</span>
                <div class="tl-card__actions">
                  <el-button v-if="talk.followUp && !talk.followUpDone" link size="small" type="success" @click="markFollowUpDone(talk)">完成回访</el-button>
                  <el-button link size="small" @click="openEdit(talk)">编辑</el-button>
                  <RowMore label="更多谈话操作" @command="(cmd) => onTalkMore(cmd, talk)">
                    <el-dropdown-item command="delete">删除记录</el-dropdown-item>
                  </RowMore>
                </div>
              </div>
              <div v-if="talk.content" class="tl-card__content">{{ talk.content }}</div>
              <div v-if="talk.assessment" class="tl-card__assessment"><strong>研判：</strong>{{ talk.assessment }}</div>
              <div v-if="talk.followUpDate" class="tl-card__follow">
                回访日期：{{ talk.followUpDate }}<template v-if="talk.followUpDone">（{{ talk.followUpDoneDate || '已回访' }}）</template>
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="ChatDotRound" title="该生暂无谈话记录" description="点击上方按钮新增谈话">
        <template #action>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">新增谈话</el-button>
        </template>
      </EmptyState>
    </el-drawer>

    <!-- 编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑谈话' : '新增谈话'"
      :fields="formFields"
      :model-value="formData"
      width="600px"
      draft-key="talks"
      template-key="talks"
      :is-edit="!!editingId"
      @submit="onSubmit"
    >
      <template #footer="{ hasDraft: fd, clearDraft: cd, saving: sv }">
        <span v-if="fd && !editingId" class="draft-tip">
          <el-icon><Notebook /></el-icon>
          有未保存草稿
          <el-button link size="small" @click="cd">清除</el-button>
        </span>
        <el-button :disabled="sv" @click="closeEditor">取消</el-button>
        <el-button type="primary" :loading="sv" @click="submitEditor">
          {{ editingId ? '保存修改' : '保存' }}
        </el-button>
      </template>
    </EditorModal>
  </div>
</template>

<script setup>
defineOptions({ name: 'Talks' })
import { ref, computed, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { ElMessage } from 'element-plus'
import { confirmDanger } from '../utils/confirmDanger'
import { normalizeTalk } from '../utils/normalize'
import { useViewState } from '../utils/useViewState'
import { useWorkspaceClassSync } from '../utils/workspaceContext'
import { uid, today, toDateStr } from '../utils/dates'
import { useGroupDrill } from '../utils/useGroupDrill'
import { rangeShortcuts } from '../utils/dateShortcuts'
import { TALK_WAYS } from '../utils/constants/status'
import { exportCSV } from '../utils/exportSheets'
import { confirmExport } from '../utils/exportGuard'
import { buildTalkExport, talkExportSummary } from '../utils/talksExport'
import { pinyinMatch } from '../utils/pinyin'
import { applyBatchEntry, batchStudentOptions } from '../utils/batchEntry'
import { getMutationService } from '../stores/mutation'
import { talkStats, isFollowUpOverdue, followUpOverdueDays } from '../utils/talksStats'
import SearchBox from '../components/input/SearchBox.vue'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import DataPanel from '../components/analysis/DataPanel.vue'
import BatchBar from '../components/batch/BatchBar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import ImportAction from '../components/common/ImportAction.vue'
import FilterBar from '../components/common/FilterBar.vue'
import FilterPresets from '../components/common/FilterPresets.vue'
import ExportMenu from '../components/common/ExportMenu.vue'
import RowMore from '../components/common/RowMore.vue'
import StudentIdentityCard from '../components/student/StudentIdentityCard.vue'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'

const store = useAppStore()
const mutation = getMutationService(store)
const route = useRoute()
const router = useRouter()

function onImported() {
  // store 已是响应式的，导入完成后统计与列表会自己刷新。
}

function downloadTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.talks)) ElMessage.success('模板已下载')
}

// 筛选状态走共享存储（模块 E）：切页回来筛选不丢。一律用 ui.xxx（reactive 属性）。
const ui = useViewState('talks', { filterClass: '', searchQuery: '', filterWay: '' })
const { canPickClass, singleClass } = useWorkspaceClassSync(ui)

// 命令面板带关键词跳转：读一次 q 初始化搜索词，消费完清掉，避免刷新后一直锁着筛选
watch(() => route.query.q, (q) => {
  if (q) {
    ui.searchQuery = String(q)
    router.replace({ query: { ...route.query, q: undefined } })
  }
}, { immediate: true })

// 命令面板「给某学生新增谈话」：带 student + add=1 进来，直接打开预填表单。
watch(() => [route.query.student, route.query.add], ([student, add]) => {
  if (add !== '1' || !student) return
  openAddFor(String(student))
  router.replace({ query: { ...route.query, student: undefined, add: undefined } })
}, { immediate: true })

const dateRange = ref(null)
const filterOpen = ref(false)
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  date: today(), studentName: '', way: '面谈', topic: '',
  content: '', assessment: '', measures: '', followUp: false, followUpDate: ''
})

const formFields = [
  { key: 'date', label: '日期', type: 'date' },
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'way', label: '方式', type: 'select', options: TALK_WAYS },
  { key: 'topic', label: '主题', type: 'input', placeholder: '谈话主题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '谈话内容' },
  { key: 'assessment', label: '研判', type: 'textarea', rows: 2, placeholder: '研判分析' },
  { key: 'measures', label: '措施', type: 'textarea', rows: 2, placeholder: '后续措施' },
  { key: 'followUp', label: '需回访', type: 'switch' },
  { key: 'followUpDate', label: '回访日期', type: 'date' }
]

// 生效中的筛选项清单：供 hasFilter 判断（D：不再渲染 StatScopeTag，仅作状态来源）
const dateRangeText = computed(() => {
  const [from, to] = dateRange.value || []
  return from && to ? `${from}~${to}` : ''
})
const scopeFilters = computed(() => [
  { label: '班级', value: ui.filterClass },
  { label: '方式', value: ui.filterWay },
  { label: '关键词', value: ui.searchQuery.trim() },
  { label: '日期', value: dateRangeText.value }
])
const talkFilterChips = computed(() => {
  const out = []
  if (ui.filterClass) out.push({ key: 'class', label: `班级：${ui.filterClass}` })
  if (ui.filterWay) out.push({ key: 'way', label: `方式：${ui.filterWay}` })
  if (ui.searchQuery.trim()) out.push({ key: 'keyword', label: `搜索：${ui.searchQuery.trim()}` })
  if (dateRangeText.value) out.push({ key: 'date', label: `日期：${dateRangeText.value}` })
  return out
})
const talkFilterSummary = computed(() => `共 ${(store.talks || []).length} 条 · 筛选后 ${filteredTalks.value.length} 条`)
function removeTalkFilter(key) {
  if (key === 'class') ui.filterClass = ''
  if (key === 'way') ui.filterWay = ''
  if (key === 'keyword') ui.searchQuery = ''
  if (key === 'date') dateRange.value = []
}

function clearFilters() {
  ui.filterClass = ''
  ui.filterWay = ''
  ui.searchQuery = ''
  dateRange.value = null
}
/** 有没有生效中的筛选项 —— 空态文案用它把"一条都没有"与"筛掉了"分开 */
const hasFilter = computed(() => scopeFilters.value.some(f => f.value))
const filterCount = computed(() => [ui.filterClass, ui.filterWay, dateRange.value].filter(Boolean).length)

const talkExportItems = computed(() => [
  { command: 'export', label: hasFilter.value ? '导出筛选结果' : '导出记录' },
  { command: 'template', label: '下载导入模板', divided: true }
])

function onHeaderMore(cmd) {
  if (cmd === 'export') return onExportTalks()
  if (cmd === 'template') return downloadTemplate()
}

function onTalkMore(cmd, talk) {
  if (cmd === 'delete') confirmDelete(talk)
}

// ---- P9 分析面板 ----
// 面板是**有意**读全量的：它的条形图是跨班对比（筛到一个班就没得比了），
// 四个 KPI 的 hint 也写着「全部谈话 / 自然月口径」。所以这里显式传 store.talks，
// 与上面那份"跟着筛选走"的统计分开取 —— 别一时手快把两处改成同一个来源。
const panelStats = computed(() => talkStats(store.talks))
const panelKpis = computed(() => [
  { label: '总记录', value: panelStats.value.total, hint: '全部谈话' },
  { label: '本月', value: panelStats.value.month, hint: '自然月口径' },
  { label: '回访逾期', value: panelStats.value.overdue, hint: '需回访未完成且已过日期' },
  { label: '覆盖学生', value: panelStats.value.students, hint: '去重后' }
])

const panelBars = computed(() => {
  // 班委端单班：没有第二个班可对比，改成「本班时间趋势」。
  if (singleClass) {
    const map = new Map()
    for (const t of store.talks || []) {
      const month = String(t.date || '').slice(0, 7) || '无日期'
      if (!map.has(month)) map.set(month, { label: month, count: 0, names: new Set() })
      map.get(month).count++
      map.get(month).names.add(t.studentName)
    }
    return [...map.values()]
      .sort((a, b) => a.label.localeCompare(b.label))
      .map(g => ({ label: g.label, value: g.count, valueText: `${g.count} / ${g.names.size}` }))
  }
  const map = new Map()
  for (const t of store.talks || []) {
    const cls = store.classOf(t.studentName) || '未分班'
    if (!map.has(cls)) map.set(cls, { label: cls, count: 0, names: new Set() })
    map.get(cls).count++
    map.get(cls).names.add(t.studentName)
  }
  return [...map.values()]
    .map(g => ({ label: g.label, value: g.count, valueText: `${g.count} / ${g.names.size}` }))
    .sort((a, b) => (b.value || 0) - (a.value || 0))
    .slice(0, 12)
})

const panelBrief = computed(() => {
  const s = panelStats.value
  if (!s.total) return ''
  return `${s.students} 名学生 · 人均 ${(s.total / (s.students || 1)).toFixed(1)} 次`
})

// 筛选：下面所有东西（统计、班级卡片、钻取）的唯一数据源
const filteredTalks = computed(() => {
  let list = [...store.talks]
  if (dateRange.value?.[0] && dateRange.value?.[1]) {
    list = list.filter(t => t.date >= dateRange.value[0] && t.date <= dateRange.value[1])
  }
  if (ui.filterClass) list = list.filter(t => store.classOf(t.studentName) === ui.filterClass)
  if (ui.filterWay) list = list.filter(t => t.way === ui.filterWay)
  if (ui.searchQuery) {
    const q = ui.searchQuery
    list = list.filter(t =>
      (t.studentName || '').includes(q) ||
      (t.topic || '').includes(q) ||
      (t.content || '').includes(q) ||
      (t.studentNo || '').includes(q) ||
      pinyinMatch(q, t.studentName || '')
    )
  }
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// 顶部统计：和下面的班级卡片、班级抽屉、学生时间线读**同一份** filteredTalks。
// 以前这五个数各写一遍 filter、读的也是 store.talks —— 筛到一个班，下面只剩一个班，
// 上面还写着全年级的数，同一屏上两个口径（审查 C6）。五个数的算式现在只有
// 一份（utils/talksStats.js），传哪个范围进来就算哪个范围。
const stat = computed(() => talkStats(filteredTalks.value))

const followupRows = computed(() => {
  const map = new Map()
  for (const talk of filteredTalks.value) {
    if (!talk.studentName) continue
    const row = map.get(talk.studentName) || { studentName: talk.studentName, records: [] }
    row.records.push(talk)
    map.set(talk.studentName, row)
  }
  return [...map.values()].map(row => {
    const latest = row.records[0]
    const overdue = row.records.some(isFollowUpOverdue)
    const pending = row.records.some(t => t.followUp && !t.followUpDone)
    const overdueDays = overdue ? Math.max(...row.records.map(followUpOverdueDays).filter(n => n > 0)) : 0
    return {
      ...row,
      latest,
      count: row.records.length,
      rank: overdue ? 0 : pending ? 1 : 2,
      statusText: overdue ? `逾期 ${overdueDays} 天` : pending ? '待回访' : '最近',
      statusTone: overdue ? 'danger' : pending ? 'warning' : 'info'
    }
  }).sort((a, b) =>
    a.rank - b.rank || String(b.latest.date).localeCompare(String(a.latest.date))
  )
})

// 班级卡片 → 班级抽屉 → 学生抽屉：骨架在 useGroupDrill 里。
// 本页的分组基于**已筛选的结果**（班级 / 方式 / 日期区间 / 搜索词都算），
// 所以直接把 filteredTalks 当数据源，不再单独传分组级筛选。
const {
  classGroups, classDrawer, classDrawerName, classStudents, openClass,
  // 模板里这份记录一直叫 studentTalks，改名会牵动模板，这里就地换个名字接过来
  studentDrawer, studentDrawerName, studentRecords: studentTalks, openStudent
} = useGroupDrill(store, {
  source: () => filteredTalks.value,
  groupSort: (a, b) => a.className.localeCompare(b.className),
  studentExtra: (_desc, name) => {
    const q = ui.searchQuery.trim()
    return { hit: !!q && (name.includes(q) || pinyinMatch(q, name)) }
  },
  studentSort: (a, b) => (b.hit ? 1 : 0) - (a.hit ? 1 : 0) || b.count - a.count,
  classStudentsSource: 'group',
  recordsAscending: false
})
function tlType(talk) {
  if (isFollowUpOverdue(talk)) return 'danger'
  if (talk.followUp && !talk.followUpDone) return 'warning'
  return 'primary'
}

// 回访逾期判断在 utils/talksStats.js（顶部统计的「回访逾期」也是同一个判定）
function markFollowUpDone(talk) {
  const result = mutation.updateRecord({
    collection: 'talks',
    id: talk.id,
    patch: { followUpDone: true, followUpDoneDate: toDateStr() },
    expectedRevision: talk.revision,
    reason: 'talks:follow-up-done'
  })
  if (!result.ok) return ElMessage.error(result.conflict?.message || '回访状态更新失败')
  ElMessage.success('已标记回访完成')
}

// P15：谈话记录导出（CSV）。导的是**当前筛选结果**（=屏幕上这份）——
// 原先这里读写的是 store.talks（全库），页面筛到一个班、导出的却是全部，
// 且没有任何提示（审查 D6）。范围、装配、提示三件事都收进 utils/talksExport.js。
async function onExportTalks () {
  const list = filteredTalks.value
  // 全库条数只在这里取一次：确认框与成功提示说的是同一个数。
  const allCount = store.talks.length
  const ok = await confirmExport({
    scope: `谈心谈话（当前筛选：${talkExportSummary(list.length, allCount)}）`,
    count: list.length,
    sensitiveFields: ['谈话内容', '研判', '措施'],
    masked: false
  })
  if (!ok) return
  const { headers, rows } = buildTalkExport(store, list)
  exportCSV('谈心谈话', headers, rows)
  ElMessage.success(`谈话记录已导出：${talkExportSummary(list.length, allCount)}`)
}

function openAdd() {
  editingId.value = null
  Object.assign(formData, {
    date: today(), studentName: '', way: '面谈', topic: '',
    content: '', assessment: '', measures: '', followUp: false, followUpDate: ''
  })
  editorRef.value?.open()
}

// 预填学生新增谈话
function openAddFor(name) {
  editingId.value = null
  Object.assign(formData, {
    date: today(), studentName: name, way: '面谈', topic: '',
    content: '', assessment: '', measures: '', followUp: false, followUpDate: ''
  })
  editorRef.value?.open()
}

function openEdit(talk) {
  editingId.value = talk.id
  Object.assign(formData, {
    date: talk.date, studentName: talk.studentName, way: talk.way,
    topic: talk.topic, content: talk.content, assessment: talk.assessment,
    measures: talk.measures, followUp: talk.followUp, followUpDate: talk.followUpDate
  })
  editorRef.value?.open()
}

// ---- P11 批量登记 ----
const batchStudents = computed(() => batchStudentOptions(store))

const batchFields = [
  { key: 'date', label: '日期', type: 'date' },
  { key: 'way', label: '方式', type: 'select', options: TALK_WAYS },
  { key: 'topic', label: '主题', type: 'input', placeholder: '谈话主题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '谈话内容（批量共用）' },
  { key: 'assessment', label: '研判', type: 'textarea', rows: 2, placeholder: '研判分析（批量共用）' },
  { key: 'measures', label: '措施', type: 'textarea', rows: 2, placeholder: '后续措施（批量共用）' }
]

function onBatchSubmit ({ names, ids, values }) {
  // 落地那一步统一走 applyBatchEntry：每人一条各自带姓名、id 互不相同、
  // 日志记一条汇总（带 count）—— 这三件事六个批量页面是同一份实现
  const created = applyBatchEntry(store, {
    collection: 'talks',
    names,
    ids,
    values,
    make: (v) => normalizeTalk({ ...v, id: uid('talk') })
  })
  ElMessage.success(`已为 ${created.length} 名学生登记谈话`)
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.talks.findIndex(t => t.id === editingId.value)
    if (idx < 0) {
      ElMessage.error('这条谈话记录已不存在，可能已在别处被删除')
      return
    }
    const result = mutation.updateRecord({
      collection: 'talks',
      id: editingId.value,
      patch: { ...data, updatedAt: new Date().toISOString() },
      expectedRevision: store.talks[idx].revision,
      reason: 'talks:update'
    })
    if (!result.ok) return ElMessage.error(result.conflict?.message || '谈话记录更新失败')
    ElMessage.success('谈话记录已更新')
  } else {
    const created = normalizeTalk({ ...data, id: uid('talk') })
    const result = mutation.createRecord({
      collection: 'talks',
      record: created,
      reason: 'talks:create'
    })
    if (!result.ok) return ElMessage.error(result.conflict?.message || '谈话记录添加失败')
    ElMessage.success('谈话记录已添加')
  }
}

// 草稿 footer 的取消/保存走 EditorModal 暴露的关闭与提交
function closeEditor() { editorRef.value?.close() }
function submitEditor() { editorRef.value?.submit?.() }

async function confirmDelete(talk) {
  const who = talk.studentName || '未关联学生'
  const what = talk.topic || talk.date || '谈话记录'
  const text = `将删除「${who} · ${what}」。误删可以在「操作日志」里撤销。`
  if (!await confirmDanger(text, '删除谈话记录', { confirmButtonText: '删除' })) return
  const idx = store.talks.findIndex(t => t.id === talk.id)
  if (idx >= 0) {
    const snapshot = (() => {
      try { return JSON.parse(JSON.stringify(talk)) } catch (_) { return null }
    })()
    const result = mutation.deleteRecord({
      collection: 'talks',
      id: talk.id,
      expectedRevision: talk.revision,
      reason: 'talks:delete',
      auditExtra: snapshot
        ? { undoDelete: { collection: 'talks', record: snapshot, index: idx } }
        : undefined
    })
    if (!result.ok) return ElMessage.error(result.conflict?.message || '谈话记录删除失败')
    ElMessage.success('已删除')
  }
}
</script>

<style scoped>
.talks-view { max-width: var(--content-max-wide); margin: 0 auto; }

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */
.talk-stats {
  display: flex; gap: 24px; margin-bottom: 16px;
  padding: 12px 20px; background: var(--card, #fff);
  border: 1px solid var(--line); border-radius: var(--r-sm, 8px);
}
.talk-stat { display: flex; flex-direction: column; align-items: center; }
.talk-stat__value { font-size: 22px; font-weight: 700; color: var(--text-1); }
.talk-stat__label { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.text-warn { color: var(--warn-ink, #8a5d0a); }
.text-danger { color: var(--danger-ink, #b33431); }

.talk-followup-board {
  margin: 14px 0 18px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card-2);
}
.talk-followup-board__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.talk-followup-board__head h2 {
  margin: 0;
  color: var(--text-1);
  font-size: 15px;
  font-weight: 650;
}
.talk-followup-board__head p {
  margin: 3px 0 0;
  color: var(--text-3);
  font-size: 12.5px;
}
.talk-followup-board__head > span {
  color: var(--text-3);
  font-size: 12px;
}
.talk-followup-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 280px));
  gap: 8px;
  justify-content: start;
}
.talk-class-strip { margin: 2px 0 14px; }
.talk-class-strip__head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 8px;
}
.talk-class-strip__title {
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
}
.talk-class-strip__hint { color: var(--text-mute); font-size: 11.5px; }
.talk-class-strip__list {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: thin;
}
.talk-class-chip {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 8px);
  background: var(--card, #fff);
  color: var(--text-1);
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition: border-color .14s var(--ease), background .14s var(--ease);
}
.talk-class-chip:hover {
  border-color: var(--accent-line, var(--accent));
  background: var(--accent-soft);
}
.talk-class-chip.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.talk-class-chip__name { font-size: 13px; font-weight: 600; white-space: nowrap; }
.talk-class-chip__meta { font-size: 11.5px; color: var(--text-3); white-space: nowrap; }

/* 班级抽屉学生列表 */
.talk-student-list { display: flex; flex-direction: column; gap: 6px; }
.talk-student { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: var(--r-sm, 8px); cursor: pointer; border: 1px solid transparent; }
.talk-student:hover { background: var(--card-2, #f6f5f2); }
.talk-student--hit { background: rgba(107,138,255,.1); border-color: var(--accent, #6B8AFF); }
.talk-student__info { flex: 1; min-width: 0; }
.talk-student__name { font-size: 14px; font-weight: 600; color: var(--text-1); }
.talk-student__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.talk-student__arrow { color: var(--text-mute); }

/* 学生抽屉头部 */
.talk-student-drawer-head { display: flex; align-items: center; gap: 12px; width: 100%; padding-right: 8px; }
.talk-student-drawer-head__info { flex: 1; min-width: 0; }
.talk-student-drawer-head__name { font-size: 16px; font-weight: 700; color: var(--text-1); }
.talk-student-drawer-head__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }

/* 谈话时间线 */
.talk-timeline { padding: 4px 2px; }
.tl-card { background: var(--card-2, #f8f7f5); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-sm, 10px); padding: 10px 12px; }
.tl-card--overdue { border-color: var(--danger-line, rgba(179,52,49,.35)); background: rgba(248,113,113,.03); }
.tl-card__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-card__topic { font-size: 13px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.tl-card__actions { display: flex; gap: 2px; }
.tl-card__content { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.tl-card__assessment { font-size: 12px; color: var(--text-mute); margin-top: 5px; line-height: 1.4; }
.tl-card__follow { font-size: 12px; color: var(--warn-ink, #8a5d0a); margin-top: 5px; }

.filter-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  margin-left: 5px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-contrast);
  font-size: 10px;
  line-height: 1;
}
.talk-filter-pop__label {
  display: block;
  margin: 10px 0 6px;
  font-size: 12px;
  color: var(--text-2);
}
.talk-filter-pop__label:first-child { margin-top: 0; }
.talk-filter-pop__foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--line-2);
}
</style>
