/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="finance-view">
    <PageHeader title="家庭困难" />
    <ListToolbar>
      <template #filters>
        <el-select v-model="ui.filterTerm" placeholder="学期" aria-label="学期" clearable size="small" style="width: 200px">
          <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-radio-group v-if="!singleClass" v-model="effectiveViewMode" size="small" @change="switchView">
          <el-radio-button v-if="!singleClass" value="class">按班级</el-radio-button>
          <el-radio-button value="level">按评定等级</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button size="small" @click="importOpen = true">
          <el-icon><Upload /></el-icon> 导入
        </el-button>
        <el-button link size="small" type="primary" @click="downloadImportTemplate">模板</el-button>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </template>
    </ListToolbar>

    <ReviewTimelineStrip
      :rounds="financeTimeline"
      :selected-id="selectedRoundId"
      @select="selectedRoundId = $event"
    />

    <!-- 分组卡片 -->
    <ClassGrid v-if="!singleClass && !ui.drillIn" class="finance-groups">
      <ClassCard
        v-for="g in groups"
        :key="g.key"
        v-activate
        v-bind="cardProps(g, effectiveViewMode === 'class')"
        @click="ui.drillIn = g.key"
      />
      <EmptyState v-if="!groups.length" icon="Money" title="暂无家庭困难记录" description="点击右上角按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </ClassGrid>

    <!-- 组内记录 -->
    <template v-else>
      <div v-if="!singleClass" class="sub-back">
        <el-button link @click="ui.drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回{{ effectiveViewMode === 'class' ? '班级列表' : '等级列表' }}</el-button>
        <span class="sub-back__title">{{ drillTitle }}</span>
        <el-button v-if="effectiveViewMode === 'class'" size="small" @click="reviewRoundsOpen = true">
          评议批次 {{ reviewRoundCount ? `(${reviewRoundCount})` : '' }}
        </el-button>
      </div>
      <el-card shadow="hover">
        <template v-if="activeRecords.length">
          <BatchUpdateBar
            :count="selectedIds.length"
            :fields="batchFields"
            label="奖助记录"
            @submit="onBatchSubmit"
            @clear="recordTableRef?.clear()"
            @select-page="recordTableRef?.selectPage()"
            @select-all="recordTableRef?.selectFiltered()"
          />
          <RecordTable
            ref="recordTableRef"
            state-key="finance.records"
            v-model:selected="selectedIds"
            :records="activeRecords"
            :columns="tableColumns"
            :row-actions="rowActions"
            module="finance"
            module-label="家庭困难"
            :page-size="200"
            empty-text="没有符合条件的奖助记录"
            @row-click="openDetail"
          >
            <template #col:studentName="{ row }">
              <AvatarChip :name="row.studentName || ''" :gender="store.genderOf(row.studentName)" size="small" />
            </template>
            <template #col:level="{ row }">{{ levelLabel(row) || '—' }}</template>
            <template #col:basis="{ row }">
              <SensitiveText
                v-if="row.type === '贫困认定' && row.basis"
                :value="row.basis"
                field="basis"
                label="认定依据"
                module="finance"
                module-label="家庭困难"
              />
              <template v-else>—</template>
            </template>
            <template #col:amount="{ row }">{{ row.amount ? `¥${Number(row.amount).toLocaleString()}` : '—' }}</template>
            <template #col:status="{ row }">
              <StatusBadge :label="row.status || '已认定'" :variant="row.status === '已认定' ? 'success' : 'info'" />
            </template>
          </RecordTable>
        </template>
        <EmptyState v-else icon="Money" title="暂无记录" description="点击右上角按钮新增记录">
          <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
        </EmptyState>
      </el-card>
    </template>

    <!-- 奖助记录详情抽屉 -->
    <RecordDetailDrawer
      v-model="detailOpen"
      collection="finance"
      :record-id="detailRecord?.id || ''"
      :record="detailRecord"
      title="奖助详情"
      :headline="detailRecord ? (detailRecord.type || '奖助记录') : ''"
      :student-name="detailRecord?.studentName || ''"
      :badge="detailRecord?.status || detailRecord?.type || ''"
      :fields="detailFields"
      :round-text="detailRecord?.roundId ? (roundLabel(store, detailRecord.roundId) || '所属评议已删除') : '未归入评议'"
      :can-jump="!!detailRecord?.roundId"
      @open-review="openReviewOf(detailRecord)"
      @open-timeline="detailRecord && openTimeline(detailRecord.studentName)"
      @edit="detailRecord && openEdit(detailRecord)"
      @delete="detailRecord && confirmDelete(detailRecord)"
    />

    <!-- 学生资助时间线抽屉 -->
    <el-drawer v-model="timelineOpen" :title="timelineTitle" size="480px">
      <el-timeline v-if="timelineRecords.length">
        <el-timeline-item
          v-for="r in timelineRecords"
          :key="r.id"
          :timestamp="`${r.date} · ${termOf(r) || '未分学期'}`"
          placement="top"
        >
          <div class="finance-tl-card">
            <div class="finance-tl-top">
              <span class="finance-tl-type">{{ r.type }} · {{ levelLabel(r) }}</span>
              <StatusBadge :label="r.status || '已认定'" :variant="r.status === '已认定' ? 'success' : 'info'" />
              <AttachmentCountButton owner-type="finance" :owner-id="r.id" @open="openFinanceMaterials(r)" />
            </div>
            <div v-if="r.type === '贫困认定' && r.basis" class="finance-tl-line">
              认定依据：<SensitiveText :value="r.basis" field="basis" label="认定依据" module="finance" module-label="家庭困难" />
            </div>
            <div v-if="r.roundId" class="finance-tl-line">评议：{{ roundLabel(store, r.roundId) || '已删除的评议批次' }}</div>
            <div v-if="r.amount" class="finance-tl-line">金额：¥{{ r.amount.toLocaleString() }}</div>
            <div v-if="r.reason" class="finance-tl-reason">
              <SensitiveText :value="r.reason" field="reason" label="申请理由" module="finance" module-label="家庭困难" sensitive />
            </div>
            <div v-if="r.notes" class="finance-tl-notes">
              <SensitiveText :value="r.notes" field="notes" label="备注" module="finance" module-label="家庭困难" sensitive />
            </div>
          </div>
        </el-timeline-item>
      </el-timeline>
      <EmptyState v-else icon="Money" title="暂无资助记录" description="该学生还没有家庭困难相关记录" />
    </el-drawer>

    <RecordMaterialsDrawer
      v-model="materialsOpen"
      :owner-type="materialsOwnerType"
      :owner-id="materialsOwnerId"
      :title="materialsTitle"
      :meta="materialsMeta"
    />
    <ReviewRoundsDrawer
      v-model="reviewRoundsOpen"
      module="finance"
      :class-name="reviewRoundClass"
      :term="ui.filterTerm"
    />

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
    <ImportDialog v-model="importOpen" collection="finance" />
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { groupCount } from '../utils/group'
import { today } from '../utils/dates'
import { termOf as termOfAny, termOptions as termOptionList, termsInUse } from '../utils/term'
import { useViewState } from '../utils/useViewState'
import { normalizeSingleClassViewMode, useWorkspaceContext } from '../utils/workspaceContext'
import { useCrud } from '../utils/useCrud'
import { applyBatchUpdate } from '../utils/batchUpdate'
import { classStats, classGroupSort, classNameOf, EMPTY_STATS } from '../utils/classList'
import { FINANCE_TYPES, POVERTY_LEVEL_LABELS, POVERTY_BASIS, financeLevelOptions, financeStatusOptions } from '../utils/constants/school'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import SensitiveText from '../components/common/SensitiveText.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import AttachmentCountButton from '../components/attachments/AttachmentCountButton.vue'
import RecordMaterialsDrawer from '../components/attachments/RecordMaterialsDrawer.vue'
import { useMaterialsDrawer } from '../utils/attachments/useMaterialsDrawer'
import { linkedRecords, roundLabel, roundsFor } from '../utils/reviewRounds'
import ReviewRoundsDrawer from '../components/review/ReviewRoundsDrawer.vue'
import ReviewTimelineStrip from '../components/review/ReviewTimelineStrip.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import RecordTable from '../components/table/RecordTable.vue'
import BatchUpdateBar from '../components/batch/BatchUpdateBar.vue'
import ImportDialog from '../components/import/ImportDialog.vue'
import RecordDetailDrawer from '../components/record/RecordDetailDrawer.vue'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'

