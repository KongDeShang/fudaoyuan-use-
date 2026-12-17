/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div
    class="material-import-host"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent="dragActive = true"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <el-dialog
      :model-value="modelValue"
      title="导入上传材料（按文件原样）"
      width="780px"
      class="material-import-dialog"
      :close-on-click-modal="false"
      :close-on-press-escape="!importing"
      :show-close="!importing"
      @update:model-value="v => emit('update:modelValue', v)"
      @closed="reset"
    >
      <!-- ① 选文件：不选业务栏目、不选系统模板。 -->
      <div v-if="step === 'pick'" class="mi-step">
        <p class="mi-lead">
          这里只读取你上传的文件本身：<strong>不套用系统模板、不猜业务字段、不补默认值</strong>。
          系统里没有对应模板也照样导入；文件里有几列、叫什么、有哪些工作表，就原样保留哪些。
        </p>
        <div
          class="mi-drop"
          :class="{ 'is-dragging': dragActive }"
          v-activate
          role="button"
          tabindex="0"
          aria-label="拖入或选择材料文件"
          @click="chooseFile"
          @keydown.enter.prevent="chooseFile"
          @keydown.space.prevent="chooseFile"
        >
          <span class="mi-drop__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 16V4" /><path d="m8 8 4-4 4 4" />
              <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
            </svg>
          </span>
          <strong>{{ dragActive ? '松手，马上读取这份材料' : '把材料拖到这里，或点击选择文件' }}</strong>
          <span>CSV / Excel（.xlsx、.xls）/ JSON · 单文件 · 全部工作表</span>
          <span class="mi-drop__chips">
            <i>不改字段名</i><i>不删列</i><i>不套模板</i><i>可预览 · 可撤销</i>
          </span>
        </div>
        <input ref="fileInput" class="mi-file" type="file" accept=".csv,.xlsx,.xls,.json" @change="onFile">
        <p v-if="error" class="mi-warn">{{ error }}</p>
        <p class="mi-hint">
          像「形象成绩」「名单」或其他材料，只要在文件里出现，就会按原字段名和原值保存；
          文件里没有的项目不会补，已有的项目也不会被替换成系统叫法。
        </p>
      </div>

      <!-- ② 预览：只展示文件里实际存在的表和行列，不做字段映射。 -->
      <div v-else-if="step === 'preview'" class="mi-step">
        <p class="mi-lead">
          {{ fileName }} 读出 {{ sheets.length }} 张非空工作表。下面每一列都来自文件本身；
          表头行可改（改后上方内容仍作为前言保存在材料中），其余字段名、列顺序和单元格内容保持不变。
        </p>
        <p v-if="allDuplicate" class="mi-warn">
          这些内容本机已经有一模一样的材料了，本次没有需要新增的快照。你可以改表头行，或直接关闭。
        </p>
        <p v-else class="mi-hint">
          将保存 {{ importable.length }} 份材料快照、共 {{ importableRows }} 行。重复的 {{ duplicateCount }} 份不会重复保存。
        </p>

        <div class="mi-sheets">
          <section
            v-for="item in sheetViews"
            :key="item.sheet.sheetName"
            class="mi-sheet"
            :class="{ 'is-duplicate': item.duplicate }"
          >
            <header class="mi-sheet__head">
              <div class="mi-sheet__title">
                <strong>{{ item.sheet.sheetName }}</strong>
                <span>{{ item.view.rows.length }} 行 · {{ item.view.columns.length }} 列</span>
              </div>
              <el-tag v-if="item.duplicate" size="small" type="info" effect="plain">内容已导入过，本次跳过</el-tag>
              <el-tag v-else size="small" type="success" effect="plain">原样导入</el-tag>
            </header>

            <div v-if="item.sheet.allowHeaderSelect" class="mi-sheet__header-row">
              <span>表头行</span>
              <el-select v-model="item.sheet.headerRow" size="small" style="width: 260px" aria-label="选择表头行">
                <el-option
                  v-for="opt in headerOptions(item.sheet)"
                  :key="opt.value"
                  :label="opt.label"
                  :value="opt.value"
                />
              </el-select>
              <span v-if="item.view.preambleRows.length" class="mi-sheet__note">
                上方 {{ item.view.preambleRows.length }} 行不是表头，会一并保存在 "前言" 中
              </span>
            </div>

            <div class="mi-cols" aria-label="原样保留的字段">
              <span v-for="(name, idx) in item.view.columns" :key="idx" class="mi-col">
                {{ name || `（未命名第${idx + 1}列）` }}
              </span>
              <span v-if="!item.view.columns.length" class="mi-sheet__note">这张表没有可用字段</span>
            </div>

            <div v-if="item.view.rows.length" class="mi-peek__scroll">
              <table class="mi-peek">
                <thead>
                  <tr>
                    <th>行号</th>
                    <th v-for="(name, idx) in item.view.columns" :key="idx">{{ name || `（未命名第${idx + 1}列）` }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in item.view.rows.slice(0, 5)" :key="row.line">
                    <td>{{ row.line }}</td>
                    <td v-for="(value, idx) in row.values" :key="idx">{{ materialCellText(value) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="mi-hint">这张表只有字段、没有数据行；字段仍会按原样保存。</p>
            <p v-if="item.view.rows.length > 5" class="mi-hint">上面只预览前 5 行，确认后导入全部 {{ item.view.rows.length }} 行。</p>
            <p v-if="item.view.blankRows" class="mi-hint">另有 {{ item.view.blankRows }} 个空行没有内容，不生成记录。</p>
          </section>
        </div>

        <p v-if="error" class="mi-warn">{{ error }}</p>
        <p v-if="importRecovery?.ok" class="mi-hint">已创建导入前恢复点：{{ importRecovery.path || importRecovery.dir }}</p>
      </div>

      <!-- ③ 结果 -->
      <div v-else class="mi-step">
        <p class="mi-done">
          已原样保存 {{ result.imported }} 份材料快照，共 {{ result.rows }} 行。
          <template v-if="result.skipped">另有 {{ result.skipped }} 份因内容完全相同而跳过。</template>
        </p>
        <p class="mi-hint">
          保存的是上传文件里的字段名、列顺序和值，没有新增或替换成系统字段。
          之后可在「已导入材料」里查看或导出这份材料。
        </p>
        <p v-if="result.logId" class="mi-hint">这次导入可以整体撤销：撤销只删除本次新增的材料快照。</p>
        <p v-if="importRecovery?.ok" class="mi-hint">导入前恢复点：{{ importRecovery.path || importRecovery.dir }}</p>
        <p v-else-if="importRecovery?.browser && importRecovery.accepted" class="mi-warn">
          当前是浏览器预览模式，没有本机恢复点；正式使用请在桌面版操作。
        </p>
      </div>

      <template #footer>
        <template v-if="step === 'pick'">
          <el-button @click="close">取消</el-button>
        </template>
        <template v-else-if="step === 'preview'">
          <el-button :disabled="importing" @click="step = 'pick'">上一步</el-button>
          <el-button @click="close">取消</el-button>
          <el-button type="primary" :loading="importing" :disabled="!canImport" @click="doImport">
            确认导入 {{ importable.length }} 份材料
          </el-button>
        </template>
        <template v-else>
          <el-button @click="close">完成</el-button>
          <el-button v-if="result.logId" type="primary" plain @click="undoImport">撤销这次导入</el-button>
        </template>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
/**
 * 上传材料原样导入。
 *
 * 与 ImportDialog 的分工：ImportDialog 是"把行写进某个业务栏目"，必然要业务字段；
 * 本组件是"把上传文件本身保存下来"，不读取 DATA_SHEETS，也不使用同义词映射。
 */
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { createImportRecoveryPoint } from '../../utils/importRecovery'
import { getMutationService } from '../../stores/mutation'
import { uid } from '../../utils/dates'
import {
  buildMaterialRecord,
  buildMaterialSheet,
  materialCellText,
  materialContentMatches,
  readMaterialFile
} from '../../utils/materialImport'
import { withBusy } from '../../utils/busyFeedback'
import { confirmDanger } from '../../utils/confirmDanger'
import { logChangeTo } from '../../utils/operationLog'

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emit = defineEmits(['update:modelValue', 'done'])

watch(() => props.modelValue, v => { if (!v) reset() })

const store = useAppStore()
const mutation = getMutationService(store)
const fileInput = ref(null)
const step = ref('pick')
const fileName = ref('')
const sheets = ref([])
const result = reactive({ imported: 0, skipped: 0, rows: 0, logId: '' })
const importing = ref(false)
const error = ref('')
const importRecovery = ref(null)
const dragActive = ref(false)
let dragDepth = 0

/** 每张表当前由"原始矩阵 + 当前表头行"算出来的视图。 */
const sheetViews = computed(() => (sheets.value || []).map(sheet => {
  const view = buildMaterialSheet(sheet)
  const candidate = buildMaterialRecord({
    fileName: sheet.fileName,
    fileType: sheet.fileType,
    sheetName: sheet.sheetName,
    view
  })
  const duplicate = (store.materials || []).some(existing => materialContentMatches(existing, candidate))
  return { sheet, view, duplicate, candidate }
}))

const duplicateCount = computed(() => sheetViews.value.filter(item => item.duplicate).length)
const importable = computed(() => sheetViews.value.filter(item => !item.duplicate))
const importableRows = computed(() => importable.value.reduce((sum, item) => sum + item.view.rows.length, 0))
const allDuplicate = computed(() => sheetViews.value.length > 0 && duplicateCount.value === sheetViews.value.length)
const canImport = computed(() => importable.value.length > 0 && !importing.value)

function headerOptions(sheet) {
  const rows = sheet?.matrix || []
  const options = []
  // 只把前 20 个非空行摆出来，足够覆盖常见标题/表头；避免整本表把下拉撑爆。
  for (let i = 0; i < rows.length && options.length < 20; i++) {
    const cells = rows[i] || []
    if (!cells.some(v => String(v ?? '').trim() !== '')) continue
    const sample = cells.filter(v => String(v ?? '').trim() !== '').slice(0, 4).map(materialCellText).join(' | ')
    options.push({
      value: i,
      label: `第 ${sheet.lines?.[i] ?? i + 1} 行 · ${sample.slice(0, 60) || '空行'}`
    })
  }
  return options
}

function reset() {
  step.value = 'pick'
  fileName.value = ''
  sheets.value = []
  error.value = ''
  importing.value = false
  importRecovery.value = null
  dragActive.value = false
  dragDepth = 0
  result.imported = 0
  result.skipped = 0
  result.rows = 0
  result.logId = ''
  if (fileInput.value) fileInput.value.value = ''
}

function close() {
  emit('update:modelValue', false)
}

function chooseFile() {
  if (importing.value) return
  fileInput.value?.click()
}

function onDragEnter() {
  dragDepth += 1
  dragActive.value = true
}

function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dragActive.value = false
}

async function onFile(e) {
  const file = e.target.files?.[0]
  if (!file) return
  await processFile(file)
}

async function onDrop(e) {
  dragDepth = 0
  dragActive.value = false
  const file = (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) || null
  if (!file) return
  await processFile(file)
}

async function processFile(file) {
  error.value = ''
  fileName.value = String(file.name || '上传材料')
  try {
    const parsed = await withBusy(() => readMaterialFile(file), { text: '正在读取上传材料…' })
    sheets.value = parsed.sheets
    if (!sheets.value.length) {
      error.value = '文件里没有读出任何字段或内容，请换一份文件'
      return
    }
    step.value = 'preview'
  } catch (err) {
    sheets.value = []
    error.value = err.message || '读取材料失败'
    ElMessage.error(error.value)
  }
}

async function ensureRecovery() {
  const recovery = await createImportRecoveryPoint(store)
  if (recovery.ok) {
    importRecovery.value = recovery
    return true
  }
  if (!recovery.browser) {
    await ElMessageBox.alert(
      `导入已中止，现有数据没有改变。自动备份失败：${recovery.error || '未知原因'}。请先到「设置 → 安全与数据」检查备份目录和磁盘空间。`,
      '未能创建导入前恢复点',
      { type: 'error', confirmButtonText: '知道了' }
    ).catch(() => {})
    return false
  }
  try {
    await ElMessageBox.confirm(
      '浏览器预览模式不能自动创建本机恢复点。正式使用请用桌面版导入；如果只是预览界面，可以继续。',
      '没有自动恢复点',
      { type: 'warning', confirmButtonText: '仅在预览中继续', cancelButtonText: '取消导入' }
    )
  } catch (_) {
    return false
  }
  importRecovery.value = { ...recovery, accepted: true }
  return true
}

async function doImport() {
  if (importing.value || !canImport.value) return
  importing.value = true
  error.value = ''
  try {
    if (!await ensureRecovery()) return
    const importedAt = new Date().toISOString()
    const importedBy = String(store.settings?.userName || store.settings?.counselor || '本机用户')
    const records = importable.value.map(item => buildMaterialRecord({
      fileName: item.sheet.fileName,
      fileType: item.sheet.fileType,
      sheetName: item.sheet.sheetName,
      view: item.view,
      importedAt,
      importedBy,
      id: uid('material')
    }))
    const batchId = uid('import-batch')
    const operations = records.map(record => ({ type: 'create', collection: 'materials', record }))
    const applied = mutation.applyBatch(operations, {
      batchId,
      reason: 'import:materials',
      notifyAudit: false,
      batchJournal: {
        kind: 'import',
        label: '上传材料原样导入',
        journals: { materials: { addedIds: records.map(r => r.id), updated: [] } }
      }
    })
    if (!applied.ok) {
      error.value = applied.conflict?.message || '材料导入失败，现有数据没有改变'
      ElMessage.error(error.value)
      return
    }
    const rows = records.reduce((sum, record) => sum + Number(record.rowCount || 0), 0)
    const log = logChangeTo(store, {
      collection: 'materials',
      action: '导入',
      count: records.length,
      source: 'import',
      detail: `上传材料原样导入（${fileName.value}）：${records.length} 份、${rows} 行；字段名与内容未改动`,
      extra: {
        importBatchId: batchId,
        batchOperationIds: applied.operationIds,
        undoImport: {
          collection: 'materials',
          journal: { addedIds: records.map(r => r.id), updated: [] }
        }
      }
    })
    result.imported = records.length
    result.skipped = duplicateCount.value
    result.rows = rows
    result.logId = (log && log.id) || ''
    step.value = 'result'
    emit('done', { imported: records.length, skipped: duplicateCount.value, rows, records })
  } finally {
    importing.value = false
  }
}

async function undoImport() {
  const ok = await confirmDanger(
    '将撤销这次材料导入：删除本次新增的材料快照，不会改动上传的原文件。',
    '确认撤销材料导入',
    { confirmButtonText: '撤销导入' }
  )
  if (!ok) return
  const r = store.restoreImport(result.logId)
  if (!r || !r.ok) {
    ElMessage.warning((r && r.reason) || '撤销失败')
    return
  }
  ElMessage.success('已撤销这次材料导入')
  close()
}
</script>

<style scoped>
.material-import-host :deep(.el-dialog__body) { padding-top: 8px; }
.mi-step { display: flex; flex-direction: column; gap: var(--sp-3); }
.mi-lead { margin: 0; font-size: var(--fs-sm); line-height: var(--lh-body); color: var(--text-2); }
.mi-lead strong { color: var(--text-1); }
.mi-hint { margin: 0; font-size: var(--fs-xs); line-height: var(--lh-body); color: var(--text-mute); overflow-wrap: anywhere; }
.mi-warn {
  margin: 0; padding: var(--sp-2) var(--sp-3); border-radius: var(--r-sm);
  background: var(--warn-soft); color: var(--warn-ink); font-size: var(--fs-xs); line-height: var(--lh-body);
}
.mi-drop {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: var(--sp-2);
  padding: var(--sp-6) var(--sp-5); text-align: center; border: 1px dashed var(--line-strong);
  border-radius: var(--r-lg); background: var(--card-2); cursor: pointer; transition: border-color .2s, background .2s;
}
.mi-drop:hover, .mi-drop.is-dragging { border-color: var(--accent); background: var(--accent-soft); }
.mi-drop:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.mi-drop__icon {
  display: grid; width: 48px; height: 48px; place-items: center; color: var(--accent);
  border: 1px solid var(--line); border-radius: var(--r-md); background: var(--card);
}
.mi-drop strong { font-size: var(--fs-body); color: var(--text-1); }
.mi-drop > span:not(.mi-drop__icon):not(.mi-drop__chips) { font-size: var(--fs-xs); color: var(--text-3); }
.mi-drop__chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.mi-drop__chips i {
  font-style: normal; font-size: var(--fs-2xs); color: var(--text-3);
  padding: 3px 8px; border: 1px solid var(--line-2); border-radius: var(--r-pill); background: var(--card);
}
.mi-file { display: none; }
.mi-sheets { display: flex; flex-direction: column; gap: var(--sp-3); max-height: 52vh; overflow-y: auto; padding-right: 2px; }
.mi-sheet { padding: var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--card); }
.mi-sheet.is-duplicate { opacity: .72; }
.mi-sheet__head { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); }
.mi-sheet__title { display: flex; align-items: baseline; gap: var(--sp-2); min-width: 0; }
.mi-sheet__title strong { font-size: var(--fs-sm); color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mi-sheet__title span { flex: none; font-size: var(--fs-2xs); color: var(--text-mute); }
.mi-sheet__header-row { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; margin-top: var(--sp-2); font-size: var(--fs-xs); color: var(--text-3); }
.mi-sheet__note { font-size: var(--fs-2xs); color: var(--text-mute); }
.mi-cols { display: flex; flex-wrap: wrap; gap: 5px; margin: var(--sp-2) 0; }
.mi-col {
  padding: 2px 7px; border: 1px solid var(--line-2); border-radius: var(--r-pill);
  background: var(--bg-sunken); color: var(--text-2); font-size: var(--fs-2xs);
}
.mi-peek__scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--r-sm); }
.mi-peek { width: 100%; border-collapse: collapse; font-size: var(--fs-2xs); }
.mi-peek th, .mi-peek td {
  padding: 6px 8px; text-align: left; white-space: nowrap; max-width: 260px;
  border-bottom: 1px solid var(--line-2); overflow: hidden; text-overflow: ellipsis;
}
.mi-peek th { background: var(--card-2); color: var(--text-3); font-weight: var(--weight-sb); }
.mi-peek td { color: var(--text-2); }
.mi-peek tr:last-child td { border-bottom: none; }
.mi-done { margin: 0; font-size: var(--fs-body); font-weight: var(--weight-sb); color: var(--success-ink); }
</style>
