/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="material-viewer-host">
    <el-dialog
      :model-value="modelValue"
      :title="material?.title || '上传材料'"
      width="860px"
      class="material-viewer-dialog"
      @update:model-value="v => emit('update:modelValue', v)"
    >
      <div v-if="material" class="mv">
        <div class="mv-meta">
          <span>来源文件：{{ material.fileName || '—' }}</span>
          <span>工作表：{{ material.sheetName || '—' }}</span>
          <span>{{ columns.length }} 个原字段 · {{ rows.length }} 行</span>
          <span v-if="material.importedAt">导入时间：{{ shortTime(material.importedAt) }}</span>
        </div>
        <p class="mv-note">
          下面按上传文件里的原字段名、原列顺序和原值展示，没有套用系统模板，也没有补字段。
        </p>
        <p v-if="preambleRows.length" class="mv-note">
          另有 {{ preambleRows.length }} 行前言内容（位于表头行上方）随这份材料一起保存。
        </p>

        <div v-if="columns.length" class="mv-scroll">
          <table class="mv-table">
            <thead>
              <tr>
                <th>原文件行号</th>
                <th v-for="(name, idx) in columns" :key="idx">{{ name || `（未命名第${idx + 1}列）` }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in pageRows" :key="row.line">
                <td>{{ row.line }}</td>
                <td v-for="(value, idx) in row.values" :key="idx">{{ materialCellText(value) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="mv-note">这份材料没有字段。</p>

        <div v-if="rows.length > pageSize" class="mv-pager">
          <el-pagination
            v-model:current-page="page"
            background
            layout="prev, pager, next"
            :page-size="pageSize"
            :total="rows.length"
          />
        </div>
      </div>

      <template #footer>
        <el-button @click="exportCsv" :disabled="!material">导出 CSV</el-button>
        <el-button @click="exportJson" :disabled="!material">导出 JSON</el-button>
        <el-button type="primary" @click="emit('update:modelValue', false)">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { exportCSV, exportJSON } from '../../utils/exportSheets'
import { materialCellText } from '../../utils/materialImport'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  material: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue'])
const page = ref(1)
const pageSize = 50

const columns = computed(() => (Array.isArray(props.material?.content?.columns) ? props.material.content.columns : []))
const rows = computed(() => (Array.isArray(props.material?.content?.rows) ? props.material.content.rows : []))
const preambleRows = computed(() => (Array.isArray(props.material?.content?.preambleRows)
  ? props.material.content.preambleRows
  : []))
const pageRows = computed(() => rows.value.slice((page.value - 1) * pageSize, page.value * pageSize))

watch(() => props.material?.id, () => { page.value = 1 })
watch(() => props.modelValue, v => { if (v) page.value = 1 })

function shortTime(value) {
  const d = value ? new Date(value) : null
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleString('zh-CN') : ''
}

function safeName() {
  return String(props.material?.title || '上传材料').replace(/[\\/:*?"<>|]/g, '_')
}

function exportCsv() {
  if (!props.material) return
  exportCSV(safeName(), columns.value, rows.value.map(row => row.values.map(materialCellText)))
}

function exportJson() {
  if (!props.material) return
  exportJSON(safeName(), props.material)
}
</script>

<style scoped>
.mv { display: flex; flex-direction: column; gap: var(--sp-2); }
.mv-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: var(--fs-xs); color: var(--text-3); }
.mv-note { margin: 0; font-size: var(--fs-xs); color: var(--text-mute); line-height: var(--lh-body); }
.mv-scroll { max-height: 56vh; overflow: auto; border: 1px solid var(--line); border-radius: var(--r-sm); }
.mv-table { width: 100%; border-collapse: collapse; font-size: var(--fs-xs); }
.mv-table th, .mv-table td {
  padding: 7px 9px; text-align: left; white-space: nowrap; max-width: 300px;
  border-bottom: 1px solid var(--line-2); overflow: hidden; text-overflow: ellipsis;
}
.mv-table th { position: sticky; top: 0; z-index: 1; background: var(--card-2); color: var(--text-3); font-weight: var(--weight-sb); }
.mv-table td { color: var(--text-2); }
.mv-pager { display: flex; justify-content: center; margin-top: var(--sp-2); }
</style>