const store = useAppStore()
const router = useRouter()
// S-4：班委端单班口径——不渲染「按班级」，默认按评定等级。
const { singleClass, className: workspaceClass } = useWorkspaceContext()
const importOpen = ref(false)
function downloadImportTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.finance)) ElMessage.success('模板已下载')
}

// 视图状态走共享存储（模块 B）：viewMode / filterTerm / drillIn 跨「按班级/按等级」
// 两种视角一致、切页回来不丢。同一 domain 的两个视图读同一份 reactive 状态，
// 不会再出现「班级视图筛了学期、等级视图还是全量」的假性不同步。
// 注意：模板与脚本一律用 ui.xxx（reactive 属性），不要解构成普通变量 ——
// 解构拿到的是一次性快照，computed 闭包就再也收不到状态变化了。
const ui = useViewState('finance', { viewMode: singleClass ? 'level' : 'class', drillIn: '', filterTerm: '' })
const effectiveViewMode = computed({
  get: () => normalizeSingleClassViewMode(ui.viewMode, ['class', 'level'], 'level', singleClass),
  set: (value) => { ui.viewMode = value }
})
watch(effectiveViewMode, (mode) => {
  if (ui.viewMode !== mode) ui.viewMode = mode
}, { immediate: true })
const reviewRoundClass = computed(() => {
  if (singleClass) return String(workspaceClass.value || '')
  return effectiveViewMode.value === 'class' ? ui.drillIn : ''
})

