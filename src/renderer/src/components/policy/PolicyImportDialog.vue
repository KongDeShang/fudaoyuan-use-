/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="visible"
    title="导入政策文件"
    width="720px"
    :close-on-click-modal="false"
    :close-on-press-escape="!saving"
    :show-close="!saving"
    destroy-on-close
    @close="$emit('close')"
  >
    <!-- ① 选文件。拖放是鼠标专属的，所以这块必须同时是键盘可达的：
         v-activate 把它放进 tab 序列，Enter/Space 走的就是同一个 pickFile。 -->
    <div
      class="drop-zone"
      :class="{ 'drop-zone--over': dragOver }"
      v-activate
      role="button"
      :aria-label="'选择政策文件，当前' + (file ? file.name : '未选择')"
      @click="pickFile"
      @dragover.prevent="dragOver = true"
      @dragleave.prevent="dragOver = false"
      @drop.prevent="onDrop"
    >
      <el-icon class="drop-zone__icon"><UploadFilled /></el-icon>
      <div class="drop-zone__title">把政策文件拖进来，或点这里选择</div>
      <div class="drop-zone__hint">
        PDF / Word(.docx) / 纯文本 / 图片(jpg,png,webp) 能自动提取正文（扫描件 PDF 自动图片识别）；其它类型也能附在记录上，只是提不出文字
      </div>
      <input ref="fileInput" type="file" class="drop-zone__input" @change="onPicked" />
    </div>

    <!-- ② 解析结果 -->
    <div v-if="file" class="file-line">
      <el-icon><Document /></el-icon>
      <span class="file-line__name" :title="file.name">{{ file.name }}</span>
      <span class="file-line__size">{{ sizeText(file.size) }}</span>
      <el-button link size="small" @click="clearFile">换一个</el-button>
    </div>

    <div v-if="parsing" class="parse-state">
      <el-progress :percentage="progress" :stroke-width="6" />
      <span class="parse-state__label">{{ progressLabel || '正在读取…' }}</span>
    </div>

    <!-- 「提不出字」必须说出来。不说的话，用户之后在检索里找不到这份文件，
         只会以为软件坏了 —— 而真相是这张扫描件本来就没有可复制的文字。 -->
    <el-alert
      v-if="parseNote"
      class="parse-note"
      type="warning"
      :closable="false"
      show-icon
      :title="parseNote"
    />
    <el-alert
      v-if="parseError"
      class="parse-note"
      type="info"
      :closable="false"
      show-icon
      :title="parseError"
    />
    <div v-if="parsedPages.length" class="extract-preview">
      <div class="extract-preview__head">
        已提取 {{ charsText }}，共 {{ parsedPages.length }} 页 —— 全文会存进本机，用于检索和「政策问答」的出处
      </div>
      <pre class="extract-preview__body">{{ previewText }}</pre>
    </div>

    <!-- ③ 元数据 -->
    <el-form ref="formRef" :model="form" :rules="rules" label-width="90px" class="meta-form" scroll-to-error>
      <el-form-item label="标题" prop="title">
        <el-input v-model="form.title" placeholder="政策标题" />
      </el-form-item>
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="分类">
            <el-select v-model="form.category" placeholder="分类" clearable style="width: 100%">
              <el-option v-for="c in categories" :key="c" :label="c" :value="c" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="状态">
            <el-select v-model="form.status" placeholder="未标注" clearable style="width: 100%">
              <el-option v-for="s in statuses" :key="s" :label="s" :value="s" />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="发布单位">
            <el-input v-model="form.issuer" placeholder="发布单位" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="文号">
            <el-input v-model="form.docNo" placeholder="文件编号" />
          </el-form-item>
        </el-col>
      </el-row>
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="发布日期" prop="date">
            <el-date-picker
              v-model="form.date"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="生效日期">
            <el-date-picker
              v-model="form.effectiveDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="与发布日期不同时才填"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item label="标签">
        <el-select
          v-model="tagList"
          multiple
          filterable
          allow-create
          default-first-option
          placeholder="敲一个词回车就是一个标签"
          style="width: 100%"
        >
          <el-option v-for="t in knownTags" :key="t" :label="t" :value="t" />
        </el-select>
      </el-form-item>
      <el-form-item label="来源链接">
        <el-input v-model="form.sourceUrl" placeholder="原文出处网址（可空）" />
      </el-form-item>
      <el-form-item label="摘要">
        <el-input v-model="form.summary" type="textarea" :rows="2" placeholder="一句话说明这份文件讲了什么" />
      </el-form-item>
    </el-form>

    <div v-if="guessed.length" class="guess-hint">
      带「{{ guessed.join('、') }}」是从文件名推出来的，请核对后再保存。
    </div>

    <template #footer>
      <el-button :disabled="saving" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="onSave">保存入库</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { uid, today } from '../../utils/dates'
