/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="comp-view">
    <PageHeader title="科创竞赛" />
    <ListToolbar>
      <template #filters>
        <el-radio-group v-model="viewTab" size="small" @change="switchTab">
          <el-radio-button value="competitions">赛事</el-radio-button>
          <el-radio-button value="awards">获奖</el-radio-button>
          <el-radio-button value="works">成果</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button size="small" @click="importOpen = true">
          <el-icon><Upload /></el-icon> 导入
        </el-button>
        <el-button size="small" @click="exportCurrentCsv">导出</el-button>
        <el-button link size="small" type="primary" @click="downloadImportTemplate">模板</el-button>
        <el-button type="primary" @click="viewTab === 'competitions' ? openAddComp() : viewTab === 'awards' ? openAddAward() : openAddWork()">
          <el-icon><Plus /></el-icon> {{ viewTab === 'competitions' ? '新增赛事' : viewTab === 'awards' ? '新增获奖' : '新增成果' }}
        </el-button>
      </template>
    </ListToolbar>

    <!-- 赛事列表 -->
    <el-card v-if="viewTab === 'competitions'" shadow="hover">
      <div v-if="store.comp.length" class="comp-list">
        <div v-for="record in sortedComps" :key="record.id" class="comp-item">
          <!-- 赛事名就是详情入口（7F）。整行可点看着更省事，但行里有「编辑」「删除」
               两个按钮，把整行做成按钮会变成按钮套按钮 —— 键盘和读屏都读不清。
               所以只把名字本身做成可达的入口，与政策库同一条口径。 -->
          <div class="comp-item__info">
            <div class="comp-item__name">
              <span
                class="comp-item__open"
                role="button"
                tabindex="0"
                :aria-label="`查看详情：${record.name}`"
                v-activate
                @click="openCompDetail(record)"
              >{{ record.name }}</span>
              <CompClassTag v-if="record.compClass" :code="record.compClass" />
            </div>
            <div class="comp-item__meta">
              <span>{{ record.level }}</span>
              <span>· {{ record.organizer || '未指定' }}</span>
              <!-- 这两个只说**记录上填了没有**，不断言文件在不在本机 ——
                   文件在不在要看 comp-files 的清单，那件事在详情抽屉里说。 -->
              <span v-if="record.notice" class="comp-item__tag" title="这条记录挂了通知文件">
                <el-icon><Paperclip /></el-icon>通知文件
              </span>
              <span v-if="record.url" class="comp-item__tag" title="这条记录填了官网链接">
                <el-icon><Link /></el-icon>官网
              </span>
            </div>
            <div v-if="record.date" class="comp-item__date">{{ record.date }}</div>
          </div>
          <StatusBadge :label="record.status || '进行中'" :variant="record.status === '已结束' ? 'info' : 'warning'" />
          <div class="comp-item__actions">
            <el-button link size="small" @click="openCompDetail(record)">详情</el-button>
            <el-button link size="small" @click="openEditComp(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDeleteComp(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Medal" title="暂无赛事" description="点击上方按钮新增赛事">
        <template #action><el-button type="primary" @click="openAddComp">新增赛事</el-button></template>
      </EmptyState>
    </el-card>

    <!-- 获奖：双视图卡片 -->
    <template v-else-if="viewTab === 'awards'">
      <div class="award-toolbar">
        <el-select v-if="!drillIn" v-model="filterTerm" placeholder="学期" aria-label="学期" clearable size="small" style="width: 200px">
          <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-radio-group v-model="viewMode" size="small" @change="switchView">
          <el-radio-button v-if="!singleClass" value="class">按班级</el-radio-button>
          <el-radio-button value="comp">按赛事</el-radio-button>
        </el-radio-group>
        <el-button v-if="!singleClass" size="small" :type="onlyMissingMaterials ? 'primary' : ''" plain @click="onlyMissingMaterials = !onlyMissingMaterials">
          缺材料筛选
        </el-button>
      </div>

      <!-- C5：批量登记获奖（多选学生 → 同一场比赛的同一档次） -->
      <BatchBar
        :student-options="batchStudents"
        :fields="batchAwardFields"
        title="批量登记获奖"
        @submit="onBatchAwardSubmit"
      />

      <!-- 分组卡片 -->
      <ClassGrid v-if="!singleClass && !drillIn" class="comp-groups">
        <ClassCard
          v-for="g in groups"
          :key="g.key"
          v-activate
          v-bind="cardProps(g, viewMode === 'class', '获奖')"
          @click="openGroup(g.key)"
        />
        <EmptyState v-if="!groups.length" icon="Trophy" title="暂无获奖记录" description="点击右上角按钮新增获奖">
          <template #action><el-button type="primary" @click="openAddAward">新增获奖</el-button></template>
        </EmptyState>
      </ClassGrid>

      <!-- 组内记录 -->
      <template v-else>
        <div v-if="!singleClass" class="sub-back">
          <el-button link @click="drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回{{ viewMode === 'class' ? '班级列表' : '赛事列表' }}</el-button>
          <span class="sub-back__title">{{ drillTitle }}</span>
          <!-- 分组页的学期筛选钻进来了仍在生效（scopedAwards 先被它收窄），
               而它的下拉只在分组页画 —— 这里必须标出来，否则名单会莫名少一半 -->
          <ActiveFilterTag label="学期" :value="drillIn ? filterTerm : ''" @clear="filterTerm = ''" />
          <el-select v-model="detailTerm" placeholder="学期" aria-label="学期" clearable size="small" style="width: 200px; margin-left: auto">
            <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
          </el-select>
        </div>
        <el-card shadow="hover">
          <div v-if="activeRecords.length" class="comp-list">
            <div
              v-for="record in activeRecords"
              :key="record.id"
              class="comp-item"
              title="点击查看获奖详情"
              v-activate @click="openAwardDetail(record)"
            >
              <AvatarChip :name="record.studentName" size="small" />
              <span v-if="record.authorOrder" class="author-tag">{{ record.authorOrder }}</span>
              <div class="comp-item__info">
                <div class="comp-item__name">
                  {{ record.compName }}
                  <CompClassTag v-if="compClassOf(record.compName)" :code="compClassOf(record.compName)" />
                </div>
                <div class="comp-item__meta">{{ awardLabel(record) }}</div>
              </div>
              <div class="comp-item__date">
                {{ record.date }}
                <span v-if="termOf(record)" class="comp-item__term">{{ termOf(record) }}</span>
              </div>
              <div class="comp-item__actions" @click.stop>
                <AttachmentCountButton owner-type="comp.award" :owner-id="record.id" hide-when-empty @open="openAwardMaterials(record)" />
                <el-button link size="small" @click="openAwardDetail(record)">详情</el-button>
                <el-button link size="small" @click="openTimeline(record.studentName)">时间线</el-button>
                <el-button link size="small" @click="openEditAward(record)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDeleteAward(record)">删除</el-button>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="Trophy" title="暂无记录" description="点击上方按钮新增获奖">
            <template #action><el-button type="primary" @click="openAddAward">新增获奖</el-button></template>
          </EmptyState>
        </el-card>
      </template>
    </template>

    <!-- 成果：双视图卡片（按班级 / 按成果类型） -->
    <template v-else>
      <div class="award-toolbar">
        <el-select v-if="!worksDrillIn" v-model="worksFilterTerm" placeholder="学期" aria-label="学期" clearable size="small" style="width: 200px">
          <el-option v-for="t in worksTermOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-radio-group v-model="worksViewMode" size="small" @change="switchWorksView">
          <el-radio-button v-if="!singleClass" value="class">按班级</el-radio-button>
          <el-radio-button value="type">按成果类型</el-radio-button>
        </el-radio-group>
        <el-button v-if="!singleClass" size="small" :type="onlyMissingMaterials ? 'primary' : ''" plain @click="onlyMissingMaterials = !onlyMissingMaterials">
          缺材料筛选
        </el-button>
      </div>

      <!-- C5：批量登记成果（多选学生 → 同一类成果） -->
      <BatchBar
        :student-options="batchStudents"
        :fields="batchWorkFields"
        title="批量登记成果"
        @submit="onBatchWorkSubmit"
      />

      <!-- 分组卡片 -->
      <ClassGrid v-if="!singleClass && !worksDrillIn" class="comp-groups">
        <ClassCard
          v-for="g in worksGroups"
          :key="g.key"
          v-activate
          v-bind="cardProps(g, worksViewMode === 'class', '成果', '项')"
          @click="openWorksGroup(g.key)"
        />
        <EmptyState v-if="!worksGroups.length" icon="Document" title="暂无科创成果" description="点击右上角按钮新增成果">
          <template #action><el-button type="primary" @click="openAddWork">新增成果</el-button></template>
        </EmptyState>
      </ClassGrid>

      <!-- 组内记录 -->
      <template v-else>
        <div v-if="!singleClass" class="sub-back">
          <el-button link @click="worksDrillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回{{ worksViewMode === 'class' ? '班级列表' : '类型列表' }}</el-button>
          <span class="sub-back__title">{{ worksDrillTitle }}</span>
          <!-- 同上：成果页那份学期筛选钻进来了也还在生效 -->
          <ActiveFilterTag label="学期" :value="worksDrillIn ? worksFilterTerm : ''" @clear="worksFilterTerm = ''" />
          <el-select v-model="worksDetailTerm" placeholder="学期" aria-label="学期" clearable size="small" style="width: 200px; margin-left: auto">
            <el-option v-for="t in worksTermOptions" :key="t" :label="t" :value="t" />
          </el-select>
        </div>
        <el-card shadow="hover">
          <div v-if="activeWorks.length" class="comp-list">
            <div
              v-for="record in activeWorks"
              :key="record.id"
              class="comp-item"
              title="点击查看成果详情"
              v-activate @click="openWorkDetail(record)"
            >
              <AvatarChip :name="record.studentName" size="small" />
              <div class="comp-item__info">
                <div class="comp-item__name">{{ record.title }}</div>
                <div class="comp-item__meta">{{ workLabel(record) }}</div>
              </div>
              <div class="comp-item__date">
                {{ record.date }}
                <span v-if="worksTermOf(record)" class="comp-item__term">{{ worksTermOf(record) }}</span>
              </div>
              <div class="comp-item__actions" @click.stop>
                <AttachmentCountButton owner-type="comp.work" :owner-id="record.id" hide-when-empty @open="openWorkMaterials(record)" />
                <el-button link size="small" @click="openWorkDetail(record)">详情</el-button>
                <el-button link size="small" @click="openTimeline(record.studentName)">时间线</el-button>
                <el-button link size="small" @click="openEditWork(record)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDeleteWork(record)">删除</el-button>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="Document" title="暂无记录" description="点击上方按钮新增成果">
            <template #action><el-button type="primary" @click="openAddWork">新增成果</el-button></template>
          </EmptyState>
        </el-card>
        <el-card v-if="detailRecord" shadow="never" class="comp-inline-detail">
          <div class="comp-inline-detail__head">
            <div>
              <span class="comp-inline-detail__kicker">{{ detailKind === 'award' ? '获奖详情' : '成果详情' }}</span>
              <h3>{{ detailKind === 'award' ? (detailRecord.compName || '获奖') : (detailRecord.title || '成果') }}</h3>
            </div>
            <el-button link @click="detailRecord = null">收起</el-button>
          </div>
          <div class="comp-inline-detail__grid">
            <div v-for="field in detailFields" :key="field.key" class="comp-inline-detail__item">
              <span>{{ field.label }}</span>
              <strong>{{ detailRecord[field.key] || '—' }}</strong>
            </div>
          </div>
          <div class="comp-inline-detail__actions">
            <el-button size="small" @click="openTimeline(detailRecord.studentName)">时间线</el-button>
            <el-button size="small" @click="detailKind === 'award' ? openEditAward(detailRecord) : openEditWork(detailRecord)">编辑</el-button>
            <el-button size="small" type="danger" @click="detailKind === 'award' ? confirmDeleteAward(detailRecord) : confirmDeleteWork(detailRecord)">删除</el-button>
          </div>
        </el-card>
      </template>
    </template>

    <!-- 学生获奖与成果时间线抽屉 -->
    <el-drawer v-model="timelineOpen" :title="timelineTitle" size="480px">
      <el-timeline v-if="timelineRecords.length">
        <el-timeline-item
          v-for="r in timelineRecords"
          :key="r.id"
          :timestamp="`${r.date} · ${r.term || '未分学期'}`"
          placement="top"
        >
          <div class="honor-tl-card">
            <div class="honor-tl-top">
              <span class="honor-tl-title">
                {{ r.title }}
                <CompClassTag v-if="r.kind === '竞赛获奖' && compClassOf(r.title)" :code="compClassOf(r.title)" />
              </span>
              <StatusBadge :label="r.kind" :variant="r.kind === '竞赛获奖' ? 'success' : 'info'" />
              <AttachmentCountButton :owner-type="r.ownerType" :owner-id="r.ownerId" @open="openCompMaterials(r)" />
            </div>
            <div class="honor-tl-line">{{ r.detail }}</div>
            <div v-if="r.notes" class="honor-tl-notes">{{ r.notes }}</div>
          </div>
        </el-timeline-item>
      </el-timeline>
      <EmptyState v-else icon="Trophy" title="暂无获奖或成果记录" description="该学生还没有科创获奖或成果记录" />
    </el-drawer>

    <!-- 赛事详情（批次七 · 7F）：类别徽标 / 通知文件 / 官网链接 三样并列。
         改的是 store.comp 里那条记录本身，列表上的徽标与两个小标会自动跟着变，
         所以这里不需要再听什么事件。 -->
    <CompDetailDrawer v-model="compDetailOpen" :record="compDetailRecord" />
    <RecordMaterialsDrawer
      v-model="materialsOpen"
      :owner-type="materialsOwnerType"
      :owner-id="materialsOwnerId"
      :title="materialsTitle"
      :meta="materialsMeta"
    />

    <EditorModal ref="compEditorRef" :title="editingCompId ? '编辑赛事' : '新增赛事'" :fields="compFormFields" :model-value="compFormData" @submit="onCompSubmit" />
    <EditorModal ref="awardEditorRef" :title="editingAwardId ? '编辑获奖' : '新增获奖'" :fields="awardFormFields" :model-value="awardFormData" @submit="onAwardSubmit" />
    <EditorModal ref="workEditorRef" :title="editingWorkId ? '编辑成果' : '新增成果'" :fields="workFormFields" :model-value="workFormData" @submit="onWorkSubmit" />
    <ImportDialog v-if="importSheet" v-model="importOpen" :collection="importCollection" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { groupCount } from '../utils/group'