// 切换视图时清空钻取状态，避免班级视图的 drillIn 残留到等级视图
function switchView() {
  ui.drillIn = ''
}


// 记录所属学期：优先用记录自带 term，否则按日期自动推断 —— 口径在 utils/term.js
const termOf = (record) => termOfAny('finance', record)
// 学期下拉 = 数据里出现过的 ∪ 按「今年」现算的（后者保证本学期一定选得到）
const termOptions = computed(() => termOptionList({ extra: termsInUse('finance', store.finance) }))
// 按学期过滤后的记录（分组与详情都基于它）
const scopedFinance = computed(() => {
  let list = store.finance
  if (ui.filterTerm) list = list.filter(r => termOf(r) === ui.filterTerm)
  if (selectedRoundId.value) list = list.filter(r => r.roundId === selectedRoundId.value)
  return list
})

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'finance',
  idPrefix: 'fin',
  touch: true,
  messages: { added: '记录已添加', updated: '记录已更新' },
  subject: '奖助记录',
  describe: (r) => [r.studentName, r.type].filter(Boolean).join(' · '),
  defaults: () => ({
    studentName: '', type: '贫困认定', level: '', basis: '', amount: 0, date: today(), term: '', reason: '', status: '已认定', notes: '', roundId: ''
  })
})

const financeRounds = computed(() => roundsFor(store, {
  module: 'finance',
  className: reviewRoundClass.value,
  term: ui.filterTerm
}))
const selectedRoundId = ref('')
const financeTimeline = computed(() => financeRounds.value.map(round => ({
  ...round,
  linkedCount: linkedRecords(store, round.id).length
})))
const reviewRoundsOpen = ref(false)
const reviewRoundCount = computed(() => roundsFor(store, {
  module: 'finance',
  className: reviewRoundClass.value,
  term: ui.filterTerm
}).length)