import { getMutationService } from '../../stores/mutation'
import { readableIpcError } from '../../utils/ipcError'
import { addPolicyFile } from '../../utils/ebridge'
import { createImportRecoveryPoint } from '../../utils/importRecovery'
import { parseDocumentFile, unsupportedNote } from '../../utils/docParser'
import {
  POLICY_CATEGORIES, POLICY_STATUSES, MAX_ATTACH_MB,
  splitTags, joinTags, sizeText, parsedFromResult
} from '../../utils/policy'

const emit = defineEmits(['saved', 'close'])

const store = useAppStore()
const mutation = getMutationService(store)
const visible = ref(false)
const fileInput = ref(null)
const formRef = ref(null)
const file = ref(null)
const dragOver = ref(false)
const parsing = ref(false)
const saving = ref(false)
const progress = ref(0)
const progressLabel = ref('')
const parseNote = ref('')
const parseError = ref('')
/**
 * 解析结果整份留着，而不是只留 pages。
 *
 * 曾经只留 pages，然后在保存时用 `/只入库了前/.test(parseNote)` 反推"截断过没有" ——
 * 那是拿一句**给人看的文案**当判据：文案改一个字，truncated 就悄悄变成 false，
 * 而界面上什么都不会变。解析器返回的是 booleans，就用 booleans。
 */
const parseResult = ref(null)
const parsedPages = computed(() => parseResult.value?.pages || [])
const guessed = ref([])

const categories = POLICY_CATEGORIES
const statuses = POLICY_STATUSES

const form = reactive({
  title: '', category: '', issuer: '', docNo: '', date: '',
  effectiveDate: '', status: '', sourceUrl: '', summary: ''
})
const tagList = ref([])

const rules = {
  title: [{ required: true, message: '请填写标题', trigger: 'blur' }],
  date: [{ required: true, message: '请选择发布日期', trigger: 'change' }]
}

/** 已经有过的标签，供选择（本地记录里出现过的词，不另存一份字典） */
const knownTags = computed(() => {
  const seen = new Set()
  for (const p of store.policy || []) {
    for (const t of splitTags(p && p.tags)) seen.add(t)
  }
  return [...seen].sort((a, b) => a.localeCompare(b, 'zh'))
})

const charsText = computed(() => {
  const n = parsedPages.value.reduce((sum, p) => sum + (p.text || '').length, 0)
  return n >= 10000 ? `${(n / 10000).toFixed(1)} 万字` : `${n} 字`
})

/** 正文前 400 字预览。**不预填进「正文」字段** —— 那会让同一段文字存两份 */
const previewText = computed(() => {
  const joined = parsedPages.value.map(p => p.text).filter(Boolean).join('\n\n')
  return joined.length > 400 ? joined.slice(0, 400) + '\n……' : joined
})

function pickFile() {
  fileInput.value?.click()
}

