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
        <el-option v-for="m in MODULES" :key="m" :label="m" :value="m" />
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
import PageHeader from '../../components/common/PageHeader.vue'

const MODULES = ['students', 'talks', 'attendance', 'leave', 'dorm', 'psych', 'discipline', 'finance', 'honor']
const store = useAppStore()
const { workspace, canExport, ensureClassId } = useCadreWorkspace(store)
const mode = ref('full')
const module = ref('students')
const range = ref(null)
const selectedIds = ref([])
const exporting = ref(false)
const SENSITIVE_MODULES = ['psych']

function studentIds() {
  const cls = workspace.value?.name
  const students = cls
    ? (store.students || []).filter(s => s && s.class === cls)
    : []
  return new Set(students.map(s => String(s.id)).filter(Boolean))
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
    return (store.students || []).filter(s => s && s.class === workspace.value?.name)
  }
  const ids = studentIds()
  return (store[key] || []).filter(record =>
    record && inRange(record) && (record.studentId ? ids.has(String(record.studentId)) : false)
  )
}

const currentModuleRecords = computed(() => filterRecords(module.value))

function recordLabel(record) {
  const name = record?.studentName || record?.name || ''
  const title = record?.title || record?.type || record?.stage || record?.studentNo || ''
  const date = String(record?.date || '').slice(0, 10)
  return [name, title, date].filter(Boolean).join(' · ') || String(record?.id || '')
}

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
  // R8：导出前提示先在辅导员端备份，避免交接包导入覆盖辅导员端现有数据。
  try {
    await ElMessageBox.confirm(
      '导出前请先在辅导员端完成数据备份。确认已在辅导员端备份现有数据，再继续导出交接包。',
      '导出前提示',
      { type: 'warning', confirmButtonText: '已备份，继续导出', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  exporting.value = true
  try {
    ensureClassId()
    const classId = String(workspace.value?.classId || '')
    if (!classId) {
      ElMessage.error('班级工作区缺少主键，请重新创建工作区')
      return
    }
    const modules = buildModules()
    const recordCounts = Object.fromEntries(Object.entries(modules).map(([k, v]) => [k, v.length]))
    const sensitiveModules = Object.keys(modules).filter(key => SENSITIVE_MODULES.includes(key))
    let password = ''
    if (sensitiveModules.length) {
      try {
        const { value } = await ElMessageBox.prompt(
          '本次导出包含心理摸排等敏感模块，将用口令加密。请设置至少 6 位口令，并务必记住。',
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
