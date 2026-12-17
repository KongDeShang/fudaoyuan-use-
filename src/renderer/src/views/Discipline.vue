/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="discipline-view">
    <PageHeader title="记过处分" />
    <ListToolbar>
      <template #filters>
        <el-select v-if="canPickClass" v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-radio-group v-if="!singleClass" v-model="ui.viewMode" size="small" class="view-switch">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="all">全部记录</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增处分
        </el-button>
        <el-button @click="openImport">
          <el-icon><Upload /></el-icon> 导入处分
        </el-button>
        <el-button link type="primary" @click="downloadTemplate">下载模板</el-button>
      </template>
    </ListToolbar>

    <!-- 态一：班级卡片。卡片与栅格都是共享组件（components/class/），
         本页只声明"这个栏目多给哪几个数"（处分条数 + 最近一次）。
         判据写成 `!== 'all'`：viewMode 万一还没落到这个域上，落在卡片态
         （默认态）比落在一张空表格上安全。 -->
    <template v-if="effectiveViewMode !== 'all'">
      <ClassGrid v-if="classGroups.length">
        <ClassCard
          v-for="g in classCards"
          :key="g.className"
          v-activate
          :name="g.className"
          :count="g.total"
          :status-text="[g.focus ? `关注 ${g.focus}` : '', `处分 ${g.records.length} 条`].filter(Boolean).join(' · ')"
          :status-tone="g.focus ? 'danger' : 'neutral'"
          :tone-seed="g.className"
          @click="openClass(g.className)"
        />
      </ClassGrid>
      <EmptyState v-else icon="Warning" title="暂无处分记录" description="点击上方按钮新增处分记录">
        <template #action><el-button type="primary" @click="openAdd">新增处分</el-button></template>
      </EmptyState>
    </template>

    <!-- 态二：全部记录（表格 + 多选批量改）。筛选（上面那个班级下拉）两态
         共用 —— 切到表格时它就成了"只看这个班"的筛选条件。 -->
    <template v-else>
      <BatchUpdateBar
        :count="selectedIds.length"
        :fields="batchFields"
        label="处分记录"
        deletable
        @submit="onBatchSubmit"
        @delete="onBatchDelete"
        @clear="recordTableRef?.clear()"
        @select-page="recordTableRef?.selectPage()"
        @select-all="recordTableRef?.selectFiltered()"
      />
      <RecordTable
        ref="recordTableRef"
        state-key="discipline.records"
        v-model:selected="selectedIds"
        :records="allRecords"
        :columns="tableColumns"
        :row-actions="rowActions"
        module="discipline"
        module-label="处分解除"
        :page-size="200"
        empty-text="没有符合条件的处分记录"
      >
        <template #col:studentName="{ row }">
          <AvatarChip :name="row.studentName" :gender="store.genderOf(row.studentName)" size="small" />
        </template>
        <template #col:className="{ row }">{{ row.className || store.classOf(row.studentName) || '—' }}</template>
        <template #col:status="{ row }">
          <StatusBadge :label="row.status || '生效中'" :variant="statusVariant(row.status)" />
        </template>
      </RecordTable>
    </template>

    <!-- 班级抽屉：学生列表 -->
    <el-drawer v-model="classDrawer" :title="classDrawerName" size="420px">
      <div class="drawer-toolbar">
        <el-button type="primary" size="small" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增处分
        </el-button>
      </div>
      <div v-if="classStudents.length" class="disc-student-list">
        <div
          v-for="s in classStudents"
          :key="s.studentName"
          class="disc-student"
          v-activate @click="openStudent(s.studentName)"
        >
          <AvatarChip :name="s.studentName" :gender="store.genderOf(s.studentName)" size="small" />
          <div class="disc-student__info">
            <div class="disc-student__meta">处分 {{ s.count }} 次 · 最近 {{ s.lastType }} {{ s.lastDate }}</div>
          </div>
          <el-icon class="disc-student__arrow"><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-else icon="Warning" title="该班暂无处分" description="点击「新增处分」录入" />
    </el-drawer>

    <!-- 学生抽屉：处分时间线 -->
    <el-drawer v-model="studentDrawer" size="520px">
      <template #header>
        <div class="disc-drawer-head">
          <AvatarChip :name="studentDrawerName" :gender="store.genderOf(studentDrawerName)" size="small" />
          <div class="disc-drawer-head__info">
            <div class="disc-drawer-head__meta">共处分 {{ studentRecords.length }} 次</div>
          </div>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">
            <el-icon><Plus /></el-icon> 新增处分
          </el-button>
        </div>
      </template>
      <div v-if="studentRecords.length" class="disc-timeline">
        <el-timeline>
          <el-timeline-item
            v-for="r in studentRecords"
            :key="r.id"
            :timestamp="r.date"
            placement="top"
          >
            <div class="tl-card">
              <div class="tl-card__head">
                <span class="tl-card__type">{{ r.type }}</span>
                <StatusBadge :label="r.status || '生效中'" :variant="statusVariant(r.status)" />
                <StatusBadge v-if="r.reportStatus && r.reportStatus !== '不要求'" :label="'改过报告：' + r.reportStatus" :variant="reportVariant(r.reportStatus)" />
              </div>
              <div v-if="r.reason" class="tl-card__reason">原因：{{ r.reason }}</div>
              <div v-if="r.description" class="tl-card__desc">{{ r.description }}</div>
              <div v-if="r.measures" class="tl-card__row">处理措施：{{ r.measures }}</div>
              <div v-if="r.notes" class="tl-card__row">备注：{{ r.notes }}</div>
              <div class="tl-card__actions">
                <el-button link size="small" @click="openEdit(r)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDelete(r)">删除</el-button>
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="Warning" title="该生暂无处分" description="点击「新增处分」录入" />
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑处分' : '新增处分'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
    <ImportDialog v-model="importOpen" collection="discipline" />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useCrud } from '../utils/useCrud'
