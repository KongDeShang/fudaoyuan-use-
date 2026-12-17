/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- 单根：宿主视图会因为多根而变成多根组件（见 tests/singleRootViews.test.js） -->
  <div class="record-table">
    <div v-if="columns.length" class="record-table__toolbar">
      <div v-if="showTableDensitySwitch" class="record-table__density" aria-label="表格密度">
        <el-button-group>
          <el-button
            size="small"
            :type="tableState.density === 'standard' ? 'primary' : ''"
            @click="tableState.density = 'standard'"
          >
            标准
          </el-button>
          <el-button
            size="small"
            :type="tableState.density === 'compact' ? 'primary' : ''"
            @click="tableState.density = 'compact'"
          >
            紧凑
          </el-button>
        </el-button-group>
      </div>

      <el-popover
        placement="bottom-end"
        trigger="click"
        width="220"
        popper-class="record-table__columns-pop"
      >
        <template #reference>
          <el-button size="small" plain>列</el-button>
        </template>
        <div class="record-table__columns">
          <div class="record-table__columns-head">
            <span class="record-table__columns-title">显示列</span>
            <el-button link size="small" :disabled="!hasCustomColumnWidths" @click="resetColumnWidths">
              恢复默认列宽
            </el-button>
          </div>
          <el-checkbox
            v-for="c in toggleableColumns"
            :key="c.key"
            :model-value="isColumnVisible(c.key)"
            :disabled="isOnlyVisibleColumn(c.key)"
            :label="c.label"
            @change="setColumnVisible(c.key, $event)"
          >
            {{ c.label }}
          </el-checkbox>
        </div>
      </el-popover>
    </div>

    <el-table
      ref="tableRef"
      :data="pageRecords"
      :row-key="rowKey"
      :size="tableSize"
      stripe
      style="width: 100%"
      :max-height="maxHeight"
      :empty-text="emptyText"
      :default-sort="defaultSort"
      @selection-change="onSelectionChange"
      @sort-change="onSortChange"
      @header-dragend="onHeaderDragEnd"
      @row-click="onRowClick"
    >
      <!-- 全应用第一张带多选列的表格（此前 `el-table` 只出现在成绩页，
           七张都是纯展示、无 type="selection"）。宽度给 46 是为了不挤压第一列。
           `reserve-selection`（2.3.1）：分页后翻页不丢勾选 —— 勾选以 row-key
           记在 el-table 内部，翻页回来还是选中态，和"已选 N 条"对得上。 -->
      <el-table-column type="selection" width="46" reserve-selection />

      <el-table-column
        v-for="c in visibleColumns"
        :key="c.key"
        :prop="c.key"
        :label="c.label"
        :width="columnWidthOf(c)"
        :min-width="c.minWidth"
        :align="c.align || 'left'"
        :sortable="c.sortable ? 'custom' : false"
        :resizable="c.resizable !== false"
        show-overflow-tooltip
      >
        <template #default="scope">
          <!-- 需要自定义画法的列由页面给一个 `col:<key>` 插槽；
               不给自己用 formatter 或原值，免得每个页面都要写一遍模板。 -->
          <slot :name="`col:${c.key}`" v-bind="scope">
            <SensitiveText
              :value="cellText(c, scope.row)"
              :field="String(c.key || '')"
              :label="String(c.label || '')"
              :module="module"
              :module-label="moduleLabel"
              :sensitive="!!c.sensitive"
            />
          </slot>
        </template>
      </el-table-column>

      <el-table-column
        v-if="rowActions.length"
        key="__actions"
        label="操作"
        width="72"
        align="right"
        :resizable="false"
      >
        <template #default="scope">
          <el-dropdown
            trigger="click"
            placement="bottom-end"
            @command="runRowAction(scope.row, $event)"
          >
            <el-button
              class="record-table__more"
              link
              size="small"
              :aria-label="`更多操作：${rowLabel(scope.row)}`"
            >
              ⋯
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-for="a in rowActionItems(scope.row)"
                  :key="a.key"
                  :command="a.key"
                  :disabled="a.disabled"
                  :divided="a.divided"
                  :class="{ 'is-danger': a.danger || a.type === 'danger' }"
                >
                  {{ a.label }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
      </el-table-column>
    </el-table>

    <!-- 分页（2.3.1 · P2）：几千条记录时 el-table 会整表渲染，DOM 直接卡死。
         给 `pageSize`（默认 0 = 不分页，老行为不变）就切成每页一小片；
         翻页用 `reserve-selection` 保住跨页勾选，勾选逻辑一行都不用动。 -->
    <div v-if="pageSizeNum > 0" class="record-table__pager">
      <el-pagination
        background
        layout="total, prev, pager, next"
        :total="sortedRecords.length"
        :page-size="pageSizeNum"
        :current-page="page"
        @current-change="page = $event"
      />
    </div>
  </div>
</template>

<script setup>
/**
 * 「全部记录」表格（批次 3）。
 *
 * 19 个栏目页此前都是"按班级/学生分组 + 卡片"，300 人、几千条记录下，
 * "把这几条一起改一下""按日期排一排"这类事没有落点。这个组件就是那个落点：
 * 一张平的、可排序、可多选的表格，交给页面自己决定列。
 *
 * 三件事刻意收在这里，而不是让每个页面各写一遍：
 *   · 选中项的**唯一表示是 id 数组**（`v-model:selected`），不是行对象 ——
 *     行对象在记录被改过之后就和库里那条对不上了，而 `applyBatchUpdate`
 *     认的正是 id。
 *   · 记录集一变（换筛选、改完一批）就把勾选清掉。留着"看不到却还选着"的
 *     行，会让「已选 12 条」和屏幕上看到的对不上。
 *   · 对外暴露 `clear()`：批量改成功后由页面清空，不用去够 el-table 的 ref。
 */
import { ref, watch, computed, nextTick, reactive } from 'vue'
import { useViewState } from '../../utils/useViewState'
import { uniqueBatchIds as uniqueIds } from '../../utils/batchSelection'
import { useWorkspaceCapabilities } from '../../utils/workspaceContext'
import SensitiveText from '../common/SensitiveText.vue'

const TABLE_STATE_DEFAULTS = {
  density: 'standard',
  hiddenColumns: [],
  columnWidths: {},
  sort: { prop: '', order: '' }
}
const collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' })

const props = defineProps({
  records: { type: Array, default: () => [] },
  /**
   * 列：`{ key, label, width?, minWidth?, align?, sortable?, formatter? }`。
   * `formatter` 是 `(row) => string`，只用来把值变成一行字；
   * 需要标签、徽章、按钮的列，用 `#col:<key>` 插槽。
   */
  columns: { type: Array, default: () => [] },
  /** 行尾 ⋯ 菜单：`{ key, label, type?, danger?, handler(row), hidden?, disabled? }` */
  rowActions: { type: Array, default: () => [] },
  rowKey: { type: String, default: 'id' },
  /** 已选记录的 id（v-model:selected） */
  selected: { type: Array, default: () => [] },
  maxHeight: { type: [Number, String], default: 560 },
  emptyText: { type: String, default: '没有记录' },
  /** 敏感列查看权限判定的模块 id 与日志显示名（B1-1） */
  module: { type: String, default: '' },
  moduleLabel: { type: String, default: '' },
  /** 每页行数；0 = 不分页（老行为：整表渲染） */
  pageSize: { type: Number, default: 0 },
  /** C5：给表格体验偏好一个持久化落点；不传则只在当前实例内生效。 */
  stateKey: { type: String, default: '' }
})
const emit = defineEmits(['update:selected', 'row-click'])

/** 行点击：复选框/行尾操作列不触发行点击（详情入口与选择器互不干扰）。 */
function onRowClick(row, column) {
  if (column && (column.type === 'selection' || column.property === '__actions')) return
  emit('row-click', row)
}

const tableRef = ref(null)
let syncingSelection = false
const { defaultTableDensity, showTableDensitySwitch } = useWorkspaceCapabilities()
const tableState = props.stateKey
  ? useViewState(`table.${props.stateKey}`, TABLE_STATE_DEFAULTS)
  : reactive(JSON.parse(JSON.stringify(TABLE_STATE_DEFAULTS)))
/** 分页（2.3.1）：pageSize > 0 时只渲染当前页，几千条记录也不至于 DOM 爆炸。
 *  数字化兜底：模板里写漏 `:`（如 page-size="200"）会传进字符串，
 *  200 + "200" = "200200"，slice 直接把剩余记录全放出来——这里强制转数字。 */
const pageSizeNum = computed(() => Number(props.pageSize) || 0)
const page = ref(1)
const effectiveDensity = computed(() =>
  showTableDensitySwitch ? tableState.density : defaultTableDensity
)
const tableSize = computed(() => effectiveDensity.value === 'compact' ? 'small' : 'default')
const toggleableColumns = computed(() => (props.columns || []).filter(c => c && c.key !== 'actions' && c.hideable !== false))
const hasCustomColumnWidths = computed(() => Object.keys(tableState.columnWidths || {}).length > 0)
const visibleColumns = computed(() => {
  const hidden = new Set(tableState.hiddenColumns || [])
  return (props.columns || []).filter(c => c && (c.key === 'actions' || c.hideable === false || !hidden.has(c.key)))
})
const defaultSort = computed(() => {
  const sort = tableState.sort || {}
  return sort.prop && sort.order ? { prop: sort.prop, order: sort.order } : {}
})
const sortedRecords = computed(() => {
  const sort = tableState.sort || {}
  const list = [...(props.records || [])]
  if (!sort.prop || !sort.order) return list
  const column = (props.columns || []).find(c => c.key === sort.prop)
  if (!column || !column.sortable) return list
  const dir = sort.order === 'descending' ? -1 : 1
  return list.sort((a, b) => compareSortValue(sortValue(column, a), sortValue(column, b)) * dir)
})
const pageRecords = computed(() => {
  if (!pageSizeNum.value || pageSizeNum.value <= 0) return sortedRecords.value
  const start = (page.value - 1) * pageSizeNum.value
  return sortedRecords.value.slice(start, start + pageSizeNum.value)
})

function cellText(c, row) {
  const v = row ? row[c.key] : ''
  if (typeof c.formatter === 'function') return c.formatter(row)
  return v === '' || v == null ? '—' : String(v)
}

function rowId(row) {
  return row && row[props.rowKey]
}

function rowLabel(row) {
  return row?.studentName || row?.title || rowId(row) || '当前记录'
}

function rowActionItems(row) {
  const out = []
  for (const action of props.rowActions || []) {
    if (!action) continue
    const hidden = typeof action.hidden === 'function' ? action.hidden(row) : action.hidden
    if (hidden) continue
    out.push({
      ...action,
      disabled: typeof action.disabled === 'function' ? action.disabled(row) : !!action.disabled
    })
  }
  return out
}

function runRowAction(row, key) {
  const action = rowActionItems(row).find(a => a.key === key)
  if (!action || action.disabled || typeof action.handler !== 'function') return
  action.handler(row)
}

function columnWidthOf(column) {
  const saved = Number((tableState.columnWidths || {})[column.key])
  return Number.isFinite(saved) && saved > 0 ? saved : column.width
}

function sortValue(column, row) {
  if (column && typeof column.sortValue === 'function') return column.sortValue(row)
  return row ? row[column.key] : ''
}

function compareSortValue(a, b) {
  const emptyA = a === '' || a == null
  const emptyB = b === '' || b == null
  if (emptyA && emptyB) return 0
  if (emptyA) return 1
  if (emptyB) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator.compare(String(a), String(b))
}

function syncVisibleSelection() {
  nextTick(() => {
    if (!tableRef.value) return
    const selectedSet = new Set(props.selected || [])
    syncingSelection = true
    tableRef.value.clearSelection()
    for (const row of pageRecords.value) {
      if (selectedSet.has(rowId(row))) tableRef.value.toggleRowSelection(row, true)
    }
    nextTick(() => { syncingSelection = false })
  })
}

function onSelectionChange(rows) {
  if (syncingSelection) return
  const pageIds = new Set(pageRecords.value.map(rowId).filter(Boolean))
  const selectedOnPage = (rows || []).map(r => r && r[props.rowKey]).filter(Boolean)
  const keptFromOtherPages = (props.selected || []).filter(id => !pageIds.has(id))
  emit('update:selected', uniqueIds([...keptFromOtherPages, ...selectedOnPage]))
}

function isColumnVisible(key) {
  return !(tableState.hiddenColumns || []).includes(key)
}

function visibleToggleableKeys() {
  return toggleableColumns.value.filter(c => isColumnVisible(c.key)).map(c => c.key)
}

function isOnlyVisibleColumn(key) {
  const visible = visibleToggleableKeys()
  return visible.length === 1 && visible[0] === key
}

function setColumnVisible(key, visible) {
  const hidden = new Set(tableState.hiddenColumns || [])
  if (visible) hidden.delete(key)
  else {
    const visibleKeys = visibleToggleableKeys()
    if (visibleKeys.length <= 1 && visibleKeys[0] === key) return
    hidden.add(key)
  }
  tableState.hiddenColumns = [...hidden].filter(k => toggleableColumns.value.some(c => c.key === k))
}

function onSortChange({ prop, order }) {
  tableState.sort = prop && order ? { prop, order } : { prop: '', order: '' }
  page.value = 1
}

function onHeaderDragEnd(newWidth, oldWidth, column) {
  const key = column?.property || column?.prop
  const width = Math.round(Number(newWidth) || 0)
  if (!key || width < 48) return
  tableState.columnWidths = { ...(tableState.columnWidths || {}), [key]: width }
}

function resetColumnWidths() {
  tableState.columnWidths = {}
}

/** 清空勾选（页面在批量改成功后调用）。el-table 的内部状态也要一起清。 */
function clear() {
  tableRef.value?.clearSelection()
  emit('update:selected', [])
}

/** 全选当前页：给 C3 的工具条调用，比让用户一个个点左侧勾选框更可发现。 */
function selectPage() {
  const ids = pageRecords.value.map(rowId).filter(Boolean)
  emit('update:selected', uniqueIds([...(props.selected || []), ...ids]))
  syncVisibleSelection()
}

/** 全选当前筛选结果：父级传进来的 records 已经是筛选后的记录集。 */
function selectFiltered() {
  emit('update:selected', uniqueIds((sortedRecords.value || []).map(rowId).filter(Boolean)))
  syncVisibleSelection()
}

// 记录集换了就把勾选清掉、分页回第 1 页。带 `reserve-selection` 的话，换完筛选被勾中的行
// 还在（只是看不见），「已选 N 条」与屏幕上的表格马上对不上 —— 而"我到底改了
// 哪几条"是这件事里唯一不能含糊的。分页切片（pageRecords）引用不变，不触发这条。
watch(() => props.records, () => {
  page.value = 1
  if (tableRef.value) tableRef.value.clearSelection()
  if (props.selected.length) emit('update:selected', [])
})

watch([pageRecords, () => props.selected], syncVisibleSelection, { deep: true, flush: 'post' })

defineExpose({ clear, selectPage, selectFiltered })
</script>

<style scoped>
.record-table {
  margin-top: 4px;
}
.record-table__toolbar {
  display: flex; justify-content: flex-end; align-items: center; gap: 8px;
  margin-bottom: 8px;
}
.record-table__columns {
  display: flex; flex-direction: column; gap: 6px;
}
.record-table__columns-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.record-table__columns-title {
  font-size: 12px; color: var(--text-3); margin-bottom: 2px;
}
.record-table__pager {
  display: flex; justify-content: flex-end;
  margin-top: 12px;
}
.record-table__more {
  font-size: 18px; line-height: 1;
}
:deep(.el-dropdown-menu__item.is-danger) {
  color: var(--el-color-danger);
}
</style>
