<template>
  <!-- U-8：加 -view 后缀让全局 [class$="-view"] 宽度外壳接住（1920 下不再拉满失控）。 -->
  <div class="cadre-export cadre-export-view">
    <PageHeader title="班级交接导出" subtitle="把本班数据按模块打包成 .ewclass，交给辅导员导入" />
    <p v-if="workspace.source === 'demo'" class="cadre-export__warn">本班包含演示数据，暂不能导出正式交接包。</p>
    <div class="cadre-export__form">
      <el-radio-group v-model="mode" aria-label="导出范围">
        <el-radio value="full">完整班级</el-radio>
        <el-radio value="single">单个模块</el-radio>
      </el-radio-group>
      <el-select v-if="mode === 'single'" v-model="module" placeholder="选择模块" aria-label="选择导出模块" style="width: 220px">
        <el-option v-for="m in MODULES" :key="m" :label="MODULE_LABELS[m] || m" :value="m" />
      </el-select>
      <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD" aria-label="记录日期范围" placeholder="记录日期范围" />
      <el-button type="primary" :loading="exporting" :disabled="!canExport" @click="doExport">导出 .ewclass</el-button>
    </div>
    <div v-if="mode === 'single'" class="cadre-export__records">
      <div class="cadre-export__records-title">勾选记录（不勾 = 导出该模块全部）</div>
      <el-checkbox-group v-model="selectedIds" class="cadre-export__records-list">
        <el-checkbox v-for="r in currentModuleRecords" :key="r.id" :label="r.id" :value="r.id">
          {{ recordLabel(r) }}
        </el-checkbox>
      </el-checkbox-group>
      <p class="cadre-export__hint">已勾 {{ selectedIds.length }} 条（当前模块，共 {{ currentModuleRecords.length }} 条）</p>
    </div>
    <p class="cadre-export__hint">正式导入以 .ewclass 为准；Excel 仅用于人工查看。</p>
    <p class="cadre-export__hint">
      将导出 {{ exportPreview.total }} 条记录（含班级级 {{ exportPreview.classLevel }} 条）·
      模块 {{ exportPreview.modules }} 个 · 附件 {{ exportPreview.attachments }} 个（缺失 {{ exportPreview.missing }} 个）
    </p>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { useCadreWorkspace } from './cadreWorkspace'
import { saveClassPackage, readAttachmentFile } from '../../utils/ebridge'
import { uid, today } from '../../utils/dates'
import { encryptBackup } from '../../utils/crypto'
import { withBusy } from '../../utils/busyFeedback'
import { confirmExport } from '../../utils/exportGuard'
import PageHeader from '../../components/common/PageHeader.vue'
import {
  CLASS_PACKAGE_MODULES, CLASS_PACKAGE_MODULE_LABELS, CLASS_PACKAGE_SENSITIVE_MODULES
} from '../../utils/cadre/classPackageModules'

// M-10：模块清单与主进程 ALLOWED_MODULES 对齐，不再是「导得出去的 9 个」。
const MODULES = CLASS_PACKAGE_MODULES
const MODULE_LABELS = CLASS_PACKAGE_MODULE_LABELS
const store = useAppStore()
const { workspace, canExport, ensureClassId } = useCadreWorkspace(store)
const mode = ref('full')
const module = ref('students')
const range = ref(null)
const selectedIds = ref([])
const exporting = ref(false)
// M-11：谈话/预警/困难/处分/家长联系方式同样属于敏感内容，一律加密。
const SENSITIVE_MODULES = CLASS_PACKAGE_SENSITIVE_MODULES
/** 没有 studentId 的班级级模块：工作区本来就是单班，这类记录默认都属于本班。 */
const CLASS_LEVEL_MODULES = new Set(['meeting', 'tasks', 'safety', 'reviewRounds', 'workSummaries', 'node'])

/** 班级名规范化：去首尾空格、合并内部空格、全角空格/全角字母数字转半角（防止「一班」与「一班 」对不上）。 */
function normalizeClassName(value) {
  return String(value || '')
    .replace(/\u3000/g, ' ')
    .replace(/\uFF01-\uFF5E/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\s+/g, ' ')
    .trim()
}

/** 记录是否属于当前班：班级名或 classId 任一命中即算（旧数据只有班级名）。 */
function belongsToClass(record) {
  if (!record || typeof record !== 'object') return false
  const name = normalizeClassName(workspace.value?.name || '')
  const classId = String(workspace.value?.classId || '')
  if (name && normalizeClassName(record.class) === name) return true
  if (classId && String(record.classId || '') === classId) return true
  return false
}