import { useViewState } from '../utils/useViewState'
import { normalizeSingleClassViewMode, useWorkspaceClassSync } from '../utils/workspaceContext'
import { useGroupDrill } from '../utils/useGroupDrill'
import { DISCIPLINE_TYPES, DISCIPLINE_REFLECTION, DISCIPLINE_STATUS } from '../utils/constants/status'
import { applyBatchUpdate } from '../utils/batchUpdate'
import { batchDeleteRecords } from '../utils/batchDelete'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import RecordTable from '../components/table/RecordTable.vue'
import BatchUpdateBar from '../components/batch/BatchUpdateBar.vue'
import { classStats, EMPTY_STATS } from '../utils/classList'
import ImportDialog from '../components/import/ImportDialog.vue'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'

const store = useAppStore()

const importOpen = ref(false)
function openImport() { importOpen.value = true }
function downloadTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.discipline)) ElMessage.success('模板已下载')
}

// 筛选状态走共享存储（模块 E）：切页回来筛选不丢。一律用 ui.xxx（reactive 属性）。
const ui = useViewState('discipline', { filterClass: '', viewMode: 'class' })
const { canPickClass, singleClass, showClassColumns } = useWorkspaceClassSync(ui)
const effectiveViewMode = computed(() =>
  normalizeSingleClassViewMode(ui.viewMode, ['all'], 'all', singleClass)
)
watch(() => ui.viewMode, (mode) => {
  const next = normalizeSingleClassViewMode(mode, ['all'], 'all', singleClass)
  if (next !== mode) ui.viewMode = next
}, { immediate: true })

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'type', label: '处分类型', type: 'select', options: DISCIPLINE_TYPES },
  { key: 'date', label: '处分日期', type: 'date' },
  { key: 'reason', label: '原因', type: 'input', placeholder: '违纪原因' },
  { key: 'description', label: '详细描述', type: 'textarea', rows: 3 },
  { key: 'measures', label: '处理措施', type: 'textarea', rows: 2 },
  { key: 'reportStatus', label: '改过报告', type: 'select', options: DISCIPLINE_REFLECTION },
  { key: 'status', label: '状态', type: 'select', options: DISCIPLINE_STATUS },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const { editorRef, editingId, formData, openAdd, openEdit, openAddFor, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'discipline',
  idPrefix: 'disc',
  touch: true,
  messages: { added: '处分已添加', updated: '处分已更新' },
  subject: '处分记录',
  describe: (r) => [r.studentName, r.type].filter(Boolean).join(' · '),
  defaults: {
    studentName: '', type: '警告', date: '', reason: '', description: '', measures: '', reportStatus: '不要求', status: '生效中', notes: ''
  }
})

