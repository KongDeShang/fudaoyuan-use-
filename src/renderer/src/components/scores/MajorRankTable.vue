<!--
  专业排名长表（OS-3 试点）：一个专业可能有上千名学生，el-table 会把每一行都塞进 DOM。
  这里换成 el-table-v2 的虚拟滚动；只读、列固定，行点击行为与原来一致。

  为什么不直接把 RecordTable 换掉：那边已经按 200 条分页，还带多选/列宽拖拽/列显隐，
  换虚拟表是净损失。真正会长到千行级的只有「专业排名」这三张表。
-->
<template>
  <div class="major-rank-table" :style="{ height: height + 'px' }">
    <el-auto-resizer>
      <template #default="{ width, height: autoHeight }">
        <el-table-v2
          :columns="columns"
          :data="sortedRows"
          :width="width"
          :height="autoHeight"
          :row-height="44"
          :header-height="40"
          row-key="name"
          @column-sort="onSort"
        >
          <template #cell="{ column, rowData }">
            <div class="mrt-cell" :class="{ 'is-right': column.align === 'right' }" v-activate @click="emit('open', rowData)">
              <span v-if="column.key === 'rank'" class="rank-badge" :class="{ 'rank-badge--top': rowData.rank <= 3 }">{{ rowData.rank }}</span>
              <AvatarChip v-else-if="column.key === 'name'" :name="rowData.name" :gender="genderOf(rowData.name)" size="small" />
              <b v-else-if="column.key === 'value'">
                <slot name="value" :row="rowData">{{ rowData[valueKey] }}</slot>
              </b>
              <span v-else-if="column.key === 'detail'" class="detail-link">查看 →</span>
              <span v-else>{{ rowData[column.key] }}</span>
            </div>
          </template>
        </el-table-v2>
      </template>
    </el-auto-resizer>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import AvatarChip from '../input/AvatarChip.vue'
import { useAppStore } from '../../stores/appStore'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  /** 排序/展示的数值字段（avg / total / gpa） */
  valueKey: { type: String, required: true },
  valueLabel: { type: String, required: true },
  /** 额外列，例如综测的「学期」 */
  extraColumn: { type: Object, default: null },
  /** 表格可视高度（px） */
  height: { type: Number, default: 520 }
})
const emit = defineEmits(['open'])
const store = useAppStore()

const sort = ref({ key: '', order: null })

const columns = computed(() => {
  const base = [
    { key: 'rank', title: '排名', width: 70 },
    { key: 'name', title: '学生', width: 180, flexGrow: 1 },
    { key: 'cls', title: '班级', width: 120 }
  ]
  if (props.extraColumn) base.push(props.extraColumn)
  base.push({ key: 'value', title: props.valueLabel, width: 130, sortable: true, align: 'right' })
  base.push({ key: 'detail', title: '成绩明细', width: 100, align: 'right' })
  return base
})

const sortedRows = computed(() => {
  const list = Array.isArray(props.rows) ? props.rows.slice() : []
  const order = sort.value.order
  if (!order) return list
  return list.sort((a, b) => {
    const av = Number(a[props.valueKey]) || 0
    const bv = Number(b[props.valueKey]) || 0
    return order === 'asc' ? av - bv : bv - av
  })
})

function onSort({ order }) {
  // el-table-v2 自己不改 data，只在 asc → desc → null 之间给状态
  sort.value = { key: props.valueKey, order: order || null }
}

function genderOf(name) {
  return store.genderOf(name)
}
</script>

<style scoped>
.major-rank-table { width: 100%; }
.mrt-cell {
  display: flex;
  align-items: center;
  height: 100%;
  padding: 0 10px;
  cursor: pointer;
  box-sizing: border-box;
}
.mrt-cell.is-right { justify-content: flex-end; }
:deep(.el-table-v2__row) { border-bottom: 1px solid var(--line, #e6e8eb); }
:deep(.el-table-v2__row:hover) { background: var(--card-2); }
:deep(.el-table-v2__header-row) { border-bottom: 1px solid var(--line, #e6e8eb); }
</style>
