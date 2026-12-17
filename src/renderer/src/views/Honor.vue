/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="honor-view">
    <PageHeader title="评优榜样" />
    <ListToolbar>
      <template #filters>
        <el-select v-if="!ui.drillIn" v-model="ui.filterTerm" placeholder="学期" aria-label="学期" clearable size="small" style="width: 200px">
          <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-radio-group v-if="!singleClass" v-model="effectiveViewMode" size="small" @change="switchView">
          <el-radio-button v-if="!singleClass" value="class">按班级</el-radio-button>
          <el-radio-button value="type">按荣誉奖项</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button v-if="canEdit" size="small" @click="importOpen = true">
          <el-icon><Upload /></el-icon> 导入
        </el-button>
        <el-button v-if="canEdit" link size="small" type="primary" @click="downloadImportTemplate">模板</el-button>
        <el-button size="small" @click="classHonorOpen = true">班级荣誉 {{ classHonorCount ? `(${classHonorCount})` : '' }}</el-button>
        <el-button v-if="canEdit" size="small" @click="typeManageOpen = true">管理类型</el-button>
        <el-button v-if="canEdit" type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增荣誉
        </el-button>
      </template>
    </ListToolbar>

    <ReviewTimelineStrip
      :rounds="honorTimeline"
      :selected-id="selectedRoundId"
      @select="selectedRoundId = $event"
    />

    <!-- C5：批量登记荣誉（多选学生 → 同一批奖项） -->
    <BatchBar
      v-if="canEdit"
      :student-options="batchStudents"
      :fields="batchFields"
      title="批量登记荣誉"
      @submit="onBatchSubmit"
    />

    <!-- 分组卡片 -->
    <ClassGrid v-if="!ui.drillIn" class="honor-groups">
      <ClassCard
        v-for="g in groups"
        :key="g.key"
        v-activate
        v-bind="cardProps(g, effectiveViewMode === 'class')"
        @click="openGroup(g.key)"
      />
      <EmptyState v-if="!groups.length" icon="Trophy" title="暂无荣誉记录" :description="canEdit ? '点击右上角按钮新增荣誉' : '当前为浏览模式，暂无公开的荣誉记录'">
        <template v-if="canEdit" #action><el-button type="primary" @click="openAdd">新增荣誉</el-button></template>
      </EmptyState>
    </ClassGrid>

    <!-- 组内记录 -->
    <template v-else>
      <div class="sub-back">
        <el-button link @click="ui.drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回{{ effectiveViewMode === 'class' ? '班级列表' : '奖项列表' }}</el-button>
        <span class="sub-back__title">{{ drillTitle }}</span>
        <!-- 分组页那个学期筛选钻进来了还在生效（scopedHonor 先被它收窄，
             组内列表再被 detailTerm 收窄），而它的下拉只在分组页画。
             不标出来的话，用户只看到"组里有 3 条"，而实际有 8 条。 -->
        <ActiveFilterTag label="学期" :value="ui.drillIn ? ui.filterTerm : ''" @clear="ui.filterTerm = ''" />
        <el-button v-if="effectiveViewMode === 'class'" size="small" @click="reviewRoundsOpen = true">
          评议批次 {{ reviewRoundCount ? `(${reviewRoundCount})` : '' }}
        </el-button>
        <el-select v-model="ui.detailTerm" placeholder="学期" aria-label="学期" clearable size="small" style="width: 200px; margin-left: auto">
          <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
        </el-select>
      </div>
      <el-card shadow="hover">
        <div v-if="activeRecords.length" class="honor-list">
          <div
            v-for="record in activeRecords"
            :key="record.id"
            class="honor-item"
            title="点击查看荣誉详情"
            v-activate @click="openDetail(record)"
          >
            <AvatarChip :name="record.studentName" size="small" />
            <div class="honor-item__info">
              <div class="honor-item__title">{{ honorName(record) }}</div>
              <div v-if="honorTypeLine(record)" class="honor-item__type">{{ honorTypeLine(record) }}</div>
            </div>
            <div v-if="record.issuer" class="honor-item__issuer">颁发：{{ record.issuer }}</div>
            <StatusBadge :label="record.level || record.type" variant="success" />
            <div class="honor-item__date">
              {{ record.date }}
              <span v-if="termOf(record)" class="honor-item__term">{{ termOf(record) }}</span>
            </div>
            <div class="honor-item__actions" @click.stop>
              <AttachmentCountButton owner-type="honor" :owner-id="record.id" hide-when-empty @open="openHonorMaterials(record)" />
              <el-button link size="small" @click="openDetail(record)">详情</el-button>
              <el-button link size="small" @click="openTimeline(record.studentName)">时间线</el-button>
              <template v-if="canEdit">
                <el-button link size="small" @click="openEdit(record)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
              </template>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="Trophy" title="暂无记录" :description="canEdit ? '点击上方按钮新增荣誉' : '当前为浏览模式，暂无公开的荣誉记录'">
          <template v-if="canEdit" #action><el-button type="primary" @click="openAdd">新增荣誉</el-button></template>
        </EmptyState>
      </el-card>
    </template>

    <!-- 荣誉记录详情抽屉 -->
    <RecordDetailDrawer
      v-model="detailOpen"
      collection="honor"
      :record-id="detailRecord?.id || ''"
      :record="detailRecord"
      title="荣誉详情"
      :headline="detailRecord ? honorName(detailRecord) : ''"
      :student-name="detailRecord?.studentName || ''"
      :badge="detailRecord?.level || detailRecord?.type || ''"
      badge-variant="success"
      :fields="detailFields"
      :round-text="detailRecord?.roundId ? (roundLabel(store, detailRecord.roundId) || '所属评议已删除') : '未归入评议'"
      :can-jump="!!detailRecord?.roundId"
      :readonly="!canEdit"
      @open-review="openReviewOf(detailRecord)"
      @open-timeline="detailRecord && openTimeline(detailRecord.studentName)"
      @edit="detailRecord && openEdit(detailRecord)"
      @delete="detailRecord && confirmDelete(detailRecord)"
    />

    <!-- 学生荣誉时间线抽屉 -->
    <el-drawer v-model="timelineOpen" :title="timelineTitle" size="480px">
      <el-timeline v-if="timelineRecords.length">
        <el-timeline-item
          v-for="r in timelineRecords"
          :key="r.id"
          :timestamp="`${r.date} · ${termOf(r) || '未分学期'}`"
          placement="top"
        >
          <div class="honor-tl-card">
            <div class="honor-tl-top">
              <span class="honor-tl-title">{{ honorName(r) }}</span>
              <StatusBadge :label="r.level || r.type" variant="success" />
              <AttachmentCountButton :owner-type="'honor'" :owner-id="r.id" @open="openHonorMaterials(r)" />
            </div>
            <div v-if="honorTypeLine(r)" class="honor-tl-line">{{ honorTypeLine(r) }}</div>
            <div v-if="r.roundId" class="honor-tl-line">评议：{{ roundLabel(store, r.roundId) || '已删除的评议批次' }}</div>
            <div v-if="r.issuer" class="honor-tl-line">颁发单位：{{ r.issuer }}</div>
            <div v-if="r.notes" class="honor-tl-notes">{{ r.notes }}</div>
          </div>
        </el-timeline-item>
      </el-timeline>
      <EmptyState v-else icon="Trophy" title="暂无荣誉记录" description="该学生还没有评优获奖记录" />
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑荣誉' : '新增荣誉'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
    <ImportDialog v-model="importOpen" collection="honor" />
    <RecordMaterialsDrawer
      v-model="materialsOpen"
      :owner-type="materialsOwnerType"
      :owner-id="materialsOwnerId"
      :title="materialsTitle"
      :meta="materialsMeta"
    />
    <ReviewRoundsDrawer
      v-model="reviewRoundsOpen"
      module="honor"
      :class-name="reviewRoundClass"
      :term="ui.detailTerm || ui.filterTerm"
    />
    <ClassHonorsDrawer v-model="classHonorOpen" />

    <el-dialog v-model="typeManageOpen" title="管理荣誉类型" width="520px">
      <p class="type-manage__lead">这些类型用于分组和筛选；具体奖项名仍可自由填写。已关联历史记录的类型不能删除。</p>
      <div class="type-manage__builtins">
        <span class="type-manage__label">内置类型</span>
        <el-tag v-for="type in HONOR_TYPES" :key="type" size="small" effect="plain">{{ type }}</el-tag>
      </div>
      <div class="type-manage__list">
        <div v-for="type in customTypes" :key="type" class="type-manage__row">
          <span>{{ type }}</span>
          <el-button link size="small" type="danger" @click="deleteCustomType(type)">删除</el-button>
        </div>
        <p v-if="!customTypes.length" class="type-manage__empty">还没有自定义类型。</p>
      </div>
      <div class="type-manage__add">
        <el-input
          v-model="newTypeLabel"
          maxlength="24"
          placeholder="例如：活动获奖"
          @keyup.enter="createCustomType"
        />
        <el-button type="primary" @click="createCustomType">添加类型</el-button>
      </div>
      <p v-if="typeError" class="type-manage__error" role="alert">{{ typeError }}</p>
      <template #footer>
        <el-button type="primary" @click="typeManageOpen = false">完成</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { groupCount } from '../utils/group'