function studentIds() {
  return new Set((store.students || [])
    .filter(s => belongsToClass(s))
    .map(s => String(s.id))
    .filter(Boolean))
}

function inRange(record) {
  const [from, to] = range.value || []
  const date = record?.date || record?.createdAt || ''
  if (!from && !to) return true
  if (!date) return !from && !to
  return (!from || String(date) >= from) && (!to || String(date) <= to)
}

function filterRecords(key) {
  if (key === 'students') {
    return (store.students || []).filter(s => belongsToClass(s))
  }
  const ids = studentIds()
  return (store[key] || []).filter(record => {
    if (!record || !inRange(record)) return false
    if (record.studentId) return ids.has(String(record.studentId))
    // M-10：班会、任务、安全事件这类没有 studentId 的班级级记录也要导出，
    // 否则交接包会「看起来成功、实际少了半个班的工作」。
    if (CLASS_LEVEL_MODULES.has(key)) return belongsToClass(record) || (!record.class && !record.classId)
    return belongsToClass(record)
  })
}

const currentModuleRecords = computed(() => filterRecords(module.value))

function recordLabel(record) {
  const name = record?.studentName || record?.name || ''
  const title = record?.title || record?.type || record?.stage || record?.studentNo || ''
  const date = String(record?.date || '').slice(0, 10)
  return [name, title, date].filter(Boolean).join(' · ') || String(record?.id || '')
}

/** M-10：导出前预览——条数、模块数、班级级条数、附件数与缺失附件数。 */
const exportPreview = computed(() => {
  const modules = buildModules()
  const keys = Object.keys(modules)
  const total = keys.reduce((sum, key) => sum + (modules[key]?.length || 0), 0)
  const classLevel = keys.reduce((sum, key) => sum + (CLASS_LEVEL_MODULES.has(key)
    ? (modules[key] || []).filter(record => record && !record.studentId).length
    : 0), 0)
  const exportedModules = new Set(keys)
  const selected = new Set(selectedIds.value.map(String))
  let attachments = 0
  let missing = 0
  for (const meta of (store.attachments || [])) {
    if (!meta || meta.deletedAt || !meta.sha256) continue
    if (!exportedModules.has(meta.ownerType)) continue
    if (mode.value === 'single' && selected.size && !(meta.ownerType === module.value && selected.has(String(meta.ownerId)))) continue
    if (!meta.storedName) {
      missing += 1
      continue
    }
    attachments += 1
  }
  return { total, modules: keys.length, classLevel, attachments, missing }
})

function buildModules() {
  const list = mode.value === 'full' ? MODULES : [module.value]
  const selected = new Set(selectedIds.value.map(String))
  const modules = {}
  for (const key of list) {
    let records = filterRecords(key)
    if (mode.value === 'single' && selected.size) {
      records = records.filter(r => selected.has(String(r.id)))
    }
    modules[key] = records
  }
  return modules
}