// level 的选项随 type 联动：贫困认定 → A等/B等/C等；助学金 → 国家励志/A/B/C 类助学金
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '类型', type: 'select', options: FINANCE_TYPES },
  { key: 'level', label: '等级/类别', type: 'select', options: (form) => financeLevelOptions(form.type) },
  { key: 'basis', label: '认定依据', type: 'select', options: POVERTY_BASIS },
  // min 0：以前录 -5000 也照收，学生档案的时间线会显示「¥-5,000」
  { key: 'amount', label: '金额', type: 'number', min: 0, step: 100 },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'term', label: '学期', type: 'select', options: () => termOptionList(), placeholder: '留空按日期自动推断' },
  { key: 'roundId', label: '所属评议', type: 'select', options: () => financeRounds.value.map(r => ({ label: r.title, value: r.id })), placeholder: '选填：关联班级评议批次' },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: (form) => financeStatusOptions(form.type) },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const tableColumns = [
  { key: 'studentName', label: '学生', minWidth: 150 },
  { key: 'type', label: '类型', width: 120 },
  { key: 'level', label: '等级/类别', minWidth: 150, sortable: true },
  { key: 'basis', label: '认定依据', width: 120 },
  { key: 'amount', label: '金额', width: 110, align: 'right', sortable: true },
  { key: 'status', label: '状态', width: 110 },
  { key: 'date', label: '日期', width: 120, sortable: true },
  { key: 'termLabel', label: '学期', width: 150, formatter: termOf }
]
const rowActions = [
  { key: 'detail', label: '详情', handler: row => openDetail(row) },
  { key: 'materials', label: '材料', handler: row => openFinanceMaterials(row) },
  { key: 'timeline', label: '时间线', handler: row => openTimeline(row.studentName) },
  { key: 'edit', label: '编辑', handler: row => openEdit(row) },
  { key: 'delete', label: '删除', type: 'danger', handler: row => confirmDelete(row) }
]

// 等级展示：贫困认定显示「A等（特别困难）」等完整口径
function levelLabel(record) {
  if (record.type === '贫困认定' && record.level) {
    return POVERTY_LEVEL_LABELS[record.level] || record.level
  }
  return record.level || ''
}

// ===== 按班级分组 =====
// 分组键与排序都走 classList 那一份（班级口径只有一处：「未分班」垫底、
// 班号自然序 —— 以前是 `localeCompare`，「计算机10班」会排到「计算机2班」前面）
const classGroups = computed(() => groupCount(scopedFinance.value, classKey, { sort: classGroupSort }))

// ===== 按评定等级分组 =====
const levelGroups = computed(() => groupCount(scopedFinance.value, levelKey))

const groups = computed(() => effectiveViewMode.value === 'class' ? classGroups.value : levelGroups.value)

/** 这一页的「按班分组」有两条分支：分组、钻取，都指着同一个键 */
function classKey(r) { return classNameOf(store, r.studentName) }
function levelKey(r) { return `${r.type || '其他'} · ${levelLabel(r) || '未定级'}` }

const activeRecords = computed(() => {
  // Q-6：班委端不分层——本班全部记录按学号排序，直接给列表。
  if (singleClass) {
    const noOf = (/** @type {any} */ r) => String(store.studentByName(r.studentName)?.studentNo || 'zzzz')
    return [...scopedFinance.value].sort((a, b) => noOf(a).localeCompare(noOf(b), 'zh-Hans-CN', { numeric: true }))
  }
  if (!ui.drillIn) return []
  const keyOf = effectiveViewMode.value === 'class' ? classKey : levelKey
  return scopedFinance.value.filter(r => keyOf(r) === ui.drillIn)
})

/**
 * 卡片的入参：按班级分的那一层给足班级级数字（人数 / 男女 / 关注来自学生
 * 档案），按评定等级分的那一层只有「有几条记录」。
 *
 * 卡片本身的画法统一在 ClassCard（本页此前那份 `.finance-group-card` 与
 * 另外七页逐字相同，只有圆角与列宽各写各的）。
 */
const classStatsMap = computed(() => classStats(store))
function cardProps(g, isClass) {
  if (!isClass) return { name: g.label, count: g.count, countLabel: '条记录', variant: 'group' }
  const st = classStatsMap.value.get(g.key) || EMPTY_STATS
  return {
    name: g.key,
    count: st.total,
    countLabel: '人',
    statusText: `困难记录 ${g.count} 条`,
    statusTone: 'info'
  }
}

const drillTitle = computed(() => {
  if (!ui.drillIn) return ''
  return effectiveViewMode.value === 'class' ? `${ui.drillIn} · 家庭困难记录` : `${ui.drillIn} · 记录`
})