/** 从文件名推标题与文号。推出来的值会被标出来让用户核对，不偷偷用。 */
function guessFromName(name) {
  const base = String(name || '').replace(/\.[^.]+$/, '').trim()
  guessed.value = []
  if (base) {
    form.title = base
    guessed.value.push('标题')
  }
  // 文号只认两种明确写法：〔2024〕12号 / [2024]12号
  const m = base.match(/[〔[［【]\s*(\d{4})\s*[〕\]］】]\s*(\d+)\s*号/)
  if (m) {
    form.docNo = `〔${m[1]}〕${m[2]}号`
    guessed.value.push('文号')
  } else if (form.docNo) {
    form.docNo = ''
  }
}

function resetParse() {
  progress.value = 0
  progressLabel.value = ''
  parseNote.value = ''
  parseError.value = ''
  parseResult.value = null
}

async function acceptFile(f) {
  if (!f) return
  resetParse()
  file.value = f
  guessFromName(f.name)

  if (f.size > MAX_ATTACH_MB * 1024 * 1024) {
    parseError.value = `文件过大：上限 ${MAX_ATTACH_MB}MB（这个文件 ${sizeText(f.size)}）`
    return
  }

  parsing.value = true
  try {
    const r = await parseDocumentFile(f, {
      onProgress: (pct, label) => { progress.value = pct; progressLabel.value = label }
    })
    if (!r.ok) {
      // 解析不成功不影响入库：文件照样能附上，只是没有可检索的正文。
      parseError.value = r.reason === 'unsupported' ? unsupportedNote(f.name) : r.error
      return
    }
    parseResult.value = r
    parseNote.value = r.note || ''
  } finally {
    parsing.value = false
    progress.value = 100
  }
}

function onPicked(e) {
  const input = e.target
  const f = input?.files && input.files[0]
  // 同一个文件连选两次也要能触发 change
  if (input) input.value = ''
  acceptFile(f)
}

function onDrop(e) {
  dragOver.value = false
  const f = e.dataTransfer?.files && e.dataTransfer.files[0]
  acceptFile(f)
}

function clearFile() {
  file.value = null
  resetParse()
}

async function requestImportRecovery() {
  const recovery = await createImportRecoveryPoint(store)
  if (recovery.ok) return recovery
  if (!recovery.browser) {
    await ElMessageBox.alert(
      `政策入库已中止，现有数据没有改变。自动备份失败：${recovery.error || '未知原因'}。`
      + '请先到「设置 → 安全与数据」检查备份目录和磁盘空间，再重新导入。',
      '未能创建导入前恢复点',
      { type: 'error', confirmButtonText: '知道了' }
    ).catch(() => {})
    return null
  }
  try {
    await ElMessageBox.confirm(
      '浏览器预览模式不能自动创建本机恢复点。正式使用时请用桌面版导入；'
      + '如果只是预览界面，可以继续，但这次入库无法从恢复点整体找回。',
      '没有自动恢复点',
      { type: 'warning', confirmButtonText: '仅在预览中继续', cancelButtonText: '取消入库' }
    )
  } catch (_) {
    return null
  }
  return { ...recovery, accepted: true }
}

/**
 * 入库。
 *
 * 顺序是**先落盘、再写记录**：反过来的话，落盘失败会留下一条"声称有附件、
 * 文件却不在"的记录 —— 那正是这个功能最不该有的状态。落盘成功而写记录失败
 * 也不完美（多一个没被引用的文件），但它是无害的那一侧：用户重试一次即可，
 * 而界面不会撒谎。
 */
