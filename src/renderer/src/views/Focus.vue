/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="focus-view">
    <PageHeader title="重点学生" />
    <ListToolbar>
      <template #filters>
          <el-select v-if="canPickClass" v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
              <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
            </el-select>
          <el-select v-model="ui.filterLevel" placeholder="关注级别" aria-label="关注级别" clearable size="small" style="width: 170px">
                    <!-- 原先这里写死了三行「一级 (L1)」这样的标签：值是对的，但把内部代号
                         露给了用户 —— 而 focusLevel.js 存在的**全部理由**就是"数据层存 L1/L2/L3，
                         给用户看的地方一律换成中文"。档案抽屉与表单早就是中文了，只剩这个筛选栏。
                         改成遍历 FOCUS_LEVEL_OPTIONS，值与标签都只有一份。 -->
                    <el-option v-for="o in FOCUS_LEVEL_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
                  </el-select>
      </template>
      <template #actions>
          <el-button type="primary" @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增关注
                  </el-button>
      </template>
    </ListToolbar>

    <!-- 统计：与下面的名单同一份数据（都读 filteredRecords）——筛到某个班 / 某个级别，
         这三个数就是那批人的；生效中的条件由 StatScopeTag 写在脸上 -->
    <div class="focus-stats">
      <StatScopeTag :filters="scopeFilters" @clear="clearFilters" />
      <div class="focus-stat focus-stat--l1">
        <span class="focus-stat__value">{{ l1Count }}</span>
        <span class="focus-stat__label">一级关注</span>
      </div>
      <div class="focus-stat focus-stat--l2">
        <span class="focus-stat__value">{{ l2Count }}</span>
        <span class="focus-stat__label">二级关注</span>
      </div>
      <div class="focus-stat focus-stat--l3">
        <span class="focus-stat__value">{{ l3Count }}</span>
        <span class="focus-stat__label">三级关注</span>
      </div>
    </div>

    <el-card shadow="hover">
      <template v-if="filteredRecords.length">
        <BatchUpdateBar
          :count="selectedIds.length"
          :fields="batchFields"
          label="关注记录"
          @submit="onBatchSubmit"
          @clear="recordTableRef?.clear()"
          @select-page="recordTableRef?.selectPage()"
          @select-all="recordTableRef?.selectFiltered()"
        />
        <RecordTable
          ref="recordTableRef"
          state-key="focus.records"
          v-model:selected="selectedIds"
          :records="filteredRecords"
          :columns="tableColumns"
          :row-actions="rowActions"
          :page-size="200"
          empty-text="没有符合条件的重点关注记录"
        >
          <template #col:studentName="{ row }">
            <AvatarChip :name="row.studentName || ''" :gender="store.genderOf(row.studentName)" size="small" />
          </template>
          <template #col:className="{ row }">{{ store.classOf(row.studentName) || '—' }}</template>
          <template #col:level="{ row }">
            <StatusBadge :label="focusLevelLabel(row.level) || '未分级'" :variant="focusLevelVariant(row.level)" />
          </template>
        </RecordTable>
      </template>
      <EmptyState v-else icon="View" title="暂无重点学生" description="点击上方按钮新增关注学生">
        <template #action><el-button type="primary" @click="openAdd">新增关注</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑关注' : '新增关注'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import { useViewState } from '../utils/useViewState'
import { useWorkspaceClassSync } from '../utils/workspaceContext'
import { applyBatchUpdate } from '../utils/batchUpdate'
import { focusLevelLabel, FOCUS_LEVEL_OPTIONS } from '../utils/focusLevel'
import { FOCUS_CATEGORIES } from '../utils/constants/dict'
import { today } from '../utils/dates'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import StatScopeTag from '../components/data-display/StatScopeTag.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import RecordTable from '../components/table/RecordTable.vue'
import BatchUpdateBar from '../components/batch/BatchUpdateBar.vue'