function statusVariant(s) {
  if (s === '已撤销') return 'success'
  if (s === '已到期') return 'info'
  return 'danger'
}
function reportVariant(s) {
  if (s === '已按时上交') return 'success'
  if (s === '逾期未交') return 'danger'
  if (s === '待上交') return 'warning'
  return 'info'
}

// 班级卡片 → 班级抽屉 → 学生抽屉：骨架在 useGroupDrill 里，
// 这里只声明这个栏目自己的部分（按班级筛选、学生行上的「最近一次处分类型」）
const {
  classGroups, classDrawer, classDrawerName, classStudents, openClass,
  studentDrawer, studentDrawerName, studentRecords, openStudent
} = useGroupDrill(store, {
  collection: 'discipline',
  filterGroups: (g) => !ui.filterClass || g.className === ui.filterClass,
  studentExtra: (desc) => ({ lastType: desc[0].type })
})

// 卡片上的班级级数字（人数 / 男女 / 重点关注）来自学生表，**不是**来自处分记录 ——
// 原来卡片上那个「学生 N 人」数是"有处分记录的学生数"，与"班上共多少人"
// 是两个意思，摆在人数位置上会让人以为这个班只有 5 个人。
const classStatsMap = computed(() => classStats(store))
const classCards = computed(() => classGroups.value.map(g => ({
  ...(classStatsMap.value.get(g.className) || EMPTY_STATS),
  ...g
})))

// ===== 态二：全部记录（表格 + 批量改）=====
// 只声明"表格里显示哪几列"，多选 / 排序 / 清空都在 RecordTable 里。
// 单元格要画标签、徽章、按钮的走 `#col:<key>` 插槽，其余按原值显示。
const tableColumns = computed(() => [
  { key: 'studentName', label: '学生', minWidth: 140 },
  ...(showClassColumns ? [{ key: 'className', label: '班级', width: 130 }] : []),
  { key: 'type', label: '处分类型', width: 120, sortable: true },
  { key: 'date', label: '处分日期', width: 120, sortable: true },
  { key: 'status', label: '状态', width: 110 },
  { key: 'reason', label: '原因', minWidth: 180, sensitive: true }
])
const rowActions = [
  { key: 'edit', label: '编辑', handler: row => openEdit(row) },
  { key: 'delete', label: '删除', type: 'danger', handler: row => confirmDelete(row) }
]

/**
 * 全部记录（按日期倒序）。
 *
 * 班级筛选用的是与卡片态**同一个** `ui.filterClass` —— 切态时不用重选条件，
 * 而"只看这个班"在表格态同样成立（否则统计口径两态不一致，同一屏上两个数对不上）。
 * 班名优先用记录上的 `className`，老记录没有这一栏就回落到学生档案里那个。
 */
const allRecords = computed(() => {
  const cls = ui.filterClass
  return (store.discipline || [])
    .filter(r => !cls || (r.className || store.classOf(r.studentName)) === cls)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
})

const recordTableRef = ref(null)
const selectedIds = ref([])