import { uid, today } from '../utils/dates'
import { termOf as termOfAny, termOptions as termOptionList, termsInUse } from '../utils/term'
import { useCrud } from '../utils/useCrud'
import { applyBatchEntry, batchStudentOptions } from '../utils/batchEntry'
import {
  COMP_LEVELS, COMP_GRADES, COMP_CLASSES, COMP_WORK_TYPES, AUTHOR_ORDERS, COMP_STATUS
} from '../utils/constants/status'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import ActiveFilterTag from '../components/data-display/ActiveFilterTag.vue'
import BatchBar from '../components/batch/BatchBar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import CompClassTag from '../components/comp/CompClassTag.vue'
import CompDetailDrawer from '../components/comp/CompDetailDrawer.vue'
import AttachmentCountButton from '../components/attachments/AttachmentCountButton.vue'
import RecordMaterialsDrawer from '../components/attachments/RecordMaterialsDrawer.vue'
import { useMaterialsDrawer } from '../utils/attachments/useMaterialsDrawer'
import { hasMissingMaterials } from '../utils/attachments/filter'
import ImportDialog from '../components/import/ImportDialog.vue'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import { DATA_SHEETS } from '../utils/dataSheets'
import { exportCSV } from '../utils/exportSheets'
import { confirmExport } from '../utils/exportGuard'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import { classStats, classGroupSort, classNameOf, EMPTY_STATS } from '../utils/classList'
import { useWorkspaceCapabilities } from '../utils/workspaceContext'

