<template>
  <el-dialog
    v-model="visible"
    title="导入班级交接包"
    width="680px"
    :close-on-click-modal="false"
    @closed="reset"
  >
    <div v-if="!pkg" class="cp-empty">
      还没有选择班级交接包。点击「选择文件」后，会先校验哈希再显示预览。
    </div>
    <div v-else class="cp-body">
      <p class="cp-source">
        来源：{{ pkg.manifest.exportedBy || '未知导出人' }} · {{ pkg.manifest.exportedAt || '' }}
        · 模块 {{ pkg.manifest.moduleList?.length || 0 }} 个 · 附件 {{ (pkg.manifest.attachments || []).length }} 个
      </p>
      <div v-for="m in plan.modules" :key="m.collection" class="cp-row">
        <span class="cp-collection">{{ m.collection }}</span>
        <span>新增 {{ m.added }} · 更新 {{ m.updated }} · 跳过 {{ m.skipped }}</span>
      </div>
      <div v-if="plan.suggestedDeletes.length" class="cp-warn">
        建议删除 {{ plan.suggestedDeletes.length }} 条：仅作为建议列出，确认后不会自动删除。
      </div>
      <div v-if="plan.unknownFields.length" class="cp-unknown">
        <strong>新字段确认</strong>
        <label v-for="f in plan.unknownFields" :key="`${f.recordId}:${f.fields.join(',')}`" class="cp-field">
          <el-checkbox
            :model-value="approvedKeys.includes(fieldKey(f))"
            @change="toggleField(f)"
          >
            {{ f.name || f.recordId }}：{{ f.fields.join('、') }}
          </el-checkbox>
        </label>
      </div>
    </div>
    <template #footer>
      <el-button @click="choose">选择文件</el-button>
      <el-button @click="visible = false">取消</el-button>
      <el-button
        type="primary"
        :disabled="!pkg || plan.unknownFields.length !== approvedKeys.length"
        :loading="importing"
        @click="confirmImport"
      >
        确认导入
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { openClassPackage } from '../../utils/ebridge'
import { createImportRecoveryPoint } from '../../utils/importRecovery'
import { decryptBackup } from '../../utils/crypto'
import {
  applyClassPackageImport, buildClassPackageImport, importClassPackageAttachments
} from '../../utils/cadre/classPackageImport'

defineOptions({ name: 'ClassPackageImportDialog' })

const store = useAppStore()
const visible = ref(false)
const pkg = ref(null)
const plan = ref({ modules: [], unknownFields: [], suggestedDeletes: [] })
const approvedKeys = ref([])
const importing = ref(false)

function fieldKey(field) {
  return `${field.recordId}:${field.fields.join('|')}`
}

function toggleField(field) {
  const key = fieldKey(field)
  const at = approvedKeys.value.indexOf(key)
  if (at >= 0) approvedKeys.value.splice(at, 1)
  else approvedKeys.value.push(key)
}

function refreshPlan() {
  if (!pkg.value) return
  plan.value = buildClassPackageImport(
    store,
    pkg.value.manifest,
    pkg.value.modules,
    { allowedUnknownFields: new Set(approvedKeys.value) }
  )
}

watch(approvedKeys, refreshPlan, { deep: true })

async function choose() {
  const opened = await openClassPackage()
  if (!opened.ok) {
    if (!opened.canceled) ElMessage.error(opened.error || '班级包读取失败')
    return
  }
  const modules = { ...opened.modules }
  if (opened.manifest.encrypted && Array.isArray(opened.manifest.sensitiveModules)) {
    try {
      const { value } = await ElMessageBox.prompt(
        '这个班级包包含加密的敏感模块，请输入导出时设置的口令。',
        '输入口令',
        { inputType: 'password', inputPlaceholder: '请输入口令', confirmButtonText: '解密', cancelButtonText: '取消' }
      )
      for (const key of opened.manifest.sensitiveModules) {
        if (key in modules) modules[key] = await decryptBackup(modules[key], String(value || ''))
      }
    } catch (error) {
      if (error === 'cancel' || error === 'close') return
      ElMessage.error(error?.message || '口令错误或包已损坏')
      return
    }
  }
  pkg.value = { manifest: opened.manifest, modules, attachments: opened.attachments || {} }
  approvedKeys.value = []
  refreshPlan()
}

async function confirmImport() {
  if (!pkg.value || importing.value) return
  importing.value = true
  try {
    const recovery = await createImportRecoveryPoint(store)
    if (!recovery.ok) {
      if (!recovery.browser) {
        await ElMessageBox.alert(
          `班级包导入已中止，现有数据没有改变。自动备份失败：${recovery.error || '未知原因'}`,
          '未能创建恢复点',
          { type: 'error', confirmButtonText: '知道了' }
        ).catch(() => {})
      }
      return
    }
    const applied = applyClassPackageImport(store, plan.value)
    if (!applied.ok) {
      ElMessage.error(applied.conflict?.message || '班级包导入失败，现有数据没有改变')
      return
    }
    // X-1：数据落地后把随包附件写回附件库（按 sha256 去重）。
    const attachmentResult = await importClassPackageAttachments(store, pkg.value.manifest, pkg.value.attachments)
    ElMessage.success(`班级交接包已导入（附件 ${attachmentResult.imported} 个）`)
    visible.value = false
  } finally {
    importing.value = false
  }
}

function reset() {
  pkg.value = null
  plan.value = { modules: [], unknownFields: [], suggestedDeletes: [] }
  approvedKeys.value = []
}

function open() {
  visible.value = true
}

defineExpose({ open })
</script>

<style scoped>
.cp-empty { padding: 16px 0; color: var(--text-mute); font-size: var(--fs-sm); }
.cp-body { display: flex; flex-direction: column; gap: var(--sp-3); }
.cp-source { margin: 0; color: var(--text-2); font-size: var(--fs-sm); }
.cp-row {
  display: flex; justify-content: space-between; gap: var(--sp-3);
  padding: var(--sp-2) var(--sp-3); border: 1px solid var(--line);
  border-radius: var(--r-sm); background: var(--bg-sunken);
  font-size: var(--fs-sm); color: var(--text-2);
}
.cp-collection { font-weight: var(--weight-sb); color: var(--text-1); }
.cp-warn {
  padding: var(--sp-2) var(--sp-3); border-radius: var(--r-sm);
  background: var(--warn-soft); color: var(--warn-ink); font-size: var(--fs-xs);
}
.cp-unknown { display: flex; flex-direction: column; gap: var(--sp-2); }
.cp-unknown strong { font-size: var(--fs-sm); color: var(--text-1); }
.cp-field { font-size: var(--fs-xs); color: var(--text-2); }
</style>