import { useViewState } from '../utils/useViewState'
import { normalizeSingleClassViewMode, useWorkspaceContext } from '../utils/workspaceContext'
import { uid, today } from '../utils/dates'
import { termOf as termOfAny, termOptions as termOptionList, termsInUse } from '../utils/term'
import { useCrud } from '../utils/useCrud'
import { applyBatchEntry, batchStudentOptions } from '../utils/batchEntry'
import { HONOR_TYPES, SINGLE_SCHOLARSHIP_TYPES, honorLevelOptions } from '../utils/constants/school'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import ActiveFilterTag from '../components/data-display/ActiveFilterTag.vue'
import BatchBar from '../components/batch/BatchBar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import ImportDialog from '../components/import/ImportDialog.vue'
import AttachmentCountButton from '../components/attachments/AttachmentCountButton.vue'
import RecordMaterialsDrawer from '../components/attachments/RecordMaterialsDrawer.vue'
import { useMaterialsDrawer } from '../utils/attachments/useMaterialsDrawer'
import { linkedRecords, roundLabel, roundsFor } from '../utils/reviewRounds'
import ReviewRoundsDrawer from '../components/review/ReviewRoundsDrawer.vue'
import ReviewTimelineStrip from '../components/review/ReviewTimelineStrip.vue'
import ClassHonorsDrawer from '../components/honor/ClassHonorsDrawer.vue'
import RecordDetailDrawer from '../components/record/RecordDetailDrawer.vue'
import {
  addHonorType,
  customHonorTypes,
  honorTypeOptions,
  removeHonorType
} from '../utils/honorTypes'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import { classStats, classGroupSort, classNameOf, EMPTY_STATS } from '../utils/classList'
import { useRouter } from 'vue-router'
import { canWriteRecords } from '../features/accessControl'

