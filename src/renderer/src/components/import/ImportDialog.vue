<template>
  <!-- 单根：整个对话框（含 el-dialog 自己）都在这个根 div 里。
       多一个顶层节点会让宿主视图变成多根组件，<transition mode="out-in"> 一亮
       就永久空白（见 tests/singleRootViews.test.js）。 -->
  <div class="import-host">
    <el-dialog
      :model-value="modelValue"
      :title="title"
      width="620px"
      class="import-dialog"
      :close-on-click-modal="false"
      @update:model-value="v => emit('update:modelValue', v)"
      @closed="reset"
    >
      <!-- ① 选文件 -->
      <div v-if="step === 'pick'" class="imp-step">
        <p class="imp-lead">
          选一份 CSV / Excel（.xlsx、.xls）文件。表头写「学号」「姓名」「科目」这类常见叫法就认得出来，
          认不准的下一步可以自己改。数据只在本机处理。
        </p>
        <div class="imp-file-row">
          <el-button type="primary" @click="chooseFile">选择文件</el-button>
          <el-button link type="primary" @click="downloadTemplate">下载导入模板</el-button>
          <input ref="fileInput" class="imp-file" type="file" :accept="accept" @change="onFile">
        </div>
        <p v-if="sheet" class="imp-hint">
          模板里一共有这些列：{{ templateColumns }}。
        </p>
      </div>

      <!-- ② 对列 -->
      <div v-else-if="step === 'map'" class="imp-step">
        <p class="imp-lead">
          从 {{ fileName }} 读了 {{ rawCount }} 行数据、{{ columns.length }} 列。下面是我们按表头猜的对应关系，
          不对的可以改；选「不导入」就把这一列丢掉。
        </p>
        <div class="imp-map">
          <div v-for="col in columns" :key="col.idx" class="imp-map__row">
            <span class="imp-map__src" :title="col.header">{{ col.header || '（空列名）' }}</span>
            <span class="imp-map__arrow">→</span>
            <el-select v-model="col.field" filterable clearable size="small" placeholder="不导入" class="imp-map__sel">
              <el-option v-for="f in fieldOptions" :key="f.key" :label="f.label" :value="f.key" />
            </el-select>
          </div>
        </div>
        <p v-if="unmatched.length" class="imp-warn">
          还没认出来的列：{{ unmatched.join('、') }} —— 它们不会被导入。
        </p>
      </div>

      <!-- ③ 预演：会发生什么，原样报给用户 -->
      <div v-else-if="step === 'preview'" class="imp-step">
        <div class="imp-sum">
          <div class="imp-sum__item">
            <span class="imp-sum__n">{{ preview.added }}</span>
            <span class="imp-sum__l">新增</span>
          </div>
          <div class="imp-sum__item is-update">
            <span class="imp-sum__n">{{ preview.updated }}</span>
            <span class="imp-sum__l">更新</span>
          </div>
          <div class="imp-sum__item" :class="{ 'is-skip': preview.skipped }">
            <span class="imp-sum__n">{{ preview.skipped }}</span>
            <span class="imp-sum__l">跳过</span>
          </div>
        </div>

        <p v-if="!canImport" class="imp-warn">
          这份文件里没有一行能归档。请对照「下载导入模板」的表头整理后再来 ——
          至少要有{{ keyHint }}。
        </p>
        <p v-else class="imp-lead">
          共 {{ totalRows }} 行。确认后会记一条「导入」日志，导错了可以在操作日志里整体撤销。
        </p>

        <el-collapse v-if="preview.skippedRows && preview.skippedRows.length" class="imp-skip">
          <el-collapse-item :title="`查看跳过的 ${preview.skippedRows.length} 行（照着行号回文件里改）`" name="skip">
            <ul class="imp-skip__list">
              <li v-for="(s, i) in preview.skippedRows.slice(0, 50)" :key="i">
                <span class="imp-skip__line">第 {{ s.line }} 行</span>
                <span class="imp-skip__why">{{ s.reason }}</span>
              </li>
            </ul>
            <p v-if="preview.skippedRows.length > 50" class="imp-skip__more">
              只列出前 50 行，其余 {{ preview.skippedRows.length - 50 }} 行同理。
            </p>
          </el-collapse-item>
        </el-collapse>

        <p v-if="sensitiveUsed.length" class="imp-warn">
          这份文件里有{{ sensitiveUsed.join('、') }}等敏感信息，导入后存在本机、不会上传。
          转发文件时请留意。
        </p>
      </div>

      <!-- ④ 结果 + 撤销 -->
      <div v-else class="imp-step">
        <p class="imp-done">
          导入完成：新增 {{ result.added }} 条、更新 {{ result.updated }} 条<template v-if="result.skipped">，跳过 {{ result.skipped }} 行</template>。
        </p>
        <p v-if="result.skipped && result.skippedRows" class="imp-warn">
          跳过的 {{ result.skipped }} 行没有入库。按「上一步」能看到每一行的原因，
          关掉对话框后也可以在操作日志里找到这次导入。
        </p>
        <p v-if="logId" class="imp-lead">
          选错文件、表头串了列？可以整体撤销 —— 新增的会被删掉，覆盖过的会还原成导入前的样子。
        </p>
        <p v-else class="imp-warn">这次的改动没能记进操作日志，因此不提供"一键撤销"。</p>
      </div>

      <template #footer>
        <el-button v-if="step === 'pick' || step === 'result'" @click="close">
          {{ step === 'result' ? '完成' : '取消' }}
        </el-button>
        <template v-else>
          <el-button @click="back">上一步</el-button>
          <el-button v-if="step === 'map'" type="primary" @click="goPreview">下一步</el-button>
          <el-button v-else type="primary" :disabled="!canImport" @click="doImport">
            确认导入 {{ preview.added + preview.updated }} 条
          </el-button>
        </template>
        <el-button v-if="step === 'result' && logId" type="primary" plain @click="undo">撤销这次导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