const store = useAppStore()
const { singleClass } = useWorkspaceCapabilities()

const filterClass = ref('')
function compClassOf(compName) {
  const c = store.comp.find(x => x.name === compName)
  return c?.compClass || ''
}
const viewTab = ref('competitions')
const importOpen = ref(false)
const importCollection = computed(() => (
  viewTab.value === 'competitions' ? 'comp' : viewTab.value === 'awards' ? 'comp_awards' : 'comp_works'
))
const importSheet = computed(() => DATA_SHEETS[importCollection.value] || null)
function downloadImportTemplate() {
  if (importSheet.value && downloadSheetTemplate(importSheet.value)) ElMessage.success('模板已下载')
}

/** 当前页签导出：获奖/成果额外带上队友备注。 */
async function exportCurrentCsv() {
  const sheet = importSheet.value
  if (!sheet) return
  const records = viewTab.value === 'competitions'
    ? store.comp
    : viewTab.value === 'awards' ? scopedAwards.value : scopedWorks.value
  const ok = await confirmExport({
    scope: `${sheet.label}（当前页签）`,
    count: (records || []).length,
    sensitiveFields: [],
    masked: false
  })
  if (!ok) return
  const extra = viewTab.value === 'awards' || viewTab.value === 'works'
    ? [{ key: 'teammates', label: '队友备注' }]
    : []
  const fields = [...(sheet.export || []), ...extra]
  exportCSV(
    sheet.label,
    fields.map(f => f.label),
    (records || []).map(r => fields.map(f => r[f.key] ?? ''))
  )
  ElMessage.success(`已导出 ${records.length} 条${sheet.label}`)
}