const store = useAppStore()
// 普通学生浏览身份只读：除综测本人材料外不显示任何新增/编辑/删除入口
const canEdit = computed(() => canWriteRecords({ collection: 'honor' }))
const router = useRouter()
// S-4：班委端单班口径——不渲染「按班级」，默认按荣誉奖项。
const { singleClass, className: workspaceClass } = useWorkspaceContext()
const importOpen = ref(false)
const detailOpen = ref(false)
const detailRecord = ref(null)
const detailFields = [
  { key: 'type', label: '类型' },
  { key: 'subtype', label: '子类' },
  { key: 'level', label: '等级' },
  { key: 'date', label: '日期' },
  { key: 'term', label: '学期' },
  { key: 'issuer', label: '颁发单位' },
  { key: 'notes', label: '备注' }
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
function downloadImportTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.honor)) ElMessage.success('模板已下载')
}

// 视图状态走共享存储（模块 B）：跨「按班级/按荣誉奖项」双视图一致、切页回来不丢。
// 一律用 ui.xxx（reactive 属性）。timelineOpen / timelineStudent 是抽屉临时态，保持本地。
const ui = useViewState('honor', { viewMode: singleClass ? 'type' : 'class', drillIn: '', filterTerm: '', detailTerm: '' })
const effectiveViewMode = computed({
  get: () => normalizeSingleClassViewMode(ui.viewMode, ['class', 'type'], 'type', singleClass),
  set: (value) => { ui.viewMode = value }
})
watch(effectiveViewMode, (mode) => {
  if (ui.viewMode !== mode) ui.viewMode = mode
}, { immediate: true })
const reviewRoundClass = computed(() => {
  if (singleClass) return String(workspaceClass.value || '')
  return effectiveViewMode.value === 'class' ? ui.drillIn : ''
})