/**
 * 通用导入对话框：选文件 → 对列 → 预演 → 落入 + 可撤销。
 *
 * 为什么要有这么一个通用的：批次 2 之前，全仓只有学生名单能导入，其余
 * （成绩/课表/心理摸排）只能一条一条手输。而"导入"里真正难的从来不是读文件，
 * 是**读进来之后**那三件事 —— 认不认得出一条记录、会不会把没提供的列清空、
 * 认不出的行怎么办。那三件事已经在 utils/importRows.js 里写死成一份，
 * 这里就只做界面：把"会发生什么"在按下确认之前原样摆给用户看。
 *
 * 分四步而不是一个确认框，是因为这个场景里的错误几乎都发生在"表头对不上"上：
 * 一份教务系统导出的成绩表，列名可能叫「课程名称」「成绩」「学号」——猜错一列，
 * 300 条数据就会静静地落到错误的字段里。所以猜的结果必须**先亮出来给人看**。
 *
 * 撤销走 `store.restoreImport(logId)`：与操作日志页那个入口是**同一条**回退逻辑
 * （台账挂在日志上，落了盘），这样关掉这个页面之后仍然撤得回来。
 */
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { getSheet, sheetAliases, sheetFieldOptions } from '../../utils/dataSheets'
import { readTable, mapRows, mapTable } from '../../utils/importer'
import { mergeRows } from '../../utils/importRows'
import { logChangeTo } from '../../utils/operationLog'
import { downloadSheetTemplate } from '../../utils/sheetDownload'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 要导入哪张表（dataSheets 的 collection，如 'students' / 'scores'） */
  collection: { type: String, required: true }
})
const emit = defineEmits(['update:modelValue', 'done'])

const store = useAppStore()
const sheet = computed(() => getSheet(props.collection))
const title = computed(() => `导入${sheet.value ? sheet.value.label : ''}`)
const accept = '.csv,.xlsx,.xls,.json'
const fieldOptions = computed(() => (sheet.value ? sheetFieldOptions(sheet.value) : []))
const templateColumns = computed(() => {
  const s = sheet.value
  if (!s) return ''
  return [...(s.template || []), ...(s.templateSensitive || [])].map(f => f.label).join('、')
})
/** 这张表里"敏感"的那几列（声明里就是单独一份，不用另抄） */
const sensitiveKeys = computed(() => new Set((sheet.value?.exportSensitive || []).map(f => f.key)))

const step = ref('pick')
const fileName = ref('')
const fileInput = ref(null)
const table = ref({ headers: [], rows: [], lines: [] })
const objects = ref(null)          // JSON 那条路：本身就是记录数组，没有表头可对
const columns = reactive([])       // [{ idx, header, field }]
const preview = ref({ added: 0, updated: 0, skipped: 0, skippedRows: [] })
const result = ref({ added: 0, updated: 0, skipped: 0, skippedRows: [] })
const logId = ref('')