/**
 * 批量改的字段 = 编辑弹窗那份字段声明去掉「学生」。
 *
 * 不另抄一份：编辑弹窗加了字段、批量那份没有，是这个项目反复出现的缺陷形状
 * （见 tests/batchEntryViews.test.js 顶上那段）。姓名由勾选的行决定，
 * 不是公共字段，所以必须去掉。
 */
const batchFields = formFields.filter(f => f.key !== 'studentName')

const fieldLabelOf = (key) => (formFields.find(f => f.key === key) || {}).label || key

function onBatchSubmit({ patch }) {
  let r
  try {
    r = applyBatchUpdate(store, {
      collection: 'discipline', ids: selectedIds.value, patch,
      label: '处分', fieldLabel: fieldLabelOf
    })
  } catch (e) {
    ElMessage.error(e.message || '批量修改失败')
    return
  }
  if (!r.changed) {
    // 「成功」这两个字在这里是最坏的一种反馈：用户以为改上了，其实一条都没动
    ElMessage.warning('勾选的记录里没有需要改的（要改的值和现在一样）')
    return
  }
  ElMessage.success(
    `已修改 ${r.updated} 条处分记录` +
    (r.missing ? `，另有 ${r.missing} 条已不存在` : '') +
    '，可在「操作日志」里整体撤销'
  )
  recordTableRef.value?.clear()
}
async function onBatchDelete() {
  if (!selectedIds.value.length) return
  try {
    await ElMessageBox.confirm(
      `将删除选中的 ${selectedIds.value.length} 条处分记录；操作日志里可整体撤销。`,
      '确认批量删除',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
  } catch (_) { return }
  const r = batchDeleteRecords(store, 'discipline', selectedIds.value, { label: '处分记录' })
  if (!r.ok) {
    ElMessage.warning(r.reason || '没有可删除的记录')
    return
  }
  recordTableRef.value?.clear()
  selectedIds.value = []
  ElMessage.success(`已删除 ${r.deleted} 条处分记录，可在操作日志撤销`)
}

</script>

<style scoped>
.discipline-view { max-width: var(--content-max-wide); margin: 0 auto; }
/* .disc-class-grid / .disc-class-card 于 2026-10-06 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与其他三页逐字相同，只是圆角与列宽
   各写各的）。本栏目真正独有的部分只有"处分条数 + 最近一次"两个数，
   现在传进 ClassCard 的 extra-chips / clue。 */

/* 两态切换：页头右侧那一排控件里，它紧挨着「新增处分」 */
.view-switch { flex-shrink: 0; }

.drawer-toolbar { margin-bottom: 12px; }
.disc-student-list { display: flex; flex-direction: column; gap: 8px; }
.disc-student { display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: var(--r-sm, 8px); cursor: pointer; transition: background var(--dur-fast); }
.disc-student:hover { background: var(--card-2, #fafafa); }
.disc-student__info { flex: 1; min-width: 0; }
.disc-student__meta { font-size: 13px; color: var(--text-2); }
.disc-student__arrow { color: var(--text-mute); }

.disc-drawer-head { display: flex; align-items: center; gap: 12px; width: 100%; padding-right: 8px; }
.disc-drawer-head__info { flex: 1; min-width: 0; }
.disc-drawer-head__meta { font-size: 14px; color: var(--text-2); }

.disc-timeline { padding: 4px 2px; }
.tl-card { background: var(--card-2, #f8f7f5); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-sm, 10px); padding: 10px 12px; }
.tl-card__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-card__type { font-size: 14px; font-weight: 700; color: var(--danger-ink, #b33431); }
.tl-card__reason { font-size: 13px; color: var(--text-1); margin-top: 8px; }
.tl-card__desc { font-size: 12px; color: var(--text-2); margin-top: 4px; line-height: 1.6; }
.tl-card__row { font-size: 12px; color: var(--text-2); margin-top: 4px; }
.tl-card__actions { margin-top: 8px; display: flex; gap: 4px; }
</style>