// ===== 赛事详情（批次七 · 7F）=====
// 抽屉拿到的就是 store.comp 里那条记录**本身**（不是副本）：上传/替换/移除通知文件
// 都是直接改它，列表上的徽标和两个小标跟着响应式更新，不需要再同步一次。
const compDetailOpen = ref(false)
const compDetailRecord = ref(null)
function openCompDetail(record) {
  compDetailRecord.value = record
  compDetailOpen.value = true
}

// ===== 获奖/成果记录详情（C0 详情入口）=====
const detailRecord = ref(null)
const detailKind = ref('award')
const awardDetailFields = [
  { key: 'compName', label: '竞赛/项目' },
  { key: 'type', label: '奖项类型' },
  { key: 'level', label: '奖项等级' },
  { key: 'authorOrder', label: '作者次序' },
  { key: 'date', label: '日期' },
  { key: 'notes', label: '备注' }
]
const workDetailFields = [
  { key: 'title', label: '成果名称' },
  { key: 'workType', label: '成果类型' },
  { key: 'authorOrder', label: '作者次序' },
  { key: 'date', label: '日期' },
  { key: 'notes', label: '备注' }
]
const detailFields = computed(() => (detailKind.value === 'award' ? awardDetailFields : workDetailFields))
function openAwardDetail(record) {
  detailKind.value = 'award'
  detailRecord.value = record
}
function openWorkDetail(record) {
  detailKind.value = 'work'
  detailRecord.value = record
}