const rawCount = computed(() => objects.value ? objects.value.length : table.value.rows.length)
const unmatched = computed(() => columns.filter(c => !c.field).map(c => c.header))
const keyHint = computed(() => {
  const s = sheet.value
  if (!s) return '学号或姓名'
  return (s.key || []).map(k => {
    const hit = (s.template || []).find(f => f.key === k)
    return hit ? hit.label.replace(/【[^】]*】/g, '') : k
  }).join(' / ')
})
const sensitiveUsed = computed(() => {
  const used = new Set(columns.filter(c => c.field).map(c => c.field))
  return fieldOptions.value.filter(f => used.has(f.key) && sensitiveKeys.value.has(f.key)).map(f => f.label)
})

/** 当前列映射切出来的行（对列那一步改一列，这里跟着变） */
const mapped = computed(() => {
  if (objects.value) return { rows: objects.value, lines: [] }
  return mapRows(columns.map(c => c.field), table.value)
})
const totalRows = computed(() => mapped.value.rows.length)
const canImport = computed(() => !!sheet.value && (preview.value.added > 0 || preview.value.updated > 0))

function reset() {
  step.value = 'pick'
  fileName.value = ''
  table.value = { headers: [], rows: [], lines: [] }
  objects.value = null
  columns.splice(0, columns.length)
  preview.value = { added: 0, updated: 0, skipped: 0, skippedRows: [] }
  result.value = { added: 0, updated: 0, skipped: 0, skippedRows: [] }
  logId.value = ''
  if (fileInput.value) fileInput.value.value = ''
}

/** 关对话框时清干净：下一次打开不该看到上一次的文件名与统计 */
watch(() => props.modelValue, v => { if (v === false) reset() })

function close() {
  emit('update:modelValue', false)
}

function back() {
  if (step.value === 'preview') step.value = objects.value ? 'pick' : 'map'
  else if (step.value === 'map') step.value = 'pick'
}

function chooseFile() {
  fileInput.value?.click()
}

function downloadTemplate() {
  if (downloadSheetTemplate(sheet.value)) ElMessage.success('模板已下载')
}

async function onFile(e) {
  const file = e.target.files?.[0]
  if (!file) return
  fileName.value = file.name
  let t
  try {
    t = await readTable(file)
  } catch (err) {
    ElMessage.error(err.message || '读文件失败')
    reset()
    return
  }

  if (t.objects) {
    // JSON 是"已经是记录数组"（导出留底那种），没有表头可对，直接进预演
    objects.value = t.objects
    table.value = { headers: [], rows: [], lines: [] }
    columns.splice(0, columns.length)
  } else {
    objects.value = null
    table.value = t
    const { fields } = mapTable(sheetAliases(sheet.value), t)
    columns.splice(0, columns.length)
    ;(t.headers || []).forEach((h, idx) => columns.push({ idx, header: String(h ?? ''), field: fields[idx] || '' }))
  }

  if (!rawCount.value) {
    ElMessage.error('没有读出数据行，请确认文件里有表头和数据（或者换一份文件）')
    reset()
    return
  }
  if (objects.value) goPreview()
  else if (!columns.some(c => c.field)) {
    // 一列都没认出来：把"对列"这步交给用户自己选，而不是直接把他挡在门外
    step.value = 'map'
    ElMessage.warning('这份文件的表头一个也没认出来，请在下面手动指认每一列')
  } else step.value = 'map'
}

/** 预演：真的跑一遍 dry-run，不是另算一套数字 */
function goPreview() {
  const { rows, lines } = mapped.value
  preview.value = mergeRows(target(), rows, {
    sheet: sheet.value, students: store.students, dryRun: true, detail: true, lines
  })
  step.value = 'preview'
}

function target() {
  return store[props.collection] || []
}

