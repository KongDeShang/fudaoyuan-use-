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
      :data="records"
      :row-key="rowKey"
      stripe
      style="width: 100%"
      :max-height="maxHeight"
      :empty-text="emptyText"
      @selection-change="onSelectionChange"
    >
      <!-- 全应用第一张带多选列的表格（此前 `el-table` 只出现在成绩页，
           七张都是纯展示、无 type="selection"）。宽度给 46 是为了不挤压第一列。 -->
      <el-table-column type="selection" width="46" />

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
import { ref, watch } from 'vue'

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
  emptyText: { type: String, default: '没有记录' }
})
const emit = defineEmits(['update:selected'])

const tableRef = ref(null)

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

// 记录集换了就把勾选清掉。带 `reserve-selection` 的话，换完筛选被勾中的行
// 还在（只是看不见），「已选 N 条」与屏幕上的表格马上对不上 —— 而"我到底改了
// 哪几条"是这件事里唯一不能含糊的。
watch(() => props.records, () => {
  if (tableRef.value) tableRef.value.clearSelection()
  if (props.selected.length) emit('update:selected', [])
})

defineExpose({ clear })
</script>

<style scoped>
.record-table {
  margin-top: 4px;
}
</style>