// 获奖双视图（S-3：班委端单班口径，默认按赛事，不渲染按班级）
const viewMode = ref(singleClass ? 'comp' : 'class')
const drillIn = ref('')
const filterTerm = ref('')
const detailTerm = ref('')

// 成果双视图
const worksViewMode = ref(singleClass ? 'type' : 'class')
const worksDrillIn = ref('')
const worksFilterTerm = ref('')
const worksDetailTerm = ref('')

function switchTab() {
  viewMode.value = 'class'
  drillIn.value = ''
  filterTerm.value = ''
  detailTerm.value = ''
  worksViewMode.value = 'class'
  worksDrillIn.value = ''
  worksFilterTerm.value = ''
  worksDetailTerm.value = ''
  timelineOpen.value = false
  compDetailOpen.value = false
  detailRecord.value = null
}
function switchView() {
  drillIn.value = ''
  detailTerm.value = ''
}
function switchWorksView() {
  worksDrillIn.value = ''
  worksDetailTerm.value = ''
}
function openGroup(key) {
  drillIn.value = key
  detailTerm.value = ''
}
function openWorksGroup(key) {
  worksDrillIn.value = key
  worksDetailTerm.value = ''
}

// 记录所属学期：口径在 utils/term.js（同一个页面里竞赛与成果各绑一次集合名）
const termOf = (record) => termOfAny('compAwards', record)
// 学期下拉 = 数据里出现过的 ∪ 按「今年」现算的（后者保证本学期一定选得到）
const termOptions = computed(() => termOptionList({ extra: termsInUse('compAwards', store.comp_awards) }))
const scopedAwards = computed(() => {
  let list = store.comp_awards
  if (filterTerm.value) list = list.filter(r => termOf(r) === filterTerm.value)
  if (onlyMissingMaterials.value) list = list.filter(r => hasMissingMaterials(store, 'comp.award', r.id))
  return list
})
const onlyMissingMaterials = ref(false)

// 奖项展示：国家级 · 一等奖
function awardLabel(record) {
  return [record.awardLevel, record.awardGrade].filter(Boolean).join(' · ')
}

// 一个页面两个实体，用解构重命名把两套 CRUD 分开
const {
  editorRef: compEditorRef, editingId: editingCompId, formData: compFormData,
  openAdd: openAddComp, openEdit: openEditComp, onSubmit: onCompSubmit, confirmDelete: confirmDeleteComp
} = useCrud(store, {
  collection: 'comp',
  idPrefix: 'comp',
  messages: { added: '赛事已添加', updated: '赛事已更新' },
  subject: '赛事',
  defaults: {
    name: '', compClass: '', level: '校级', organizer: '', date: '', status: '进行中',
    // 7F：官网链接（自由文本，详情抽屉里只在是 http/https 时才做成链接）。
    // `notice` 是通知文件，**不在这个表单里** —— 弹窗没有"文件"这一档字段，
    // 上传入口在详情抽屉（与政策附件同一个位置）。
    url: '', notice: null, notes: ''
  }
})

const {
  editorRef: awardEditorRef, editingId: editingAwardId, formData: awardFormData,
  openAdd: openAddAward, openEdit: openEditAward, onSubmit: onAwardSubmit, confirmDelete: confirmDeleteAward
} = useCrud(store, {
  collection: 'comp_awards',
  idPrefix: 'caw',
  messages: { added: '获奖已添加', updated: '获奖已更新' },
  subject: '获奖记录',
  describe: (r) => [r.studentName, r.compName].filter(Boolean).join(' · '),
  defaults: { studentName: '', authorOrder: '', compName: '', awardLevel: '校级', awardGrade: '', date: today(), term: '', notes: '' }
})

// 科创的四组枚举原先就写在本地，档案抽屉里又各写了一份 —— 一份在页面、
// 一份在抽屉，正是"栏目页选得到、档案里选不到"的老毛病。都搬进 constants/status.js。