async function onSave() {
  if (saving.value) return
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch (_) {
    return
  }
  saving.value = true
  try {
    const recovery = await requestImportRecovery()
    if (!recovery) return
    let attached = null
    if (file.value) {
      const buf = await file.value.arrayBuffer()
      const res = await addPolicyFile({ name: file.value.name, buffer: new Uint8Array(buf) })
      if (!res || res.ok === false) {
        // 附件存不下就不要硬存记录：留着弹窗，让用户换文件或去掉附件再试
        ElMessage.error('附件保存失败：' + (res?.error || '未知原因'))
        return
      }
      attached = {
        name: res.name,
        storedName: res.storedName,
        ext: res.ext,
        size: res.size,
        addedAt: new Date().toISOString()
      }
    }

    // 提不出正文的文件也**留一份 parsed**（pages 为空）：这样"解析过、没有字"
    // 和"从没解析过"在库里是两件事，界面上一眼能分清，用户才知道该不该去要一份
    // 电子版。映射本身在 utils/policy.js（详情抽屉的「替换文件」「现在提取」共用同一份）。
    const parsed = parsedFromResult(parseResult.value)

    const record = {
      id: uid('pol'),
      title: form.title.trim(),
      category: form.category || '',
      issuer: form.issuer.trim(),
      docNo: form.docNo.trim(),
      date: form.date || '',
      effectiveDate: form.effectiveDate || '',
      status: form.status || '',
      tags: joinTags(tagList.value),
      sourceUrl: form.sourceUrl.trim(),
      summary: form.summary.trim(),
      content: '',
      notes: '',
      file: attached,
      parsed,
      createdAt: today()
    }
    const result = mutation.createRecord({
      collection: 'policy',
      record,
      reason: 'policy:import',
      auditExtra: { action: '导入' }
    })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || '政策入库失败')
      return
    }
    ElMessage.success(
      `已入库：${result.record.title}`
      + (recovery.ok ? '（已在导入前自动备份）' : '（浏览器预览模式，无自动恢复点）')
    )
    emit('saved', result.record)
    visible.value = false
  } catch (err) {
    ElMessage.error('保存失败：' + readableIpcError(err))
  } finally {
    saving.value = false
  }
}

function open() {
  file.value = null
  resetParse()
  guessed.value = []
  tagList.value = []
  Object.assign(form, {
    title: '', category: '', issuer: '', docNo: '', date: '',
    effectiveDate: '', status: '', sourceUrl: '', summary: ''
  })
  visible.value = true
}

defineExpose({ open })
</script>

<style scoped>
.drop-zone {
  border: 1px dashed var(--line-2, #dcdfe6);
  border-radius: var(--r-sm, 8px);
  padding: 20px;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
}
.drop-zone:hover,
.drop-zone--over {
  border-color: var(--el-color-primary, #409eff);
  background: var(--card-2, #fafafa);
}
/* 键盘走到这里时要和鼠标悬停一样看得出来 */
.drop-zone:focus-visible {
  border-color: var(--el-color-primary, #409eff);
  background: var(--card-2, #fafafa);
}
.drop-zone__icon { font-size: 26px; color: var(--text-3, #909399); }
.drop-zone__title { font-size: 14px; color: var(--text-1, #303133); margin-top: 6px; }
.drop-zone__hint { font-size: 12px; color: var(--text-3, #909399); margin-top: 6px; line-height: 1.6; }
.drop-zone__input { display: none; }

.file-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-2, #606266);
}
.file-line__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-line__size { color: var(--text-3, #909399); }

.parse-state { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.parse-state :deep(.el-progress) { flex: 1; }
.parse-state__label { font-size: 12px; color: var(--text-3, #909399); white-space: nowrap; }

.parse-note { margin-top: 12px; }

.extract-preview { margin-top: 12px; }
.extract-preview__head { font-size: 12px; color: var(--text-2, #606266); margin-bottom: 6px; }
.extract-preview__body {
  margin: 0;
  max-height: 120px;
  overflow: auto;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  background: var(--card-2, #fafafa);
  border-radius: var(--r-sm, 8px);
  color: var(--text-2, #606266);
}

.meta-form { margin-top: 16px; }
.guess-hint { font-size: 12px; color: var(--text-3, #909399); margin-top: -6px; }
</style>