const store = useAppStore()
const ui = useViewState('focus', { filterClass: '', filterLevel: '' })
const { canPickClass } = useWorkspaceClassSync(ui)

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'focus',
  idPrefix: 'focus',
  subject: '关注记录',
  describe: (r) => [r.studentName, r.category].filter(Boolean).join(' · '),
  // date 用函数求值：每次「新增」都取当天，而不是沿用上次打开表单时的日期
  defaults: () => ({ studentName: '', date: today(), category: '心理', level: 'L2', reason: '', measures: '', notes: '' })
})
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  // 关注日期：档案抽屉（recordEditorFields 的 focus.date）与档案页的排序都按它读，
  // 而这里原先没有这个输入框 —— 于是栏目页录入的关注记录**没有日期**，
  // 只有演示数据和档案抽屉写出来的才有。同一个字段，两个入口一个有、一个没有。
  { key: 'date', label: '关注日期', type: 'date' },
  { key: 'category', label: '关注类别', type: 'select', options: FOCUS_CATEGORIES },
  { key: 'level', label: '关注级别', type: 'select', options: FOCUS_LEVEL_OPTIONS },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2, placeholder: '关注原因' },
  { key: 'measures', label: '干预措施', type: 'textarea', rows: 2, placeholder: '已采取或计划采取的措施' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

function focusLevelVariant(level) {
  if (level === 'L1') return 'danger'
  if (level === 'L2') return 'warning'
  return 'info'
}

const tableColumns = [
  { key: 'studentName', label: '学生', minWidth: 150 },
  { key: 'className', label: '班级', width: 130 },
  { key: 'date', label: '关注日期', width: 120, sortable: true },
  { key: 'category', label: '关注类别', width: 120 },
  { key: 'level', label: '关注级别', width: 120, sortable: true },
  { key: 'reason', label: '原因', minWidth: 180 },
  { key: 'measures', label: '干预措施', minWidth: 180 }
]
const rowActions = [
  { key: 'edit', label: '编辑', handler: row => openEdit(row) },
  { key: 'delete', label: '删除', type: 'danger', handler: row => confirmDelete(row) }
]

// 筛选：下面名单与顶部统计的唯一数据源
const filteredRecords = computed(() => {
  let list = [...store.focus]
  if (ui.filterLevel) list = list.filter(f => f.level === ui.filterLevel)
  if (ui.filterClass) list = list.filter(f => store.classOf(f.studentName) === ui.filterClass)
  return list.sort((a, b) => {
    const order = { L1: 0, L2: 1, L3: 2 }
    const byLevel = (order[a.level] ?? 3) - (order[b.level] ?? 3)
    if (byLevel) return byLevel
    return String(b.date || '').localeCompare(String(a.date || ''))
  })
})

// 生效中的筛选项（给 StatScopeTag）：说明上面那三个数是按什么算的，点 ✕ 一次清空
const scopeFilters = computed(() => [
  { label: '班级', value: ui.filterClass },
  { label: '关注级别', value: ui.filterLevel }
])
function clearFilters() {
  ui.filterClass = ''
  ui.filterLevel = ''
}

// 顶部三个数：与下面的名单同一份记录（原先读的是未经筛选的 store.focus，
// 筛到某个班，名单只剩几个人，上面三级关注的人数和全年级一样 —— 审查 C6）。
// 注意筛到「一级关注」时二、三级会显示 0，那是**对的**：这份名单里确实没有
// 二、三级——StatScopeTag 把"已按筛选统计"写在数字旁边，免得被当成全年级的分布
const l1Count = computed(() => filteredRecords.value.filter(f => f.level === 'L1').length)
const l2Count = computed(() => filteredRecords.value.filter(f => f.level === 'L2').length)
const l3Count = computed(() => filteredRecords.value.filter(f => f.level === 'L3').length)

const recordTableRef = ref(null)
const selectedIds = ref([])
const batchFields = formFields.filter(f => f.key !== 'studentName')
const fieldLabelOf = (key) => (formFields.find(f => f.key === key) || {}).label || key

function onBatchSubmit({ patch }) {
  let r
  try {
    r = applyBatchUpdate(store, {
      collection: 'focus', ids: selectedIds.value, patch,
      label: '关注', fieldLabel: fieldLabelOf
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
    `已修改 ${r.updated} 条关注记录` +
    (r.missing ? `，另有 ${r.missing} 条已不存在` : '') +
    '，可在「操作日志」里整体撤销'
  )
  recordTableRef.value?.clear()
}

</script>

<style scoped>
.focus-view { max-width: 1200px; margin: 0 auto; }
.focus-stats { display: flex; gap: 24px; margin-bottom: 16px; flex-wrap: wrap; align-items: baseline; }
.focus-stat { display: flex; align-items: baseline; gap: 6px; }
.focus-stat__value { font-size: 24px; font-weight: 700; }
.focus-stat__label { font-size: 13px; color: var(--text-3); }
.focus-stat--l1 .focus-stat__value { color: var(--danger-ink, #b33431); }
.focus-stat--l2 .focus-stat__value { color: var(--warn-ink, #8a5d0a); }
.focus-stat--l3 .focus-stat__value { color: var(--info-ink, #3d5f9c); }
.focus-list { display: flex; flex-direction: column; gap: 8px; }
.focus-item { display: flex; align-items: flex-start; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.focus-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.focus-item--l1 { border-left: 3px solid var(--danger-ink, #b33431); }
.focus-item--l2 { border-left: 3px solid var(--warn-ink, #8a5d0a); }
.focus-item--l3 { border-left: 3px solid var(--info-ink, #3d5f9c); }
.focus-item__info { flex: 1; min-width: 0; }
.focus-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.focus-item__category { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.focus-item__date { color: var(--text-mute); margin-right: 6px; font-variant-numeric: tabular-nums; }
.focus-item__measures { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.focus-item__actions { display: flex; gap: 4px; }
</style>