const compFormFields = [
  { key: 'name', label: '赛事名称', type: 'input', placeholder: '赛事名称' },
  { key: 'compClass', label: '竞赛类别', type: 'select', options: COMP_CLASSES, placeholder: '如 A1、B2、C3' },
  { key: 'level', label: '级别', type: 'select', options: COMP_LEVELS },
  { key: 'organizer', label: '主办方', type: 'input', placeholder: '主办单位' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'status', label: '状态', type: 'select', options: COMP_STATUS },
  // 7F：官网链接。**不做格式校验、不拦保存** —— 这里只是一个记事本格子，
  // 真正的判断在详情抽屉里（不是 http/https 就原样显示成文字，不放 href）。
  // 在录入这一步拦下来，用户得先搞明白我们的规矩才能存下他手上的信息。
  { key: 'url', label: '官网链接', type: 'input', placeholder: 'https://…（没有就留空）' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const awardFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'authorOrder', label: '作者次序', type: 'select', options: AUTHOR_ORDERS },
  { key: 'compName', label: '赛事', type: 'input', placeholder: '赛事名称' },
  { key: 'awardLevel', label: '获奖级别', type: 'select', options: COMP_LEVELS },
  { key: 'awardGrade', label: '获奖等级', type: 'select', options: COMP_GRADES },
  { key: 'date', label: '获奖日期', type: 'date' },
  { key: 'term', label: '学期', type: 'select', options: () => termOptionList(), placeholder: '留空按日期自动推断' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 成果 CRUD
const {
  editorRef: workEditorRef, editingId: editingWorkId, formData: workFormData,
  openAdd: openAddWork, openEdit: openEditWork, onSubmit: onWorkSubmit, confirmDelete: confirmDeleteWork
} = useCrud(store, {
  collection: 'comp_works',
  idPrefix: 'cwk',
  messages: { added: '成果已添加', updated: '成果已更新' },
  subject: '成果记录',
  describe: (r) => [r.studentName, r.title].filter(Boolean).join(' · '),
  defaults: { studentName: '', type: '论文', title: '', level: '校级', date: today(), term: '', notes: '' }
})

const workFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '成果类型', type: 'select', options: COMP_WORK_TYPES },
  { key: 'title', label: '成果名称', type: 'input', placeholder: '论文/专利/软著名称' },
  { key: 'level', label: '级别', type: 'select', options: COMP_LEVELS, hidden: (form) => form.type === '论文' },
  { key: 'date', label: '成果日期', type: 'date' },
  { key: 'term', label: '学期', type: 'select', options: () => termOptionList(), placeholder: '留空按日期自动推断' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2, placeholder: '论文可填写分区（如 SCI 一区、中文核心），其余填写备注' }
]

// ---- C5 批量登记获奖 / 成果 ----
// 字段取编辑弹窗那一份（去掉「学生」）。只把**分组维度**标成必填 ——
// 获奖是「赛事」、成果是「成果类型」：它们在分组页上是卡片名字，漏填会让
// 这一批全落到「其他」里去，而那一页上看不出是哪一批出的问题。
// 其余字段一律不强制：「同一场比赛各人的等级不同」「各人有各自的论文题目」
// 都是常态，硬性要求公共值反而逼着用户去填一个假值。
const batchStudents = computed(() => batchStudentOptions(store))

const batchAwardFields = awardFormFields
  .filter(f => f.key !== 'studentName')
  .map(f => (f.key === 'compName' ? { ...f, required: true } : f))

const batchWorkFields = workFormFields
  .filter(f => f.key !== 'studentName')
  .map(f => (f.key === 'type' ? { ...f, required: true } : f))

function onBatchAwardSubmit({ names, ids, values }) {
  const created = applyBatchEntry(store, {
    collection: 'comp_awards',
    names,
    ids,
    values,
    make: (v) => ({ ...v, id: uid('caw'), createdAt: today() })
  })
  ElMessage.success(`已为 ${created.length} 名学生登记获奖`)
}

function onBatchWorkSubmit({ names, ids, values }) {
  const created = applyBatchEntry(store, {
    collection: 'comp_works',
    names,
    ids,
    values,
    make: (v) => ({ ...v, id: uid('cwk'), createdAt: today() })
  })
  ElMessage.success(`已为 ${created.length} 名学生登记成果`)
}