async function doExport() {
  if (!canExport.value || exporting.value) return
  ensureClassId()
  const classId = String(workspace.value?.classId || '')
  if (!classId) {
    ElMessage.error('班级工作区缺少主键，请重新创建工作区')
    return
  }
  const modules = buildModules()
  const recordCounts = Object.fromEntries(Object.entries(modules).map(([k, v]) => [k, v.length]))
  const sensitiveModules = Object.keys(modules).filter(key => SENSITIVE_MODULES.includes(key))
  // R8 + B1-2：导出前提示先在辅导员端备份，并由统一导出确认框列出范围/条数/敏感字段。
  const totalCount = Object.values(modules).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0)
  const ok = await confirmExport({
    title: '导出前提示',
    scope: '班级交接包（.ewclass）— 请先在辅导员端完成数据备份',
    count: totalCount,
    sensitiveFields: sensitiveModules.map(key => MODULE_LABELS[key] || key),
    masked: false
  })
  if (!ok) return
  exporting.value = true
  try {
    let password = ''
    if (sensitiveModules.length) {
      try {
        const { value } = await ElMessageBox.prompt(
          '本次导出包含心理、谈话、预警、困难、处分、家长联系等敏感模块，将用口令加密。请设置至少 6 位口令，并务必记住。',
          '设置敏感模块口令',
          {
            inputType: 'password',
            inputPlaceholder: '请输入至少 6 位口令',
            confirmButtonText: '加密导出',
            cancelButtonText: '取消',
            inputValidator: value => (String(value || '').length >= 6) || '口令至少 6 位'
          }
        )
        password = String(value || '')
      } catch (_) {
        return
      }
    }
    // 口令确认之后的「加密 + 读附件字节 + 落包」可能要好一会——统一进行中反馈（A-4）。
    const result = await withBusy(async () => {
      for (const key of sensitiveModules) {
        modules[key] = await encryptBackup(modules[key], password)
      }
      // X-1：材料附件真的随包走——按导出范围收集元数据并读出字节。
      const exportedModules = new Set(Object.keys(modules))
      const selected = new Set(selectedIds.value.map(String))
      const attachmentItems = []
      const attachmentBytes = {}
      let missingFiles = 0
      for (const meta of (store.attachments || [])) {
        if (!meta || meta.deletedAt || !meta.sha256 || !meta.storedName) continue
        if (!exportedModules.has(meta.ownerType)) continue
        // 单模块勾选模式下，附件必须属于被勾选的记录。
        if (mode.value === 'single' && selected.size && !(meta.ownerType === module.value && selected.has(String(meta.ownerId)))) continue
        const read = await readAttachmentFile({
          storedName: meta.storedName,
          fileId: meta.id,
          name: meta.name,
          sha256: meta.sha256
        })
        if (!read.ok || !read.data) {
          missingFiles += 1
          continue
        }
        attachmentItems.push({
          name: meta.name,
          sha256: meta.sha256,
          size: Number(read.size ?? meta.bytes) || 0,
          ownerType: String(meta.ownerType || ''),
          ownerId: String(meta.ownerId || ''),
          category: String(meta.category || 'other'),
          sensitive: meta.sensitive === true
        })
        attachmentBytes[meta.sha256] = { name: meta.name, data: read.data }
      }

      const manifest = {
        schemaVersion: 1,
        packageId: uid('pkg'),
        classId,
        // M-2：带上班级名，导入端才能显示「这个包是哪个班的」。
        className: String(workspace.value?.name || ''),
        sourceDevice: '本机',
        exportedBy: store.settings?.userName || '本机用户',
        exportedAt: new Date().toISOString(),
        timeRange: { from: range.value?.[0] || '', to: range.value?.[1] || '' },
        moduleList: Object.keys(modules),
        recordCounts,
        recordIds: mode.value === 'single' && selectedIds.value.length
          ? { [module.value]: selectedIds.value }
          : {},
        attachments: attachmentItems,
        // M-10：班级级记录（无 studentId）标注 scope:'class'，预览与导入端据此核对。
        recordScope: Object.fromEntries(Object.keys(recordCounts).map(key => [
          key,
          (modules[key] || []).some(record => record && !record.studentId) ? 'class' : 'student'
        ])),
        encrypted: sensitiveModules.length > 0,
        sensitiveModules
      }
      const saved = await saveClassPackage({
        fileName: `${workspace.value.name}_${today()}.ewclass`,
        manifest,
        modules,
        attachments: attachmentBytes
      })
      return { saved, missingFiles }
    }, { text: '正在打包交接文件…' })
    if (!result.saved.ok) ElMessage.error(result.saved.error || '导出失败')
    else if (result.missingFiles) ElMessage.warning(`已导出：${result.saved.path}（${result.missingFiles} 个附件文件缺失，未随包）`)
    else ElMessage.success(`已导出：${result.saved.path}`)
  } catch (error) {
    ElMessage.error(error?.message || '导出失败，请重试')
  } finally {
    exporting.value = false
  }
}
</script>

<style scoped>
.cadre-export { padding: 16px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--card); }
.cadre-export h3 { margin: 0 0 12px; font-size: 16px; }
.cadre-export__form { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.cadre-export__warn { color: var(--warn-ink); font-size: var(--fs-sm); }
.cadre-export__hint { color: var(--text-3); font-size: var(--fs-xs); margin: 12px 0 0; }
.cadre-export__records { margin-top: 12px; padding-top: 12px; border-top: 1px dashed var(--line-2); }
.cadre-export__records-title { font-size: var(--fs-sm); color: var(--text-2); font-weight: 600; margin-bottom: 8px; }
.cadre-export__records-list { display: flex; flex-direction: column; gap: 4px; max-height: 260px; overflow: auto; }
</style>