function doImport() {
  const { rows, lines } = mapped.value
  // journal:true → 这次导入的台账（新增了哪些 id、覆盖了哪些记录的原样）。撤销靠它；
  // 没它就只能"再导一份对的"，新增的那些还留在库里。
  const stat = mergeRows(target(), rows, {
    sheet: sheet.value, students: store.students, journal: true, detail: true, lines
  })
  store.markDirty(props.collection)

  const summary = `新增 ${stat.added} 条，更新 ${stat.updated} 条` + (stat.skipped ? `，跳过 ${stat.skipped} 行` : '')
  // 台账挂在日志上而不是只放在这个对话框的内存里：导错了往往当场看不出来
  // （翻完名单才发觉），那时对话框早关了。落盘的日志让"操作日志"里也撤得动。
  const log = logChangeTo(store, {
    collection: props.collection,
    action: '导入',
    count: stat.added + stat.updated,
    source: 'import',
    detail: `${sheet.value.label}导入（${fileName.value}）：${summary}`,
    extra: stat.undo ? { undoImport: { collection: props.collection, journal: stat.undo } } : undefined
  })

  result.value = stat
  logId.value = (log && log.id) || ''
  step.value = 'result'
  emit('done', { stat, logId: logId.value, fileName: fileName.value })
}

function undo() {
  const r = store.restoreImport(logId.value)
  if (!r.ok) {
    ElMessage.warning(r.reason || '撤销失败')
    close()
    return
  }
  ElMessage.success(`已撤销这次导入：删掉新增 ${r.removed} 条、还原 ${r.restored} 条`)
  close()
}
</script>

<style scoped>
/* 对话框自己不该被撑满，表格类的内容给它一点呼吸 */
.import-host :deep(.el-dialog__body) { padding-top: 8px; }
.import-host :deep(.el-dialog__footer) { padding-top: 6px; }

.imp-step { display: flex; flex-direction: column; gap: var(--sp-3); }

.imp-lead {
  margin: 0;
  font-size: var(--fs-sm);
  line-height: var(--lh-body);
  color: var(--text-2);
}
.imp-hint {
  margin: 0;
  font-size: var(--fs-xs);
  color: var(--text-mute);
  line-height: var(--lh-body);
}
.imp-warn {
  margin: 0;
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-sm);
  background: var(--warn-soft);
  color: var(--warn-ink);
  font-size: var(--fs-xs);
  line-height: var(--lh-body);
}

.imp-file-row { display: flex; align-items: center; gap: var(--sp-2); }
.imp-file { display: none; }

/* 对列：左边原始表头、右边字段下拉 */
.imp-map {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  max-height: 320px;
  overflow-y: auto;
  padding-right: var(--sp-1);
}
.imp-map__row {
  display: grid;
  grid-template-columns: 1fr 18px 200px;
  align-items: center;
  gap: var(--sp-2);
  padding: 3px 0;
}
.imp-map__src {
  font-size: var(--fs-xs);
  color: var(--text-1);
  font-weight: var(--weight-sb);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.imp-map__arrow { color: var(--text-mute); font-size: var(--fs-xs); text-align: center; }
.imp-map__sel { width: 100%; }

/* 预演：三个数字 */
.imp-sum {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--sp-2);
}
.imp-sum__item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: var(--sp-3) 0;
  border-radius: var(--r-md);
  background: var(--ok-soft);
}
.imp-sum__item.is-update { background: var(--accent-soft); }
.imp-sum__item.is-skip { background: var(--warn-soft); }
.imp-sum__n { font-size: var(--fs-h1); font-weight: var(--weight-bd); color: var(--text-1); }
.imp-sum__l { font-size: var(--fs-2xs); color: var(--text-3); }

/* 跳过明细 */
.imp-skip { border-top: none; }
.imp-skip :deep(.el-collapse-item__header) { font-size: var(--fs-xs); color: var(--text-2); }
.imp-skip__list {
  margin: 0;
  padding-left: 0;
  list-style: none;
  max-height: 220px;
  overflow-y: auto;
}
.imp-skip__list li {
  display: flex;
  gap: var(--sp-2);
  padding: 3px 0;
  font-size: var(--fs-xs);
  line-height: var(--lh-body);
}
.imp-skip__line { color: var(--danger-ink); flex: 0 0 auto; }
.imp-skip__why { color: var(--text-2); }
.imp-skip__more { margin: var(--sp-1) 0 0; font-size: var(--fs-2xs); color: var(--text-mute); }

.imp-done {
  margin: 0;
  font-size: var(--fs-body);
  font-weight: var(--weight-sb);
  color: var(--success-ink);
}
</style>
