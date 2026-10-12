/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- 单根：宿主视图会因为多根而变成多根组件（见 tests/singleRootViews.test.js） -->
  <div class="record-table">
    <el-table
      ref="tableRef"
      :data="pageRecords"
      :row-key="rowKey"
      stripe
      style="width: 100%"
      :max-height="maxHeight"
      :empty-text="emptyText"
      @selection-change="onSelectionChange"
    >
      <!-- 全应用第一张带多选列的表格（此前 `el-table` 只出现在成绩页，
           七张都是纯展示、无 type="selection"）。宽度给 46 是为了不挤压第一列。
           `reserve-selection`（2.3.1）：分页后翻页不丢勾选 —— 勾选以 row-key
           记在 el-table 内部，翻页回来还是选中态，和"已选 N 条"对得上。 -->
      <el-table-column type="selection" width="46" reserve-selection />

      <el-table-column
        v-for="c in columns"
        :key="c.key"
        :prop="c.key"
        :label="c.label"
        :width="c.width"
        :min-width="c.minWidth"
        :align="c.align || 'left'"
        :sortable="c.sortable || false"
        show-overflow-tooltip
      >
        <template #default="scope">
          <!-- 需要自定义画法的列由页面给一个 `col:<key>` 插槽；
               不给自己用 formatter 或原值，免得每个页面都要写一遍模板。 -->
          <slot :name="`col:${c.key}`" v-bind="scope">{{ cellText(c, scope.row) }}</slot>
        </template>
      </el-table-column>
    </el-table>

    <!-- 分页（2.3.1 · P2）：几千条记录时 el-table 会整表渲染，DOM 直接卡死。
         给 `pageSize`（默认 0 = 不分页，老行为不变）就切成每页一小片；
         翻页用 `reserve-selection` 保住跨页勾选，勾选逻辑一行都不用动。 -->
    <div v-if="pageSize > 0" class="record-table__pager">
      <el-pagination
        background
        layout="total, prev, pager, next"
        :total="records.length"
        :page-size="pageSize"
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
import { ref, watch, computed } from 'vue'

const props = defineProps({
  records: { type: Array, default: () => [] },
  /**
   * 列：`{ key, label, width?, minWidth?, align?, sortable?, formatter? }`。
   * `formatter` 是 `(row) => string`，只用来把值变成一行字；
   * 需要标签、徽章、按钮的列，用 `#col:<key>` 插槽。
   */
  columns: { type: Array, default: () => [] },
  rowKey: { type: String, default: 'id' },
  /** 已选记录的 id（v-model:selected） */
  selected: { type: Array, default: () => [] },
  maxHeight: { type: [Number, String], default: 560 },
  emptyText: { type: String, default: '没有记录' },
  /** 每页行数；0 = 不分页（老行为：整表渲染） */
  pageSize: { type: Number, default: 0 }
})
const emit = defineEmits(['update:selected'])

const tableRef = ref(null)
/** 分页（2.3.1）：pageSize > 0 时只渲染当前页，几千条记录也不至于 DOM 爆炸。
 *  数字化兜底：模板里写漏 `:`（如 page-size="200"）会传进字符串，
 *  200 + "200" = "200200"，slice 直接把剩余记录全放出来——这里强制转数字。 */
const pageSizeNum = computed(() => Number(props.pageSize) || 0)
const page = ref(1)
const pageRecords = computed(() => {
  if (!pageSizeNum.value || pageSizeNum.value <= 0) return props.records
  const start = (page.value - 1) * pageSizeNum.value
  return props.records.slice(start, start + pageSizeNum.value)
})

function cellText(c, row) {
  const v = row ? row[c.key] : ''
  if (typeof c.formatter === 'function') return c.formatter(row)
  return v === '' || v == null ? '—' : String(v)
}

function onSelectionChange(rows) {
  emit('update:selected', (rows || []).map(r => r && r[props.rowKey]).filter(Boolean))
}

/** 清空勾选（页面在批量改成功后调用）。el-table 的内部状态也要一起清。 */
function clear() {
  tableRef.value?.clearSelection()
  emit('update:selected', [])
}

// 记录集换了就把勾选清掉、分页回第 1 页。带 `reserve-selection` 的话，换完筛选被勾中的行
// 还在（只是看不见），「已选 N 条」与屏幕上的表格马上对不上 —— 而"我到底改了
// 哪几条"是这件事里唯一不能含糊的。分页切片（pageRecords）引用不变，不触发这条。
watch(() => props.records, () => {
  page.value = 1
  if (tableRef.value) tableRef.value.clearSelection()
  if (props.selected.length) emit('update:selected', [])
})

defineExpose({ clear })
</script>

<style scoped>
.record-table {
  margin-top: 4px;
}
.record-table__pager {
  display: flex; justify-content: flex-end;
  margin-top: 12px;
}
</style>