// 分组页学期筛选
// 组内详情学期筛选


// 荣誉奖项展示名：单项奖学金显示子类（如精神文明奖学金），其余用 title 或 type
function honorName(record) {
  if (record.type === '单项奖学金') return record.subtype || '单项奖学金'
  return record.title || record.type
}
// 类型行：仅当类型与奖项名不同（如单项奖学金）时显示类型，级别统一由徽章标识展示，避免重复
function honorTypeLine(record) {
  if (record.type === '单项奖学金') return '单项奖学金'
  const name = record.title || record.type
  if (name === record.type) return ''
  return record.type
}

// 记录所属学期：优先用记录自带 term，否则按日期自动推断 —— 口径在 utils/term.js。
// 集合名在这里绑一次，页面里各处就不必各写一遍（写错一处 = 多出一个学期）。
const termOf = (record) => termOfAny('honor', record)
// 学期下拉 = 数据里出现过的 ∪ 按「今年」现算的（后者保证本学期一定选得到）
const termOptions = computed(() => termOptionList({ extra: termsInUse('honor', store.honor) }))
const scopedHonor = computed(() => {
  let list = store.honor.filter(r => r && r.subjectType !== 'class')
  if (ui.filterTerm) list = list.filter(r => termOf(r) === ui.filterTerm)
  if (selectedRoundId.value) list = list.filter(r => r.roundId === selectedRoundId.value)
  return list
})
const classHonorOpen = ref(false)
const typeManageOpen = ref(false)
const newTypeLabel = ref('')
const typeError = ref('')
const customTypes = computed(() => customHonorTypes(store.settings))
const classHonorCount = computed(() => store.honor.filter(r => r && r.subjectType === 'class').length)
const reviewRoundsOpen = ref(false)
const reviewRoundCount = computed(() => roundsFor(store, {
  module: 'honor',
  className: reviewRoundClass.value,
  term: ui.detailTerm || ui.filterTerm
}).length)

// 切换视图时清空钻取状态与「组内学期」。
// filterTerm 不动：它是分组**之前**的筛选，两种视图（按班级/按奖项）下都成立，
// 换了视图也还是同一批记录，清掉只会让分组数字突然变化却不知为何。
function switchView() {
  ui.drillIn = ''
  ui.detailTerm = ''
}

function openGroup(key) {
  ui.drillIn = key
  ui.detailTerm = ''
}

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'honor',
  idPrefix: 'honor',
  touch: true,
  messages: { added: '荣誉已添加', updated: '荣誉已更新' },
  subject: '荣誉记录',
  describe: (r) => [store.studentLabel(r.studentName), r.title || r.subtype || r.type].filter(Boolean).join(' · '),
  confirmText: (record) => `确定删除 ${store.studentLabel(record.studentName)} 的「${record.title || record.subtype || record.type}」吗？`,
  defaults: {
    subjectType: 'personal', studentName: '', title: '', type: '优秀团员', subtype: '', level: '', date: today(), term: '', issuer: '', notes: '', roundId: ''
  }
})