const recordTableRef = ref(null)
const selectedIds = ref([])
const batchFields = formFields.filter(f => f.key !== 'studentName')
const fieldLabelOf = (key) => (formFields.find(f => f.key === key) || {}).label || key

function onBatchSubmit({ patch }) {
  let r
  try {
    r = applyBatchUpdate(store, {
      collection: 'finance', ids: selectedIds.value, patch,
      label: '奖助', fieldLabel: fieldLabelOf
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
    `已修改 ${r.updated} 条奖助记录` +
    (r.missing ? `，另有 ${r.missing} 条已不存在` : '') +
    '，可在「操作日志」里整体撤销'
  )
  recordTableRef.value?.clear()
}

// ===== 学生资助时间线 =====
const timelineOpen = ref(false)
const timelineStudent = ref('')
function openTimeline(name) {
  timelineStudent.value = name
  timelineOpen.value = true
}
// 该学生全部资助记录（不受当前学期筛选影响），按日期升序
const timelineRecords = computed(() => {
  if (!timelineStudent.value) return []
  return store.finance
    .filter(r => r.studentName === timelineStudent.value)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
})
const timelineTitle = computed(() => {
  const s = timelineStudent.value ? store.studentByName(timelineStudent.value) : null
  if (!s) return timelineStudent.value || '资助时间线'
  return `${s.name} · ${s.class} · ${s.gender === '女' ? '女' : '男'} 资助时间线`
})

const {
  open: materialsOpen,
  ownerType: materialsOwnerType,
  ownerId: materialsOwnerId,
  title: materialsTitle,
  meta: materialsMeta,
  openMaterials
} = useMaterialsDrawer()

function openFinanceMaterials(record) {
  openMaterials('finance', record, [record.type, levelLabel(record)].filter(Boolean).join(' · '), [
    `${record.date || '未填日期'} · ${termOf(record) || '未分学期'}`,
    record.status || ''
  ].filter(Boolean))
}

// 记录详情（C0）：点行/「详情」打开，可跳所属评议与学生时间线
const detailOpen = ref(false)
const detailRecord = ref(null)
const detailFields = [
  { key: 'type', label: '类型' },
  { key: 'level', label: '等级' },
  { key: 'basis', label: '认定依据', sensitive: true },
  { key: 'amount', label: '金额' },
  { key: 'status', label: '状态' },
  { key: 'date', label: '日期' },
  { key: 'notes', label: '备注', sensitive: true }
]
function openDetail(record) {
  detailRecord.value = record
  detailOpen.value = true
}
function openReviewOf(record) {
  if (!record?.roundId) return
  router.push({ path: '/reviews', query: { batch: record.roundId } })
  detailOpen.value = false
}
</script>

<style scoped>
.finance-view { max-width: var(--content-max-wide); margin: 0 auto; }

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */

/* .finance-groups / .finance-group-card 于 2026-10-07 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与另外七页逐字相同）。 */

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* 记录列表 */
.finance-list { display: flex; flex-direction: column; gap: 8px; }
.finance-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); cursor: pointer; }
.finance-item:hover { background: var(--card-2, #fafafa); }
.finance-item__chip { pointer-events: none; }
.finance-item__info { flex: 1; min-width: 0; }
.finance-item__type { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.finance-item__basis { color: var(--text-mute); font-size: 12px; }
.finance-item__amount { font-size: 14px; font-weight: 700; color: var(--accent); }
.finance-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.finance-item__term { display: block; font-size: 11px; color: var(--text-3); margin-top: 2px; }
.finance-item__actions { display: flex; gap: 4px; }

/* 资助时间线 */
.finance-tl-card {
  border: 1px solid var(--line-2);
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--card, #fff);
}
.finance-tl-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.finance-tl-type { font-size: 14px; font-weight: 600; color: var(--text-1); }
.finance-tl-line { font-size: 13px; color: var(--text-2); margin-top: 6px; }
.finance-tl-reason { font-size: 12px; color: var(--text-mute); margin-top: 6px; line-height: 1.5; }
.finance-tl-notes { font-size: 12px; color: var(--text-3); margin-top: 4px; line-height: 1.5; }
</style>