const sortedComps = computed(() => {
  let list = [...store.comp]
  if (filterClass.value) list = list.filter(c => store.classOf(c.studentName) === filterClass.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// ===== 获奖按班级分组 =====
// 班级那条口径走 classList 那一份（「未分班」垫底、班号自然序）
function classKey(r) { return classNameOf(store, r.studentName) }
const classGroups = computed(() => groupCount(scopedAwards.value, classKey, { sort: classGroupSort }))

// ===== 获奖按赛事分组 =====
const compGroups = computed(() => groupCount(scopedAwards.value, (r) => r.compName || '未注明赛事'))

const groups = computed(() => viewMode.value === 'class' ? classGroups.value : compGroups.value)

const activeRecords = computed(() => {
  // Q-3：班委端不分层——本班全部获奖按学号平铺。
  if (singleClass) {
    const noOf = (/** @type {any} */ r) => String(store.studentByName(r.studentName)?.studentNo || 'zzzz')
    let list = scopedAwards.value
    if (detailTerm.value) list = list.filter(r => termOf(r) === detailTerm.value)
    return [...list].sort((a, b) => noOf(a).localeCompare(noOf(b), 'zh-Hans-CN', { numeric: true }))
  }
  if (!drillIn.value) return []
  const keyOf = viewMode.value === 'class' ? classKey : (r) => r.compName || '未注明赛事'
  let list = scopedAwards.value.filter(r => keyOf(r) === drillIn.value)
  if (detailTerm.value) list = list.filter(r => termOf(r) === detailTerm.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

/**
 * 卡片的入参：按班级分的那一层给足班级级数字（人数 / 男女 / 关注来自学生
 * 档案），按赛事 / 类型分的那一层只有「有几条」。画法统一在 ClassCard
 * （本页此前那份 `.comp-group-card` 与另外七页逐字相同）。
 *
 * `word` / `unit` 由调用方给：获奖是「N 人次」，成果是「N 项」。
 */
const classStatsMap = computed(() => classStats(store))
function cardProps(g, isClass, word, unit = '人次') {
  if (!isClass) return { name: g.label, count: g.count, countLabel: unit, variant: 'group' }
  const st = classStatsMap.value.get(g.key) || EMPTY_STATS
  return {
    name: g.key,
    count: st.total,
    countLabel: '人',
    statusText: `${word} ${g.count} ${unit}`,
    statusTone: 'info'
  }
}

const drillTitle = computed(() => {
  if (!drillIn.value) return ''
  return viewMode.value === 'class' ? `${drillIn.value} · 获奖记录` : `${drillIn.value} · 获奖名单`
})

// ===== 成果：学期推断与分组 =====
const worksTermOf = (record) => termOfAny('compWorks', record)
const worksTermOptions = computed(() => termOptionList({ extra: termsInUse('compWorks', store.comp_works) }))
const scopedWorks = computed(() => {
  let list = store.comp_works
  if (worksFilterTerm.value) list = list.filter(r => worksTermOf(r) === worksFilterTerm.value)
  if (onlyMissingMaterials.value) list = list.filter(r => hasMissingMaterials(store, 'comp.work', r.id))
  return list
})
const worksClassGroups = computed(() => groupCount(scopedWorks.value, classKey, { sort: classGroupSort }))
const worksTypeGroups = computed(() => groupCount(scopedWorks.value, (r) => r.type || '未分类'))
const worksGroups = computed(() => worksViewMode.value === 'class' ? worksClassGroups.value : worksTypeGroups.value)
const activeWorks = computed(() => {
  // Q-3：班委端成果同样平铺（按学号）。
  if (singleClass) {
    const noOf = (/** @type {any} */ r) => String(store.studentByName(r.studentName)?.studentNo || 'zzzz')
    let list = scopedWorks.value
    if (worksDetailTerm.value) list = list.filter(r => worksTermOf(r) === worksDetailTerm.value)
    return [...list].sort((a, b) => noOf(a).localeCompare(noOf(b), 'zh-Hans-CN', { numeric: true }))
  }
  if (!worksDrillIn.value) return []
  const keyOf = worksViewMode.value === 'class' ? classKey : (r) => r.type || '未分类'
  let list = scopedWorks.value.filter(r => keyOf(r) === worksDrillIn.value)
  if (worksDetailTerm.value) list = list.filter(r => worksTermOf(r) === worksDetailTerm.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})
const worksDrillTitle = computed(() => {
  if (!worksDrillIn.value) return ''
  return worksViewMode.value === 'class' ? `${worksDrillIn.value} · 成果记录` : `${worksDrillIn.value} · 成果名单`
})

// 成果展示：论文无级别（备注可写分区），专利/软著显示级别
function workLabel(record) {
  if (record.type === '论文') return record.notes || '论文'
  return [record.type, record.level].filter(Boolean).join(' · ')
}

// ===== 学生获奖与成果时间线 =====
const timelineOpen = ref(false)
const timelineStudent = ref('')
function openTimeline(name) {
  timelineStudent.value = name
  timelineOpen.value = true
}
const timelineRecords = computed(() => {
  if (!timelineStudent.value) return []
  const s = timelineStudent.value
  const awards = store.comp_awards.filter(r => r.studentName === s).map(r => ({
    id: `a_${r.id}`,
    ownerType: 'comp.award',
    ownerId: r.id,
    date: r.date,
    term: termOfAny('compAwards', r),
    kind: '竞赛获奖',
    title: r.compName,
    detail: [r.authorOrder, awardLabel(r)].filter(Boolean).join(' · '),
    notes: r.notes
  }))
  const works = store.comp_works.filter(r => r.studentName === s).map(r => ({
    id: `w_${r.id}`,
    ownerType: 'comp.work',
    ownerId: r.id,
    date: r.date,
    term: termOfAny('compWorks', r),
    kind: r.type,
    title: r.title,
    detail: workLabel(r),
    notes: r.notes
  }))
  return [...awards, ...works].sort((a, b) => String(b.date).localeCompare(String(a.date)))
})
const timelineTitle = computed(() => {
  const s = timelineStudent.value ? store.studentByName(timelineStudent.value) : null
  if (!s) return `${timelineStudent.value || ''} 科创时间线`
  return `${s.name} · ${s.class} · ${s.gender === '女' ? '女' : '男'} 科创时间线`
})

const {
  open: materialsOpen,
  ownerType: materialsOwnerType,
  ownerId: materialsOwnerId,
  title: materialsTitle,
  meta: materialsMeta,
  openMaterials
} = useMaterialsDrawer()

function openCompMaterials(record) {
  openMaterials(record.ownerType, { id: record.ownerId }, record.title, [
    `${record.date || '未填日期'} · ${record.term || '未分学期'}`,
    record.kind,
    record.detail
  ].filter(Boolean))
}

function openAwardMaterials(record) {
  openCompMaterials({
    ownerType: 'comp.award',
    ownerId: record.id,
    title: record.compName,
    date: record.date,
    term: termOf(record),
    kind: '竞赛获奖',
    detail: awardLabel(record)
  })
}

function openWorkMaterials(record) {
  openCompMaterials({
    ownerType: 'comp.work',
    ownerId: record.id,
    title: record.title,
    date: record.date,
    term: worksTermOf(record),
    kind: record.type || '科创成果',
    detail: workLabel(record)
  })
}
</script>

<style scoped>
.comp-view { max-width: var(--content-max-wide); margin: 0 auto; }

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */

.award-toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }

/* .comp-groups / .comp-group-card 于 2026-10-07 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与另外七页逐字相同）。 */
/* .comp-groups / .comp-group-card 于 2026-10-07 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与另外七页逐字相同）。 */

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* 记录列表 */
.comp-list { display: flex; flex-direction: column; gap: 8px; }
.comp-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.comp-inline-detail { margin-top: 12px; }
.comp-inline-detail__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.comp-inline-detail__kicker { color: var(--text-3); font-size: var(--fs-2xs); }
.comp-inline-detail__head h3 { margin: 2px 0 0; color: var(--text-1); font-size: var(--fs-h3); }
.comp-inline-detail__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px 16px; margin-top: 12px; }
.comp-inline-detail__item { display: flex; flex-direction: column; gap: 2px; }
.comp-inline-detail__item span { color: var(--text-3); font-size: var(--fs-2xs); }
.comp-inline-detail__item strong { color: var(--text-1); font-size: var(--fs-sm); font-weight: 600; }
.comp-inline-detail__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.comp-item:hover { background: var(--card-2, #fafafa); }
.comp-item__info { flex: 1; min-width: 0; }
.comp-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.comp-item__meta { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.comp-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.comp-item__term { display: block; font-size: 11px; color: var(--text-3); margin-top: 2px; }
.comp-item__actions { display: flex; gap: 4px; }

/* 赛事名就是详情入口（键盘走到这里要和鼠标悬停一样看得出来） */
.comp-item__open { cursor: pointer; }
.comp-item__open:hover { color: var(--accent); text-decoration: underline; }
.comp-item__open:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }

/* 「挂了通知文件 / 填了官网」两个小标。**只说记录上填了没有**，
   不断言文件在不在本机（那要看 comp-files 的清单，详情抽屉里说）。 */
.comp-item__tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 6px;
  color: var(--text-3);
}

/* 竞赛类别徽标的样式在 components/comp/CompClassTag.vue 里（一处定义、四处使用） */
.author-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  font-size: 12px;
  color: var(--text-2);
  background: var(--card-2, #fafafa);
  border: 1px solid var(--line-2);
  border-radius: 999px;
  white-space: nowrap;
}

/* 时间线抽屉 */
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
</style>