const honorRounds = computed(() => roundsFor(store, {
  module: 'honor',
  className: reviewRoundClass.value,
  term: ui.detailTerm || ui.filterTerm
}))
const selectedRoundId = ref('')
const honorTimeline = computed(() => honorRounds.value.map(round => ({
  ...round,
  linkedCount: linkedRecords(store, round.id).length
})))

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '荣誉类型', type: 'select', options: () => honorTypeOptions(store.settings) },
  { key: 'subtype', label: '单项类别', type: 'select', options: (form) => form.type === '单项奖学金' ? SINGLE_SCHOLARSHIP_TYPES : [] },
  { key: 'level', label: '级别', type: 'select', options: (form) => honorLevelOptions(form.type) },
  { key: 'title', label: '荣誉名称', type: 'input', placeholder: '如：国家奖学金 / 精神文明奖学金' },
  { key: 'date', label: '获奖日期', type: 'date' },
  { key: 'term', label: '学期', type: 'select', options: () => termOptionList(), placeholder: '留空按日期自动推断' },
  { key: 'roundId', label: '所属评议（选填）', type: 'select', options: () => honorRounds.value.map(r => ({ label: r.title, value: r.id })), placeholder: '不关联评议也可保存' },
  { key: 'issuer', label: '颁发单位', type: 'input', placeholder: '颁发单位' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

function applySettings(nextSettings) {
  store.settings = nextSettings
  store.markDirty?.('settings')
}

function createCustomType() {
  const result = addHonorType(store.settings, newTypeLabel.value)
  if (!result.ok) {
    typeError.value = result.reason
    return
  }
  applySettings(result.settings)
  newTypeLabel.value = ''
  typeError.value = ''
  ElMessage.success(`已添加荣誉类型：${result.type}`)
}

function deleteCustomType(type) {
  const result = removeHonorType(store.settings, type, store.honor)
  if (!result.ok) {
    typeError.value = result.reason
    return
  }
  applySettings(result.settings)
  typeError.value = ''
  ElMessage.success(`已删除荣誉类型：${type}`)
}

// ---- C5 批量登记荣誉 ----
// 字段就取编辑弹窗那一份（去掉「学生」）—— 同一份声明，以后加字段不会只加到一边。
// 「荣誉类型」必填：它是分组维度，批量时漏填会让这一批全落到「其他」里去。
const batchStudents = computed(() => batchStudentOptions(store))
const batchFields = formFields
  .filter(f => f.key !== 'studentName')
  .map(f => (f.key === 'type' ? { ...f, required: true } : f))

function onBatchSubmit({ names, ids, values }) {
  // 记录的形状与 useCrud 新增出来的那条一致（id + createdAt），
  // 这样批量加的和手动加的在后端、导出、统计里是同一种东西
  const created = applyBatchEntry(store, {
    collection: 'honor',
    names,
    ids,
    values,
    make: (v) => ({ ...v, id: uid('honor'), createdAt: today() })
  })
  ElMessage.success(`已为 ${created.length} 名学生登记荣誉`)
}

// ===== 分组键：两条分支各一份，分组与钻取都指着同一个键 =====
// 班级那条走 classList（「未分班」垫底、班号自然序）；奖项那条按类型展开子类
function classKey(r) { return classNameOf(store, r.studentName) }
function typeKey(r) { return r.type === '单项奖学金' ? (r.subtype || '单项奖学金') : (r.type || '其他') }

// ===== 按班级分组 =====
const classGroups = computed(() => groupCount(scopedHonor.value, classKey, { sort: classGroupSort }))

// ===== 按荣誉奖项分组（单项奖学金按子类展开） =====
const typeGroups = computed(() => groupCount(scopedHonor.value, typeKey))

const groups = computed(() => effectiveViewMode.value === 'class' ? classGroups.value : typeGroups.value)
watch(groups, (list) => {
  if (!ui.drillIn) return
  if (!list.some(group => group.key === ui.drillIn)) ui.drillIn = ''
}, { immediate: true })

const activeRecords = computed(() => {
  if (!ui.drillIn) return []
  const keyOf = effectiveViewMode.value === 'class' ? classKey : typeKey
  let list = scopedHonor.value.filter(r => keyOf(r) === ui.drillIn)
  if (ui.detailTerm) list = list.filter(r => termOf(r) === ui.detailTerm)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

/**
 * 卡片的入参：按班级分的那一层给足班级级数字（人数 / 男女 / 关注来自学生
 * 档案），按奖项分的那一层只有「有几人次」。画法统一在 ClassCard。
 */
const classStatsMap = computed(() => classStats(store))
function cardProps(g, isClass) {
  if (!isClass) return { name: g.label, count: g.count, countLabel: '人次', variant: 'group' }
  const st = classStatsMap.value.get(g.key) || EMPTY_STATS
  return {
    name: g.key,
    count: st.total,
    countLabel: '人',
    statusText: `荣誉 ${g.count} 人次`,
    statusTone: 'success'
  }
}

const drillTitle = computed(() => {
  if (!ui.drillIn) return ''
  return effectiveViewMode.value === 'class' ? `${ui.drillIn} · 荣誉记录` : `${ui.drillIn} · 获奖记录`
})

// ===== 学生荣誉时间线 =====
const timelineOpen = ref(false)
const timelineStudent = ref('')
function openTimeline(name) {
  timelineStudent.value = name
  timelineOpen.value = true
}
// 该学生全部荣誉记录（不受筛选影响），按日期升序
const timelineRecords = computed(() => {
  if (!timelineStudent.value) return []
  return store.honor
    .filter(r => r && r.subjectType !== 'class' && r.studentName === timelineStudent.value)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
})
const timelineTitle = computed(() => {
  const s = timelineStudent.value ? store.studentByName(timelineStudent.value) : null
  if (!s) return timelineStudent.value || '荣誉时间线'
  return `${s.name} · ${s.class} · ${s.gender === '女' ? '女' : '男'} 荣誉时间线`
})

const {
  open: materialsOpen,
  ownerType: materialsOwnerType,
  ownerId: materialsOwnerId,
  title: materialsTitle,
  meta: materialsMeta,
  openMaterials
} = useMaterialsDrawer()

function openHonorMaterials(record) {
  openMaterials('honor', record, honorName(record), [
    `${record.date || '未填日期'} · ${termOf(record) || '未分学期'}`,
    [record.level, record.type].filter(Boolean).join(' · ')
  ].filter(Boolean))
}
</script>

<style scoped>
.honor-view { max-width: var(--content-max-wide); margin: 0 auto; }

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */

/* .honor-groups / .honor-group-card 于 2026-10-07 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与另外七页逐字相同）。 */

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* 记录列表 */
.honor-list { display: flex; flex-direction: column; gap: 8px; }
.honor-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); cursor: pointer; }
.honor-item:hover { background: var(--card-2, #fafafa); }
.honor-item__info { flex: 1; min-width: 0; }
.honor-item__title { font-size: 14px; font-weight: 600; color: var(--text-1); }
.honor-item__type { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.honor-item__issuer { font-size: 12px; color: var(--text-mute); min-width: 120px; }
.honor-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.honor-item__term { display: block; font-size: 11px; color: var(--text-3); margin-top: 2px; }
.honor-item__actions { display: flex; gap: 4px; }

/* 荣誉时间线 */
.honor-tl-card {
  border: 1px solid var(--line-2);
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--card, #fff);
}
.honor-tl-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.honor-tl-title { font-size: 14px; font-weight: 600; color: var(--text-1); }
.honor-tl-line { font-size: 13px; color: var(--text-2); margin-top: 6px; }
.honor-tl-notes { font-size: 12px; color: var(--text-3); margin-top: 4px; line-height: 1.5; }

.type-manage__lead {
  margin: 0 0 14px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  line-height: 1.6;
}
.type-manage__builtins {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--card-2);
}
.type-manage__label {
  margin-right: 4px;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--weight-sb);
}
.type-manage__list {
  display: grid;
  gap: 4px;
  margin: 12px 0;
}
.type-manage__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 36px;
  padding: 4px 8px 4px 12px;
  border-bottom: 1px solid var(--line-2);
}
.type-manage__empty {
  margin: 4px 0;
  color: var(--text-3);
  font-size: var(--fs-sm);
}
.type-manage__add {
  display: flex;
  gap: 8px;
}
.type-manage__error {
  margin: 8px 0 0;
  color: var(--danger-ink);
  font-size: var(--fs-xs);
}
</style>
