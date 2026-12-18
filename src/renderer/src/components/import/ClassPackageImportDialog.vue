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
        · 班级：{{ pkg.manifest.className || '未标注' }}
        · 模块 {{ pkg.manifest.moduleList?.length || 0 }} 个 · 附件 {{ (pkg.manifest.attachments || []).length }} 个
      </p>
      <div v-if="plan.signature" class="cp-sign" :class="plan.signature.valid ? 'cp-sign--ok' : (plan.signature.unsigned ? 'cp-sign--warn' : 'cp-sign--bad')">
        签名：{{ plan.signatureLabel }}
        <span v-if="plan.signature.valid">（核对通过：文件内容未被改动）</span>
        <span v-else-if="plan.signature.unsigned">（旧版本导出的包仍可导入，但无法证明来源）</span>
        <span v-else>（这个包可能被人改过，请勿导入）</span>
      </div>
      <p class="cp-sign__note">
        签名为本机离线校验，只证明「内容与导出时一致、没被改动」，不证明这份包一定由该班导出。
        请核对来源班级与导出人是否是你认识的人；跨设备信任锚将在后续版本补齐。
      </p>
      <div v-if="pkg.manifest.classId && store.settings?.cadreWorkspace?.classId && String(pkg.manifest.classId) !== String(store.settings.cadreWorkspace.classId)" class="cp-warn">
        班级不一致：包内「{{ pkg.manifest.className || pkg.manifest.classId }}」≠ 当前「{{ store.settings.cadreWorkspace.name || store.settings.cadreWorkspace.classId }}」。
        继续导入需要二次确认。
      </div>
      <div v-for="m in plan.modules" :key="m.collection" class="cp-row">
        <span class="cp-collection">{{ m.collection }}</span>
        <span>新增 {{ m.added }} · 更新 {{ m.updated }} · 跳过 {{ m.skipped }}<template v-if="m.invalid">（不合格 {{ m.invalid }}）</template></span>
      </div>
      <div v-if="plan.invalidRows?.length" class="cp-warn">
        有 {{ plan.invalidRows.length }} 条记录没通过校验，不会导入：
        <div v-for="row in plan.invalidRows.slice(0, 5)" :key="`${row.collection}:${row.recordId}`" class="cp-field">
          {{ row.name || row.recordId }}：{{ row.message }}
        </div>
      </div>
      <div v-if="plan.classConflicts?.length" class="cp-warn">
        有 {{ plan.classConflicts.length }} 个学号在本机属于别的班级（跨班导入）：
        <div v-for="row in plan.classConflicts.slice(0, 5)" :key="row.studentNo" class="cp-field">
          {{ row.name }}（{{ row.studentNo }}）：本机 {{ row.localClass }} → 包内 {{ row.incomingClass }}
        </div>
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
      <el-button v-if="lastImport" text type="warning" :loading="undoing" @click="undoLast">撤销上次导入</el-button>
      <el-button v-if="lastImport" text @click="exportLastReport">导出导入报告</el-button>
      <el-button
        type="primary"
        :disabled="!pkg || plan.signature?.valid === false || plan.unknownFields.length !== approvedKeys.length"
        :loading="importing"
        @click="confirmImport"
      >
        确认导入
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { openClassPackage } from '../../utils/ebridge'
import { createImportRecoveryPoint } from '../../utils/importRecovery'
import { decryptBackup } from '../../utils/crypto'
import {
  applyClassPackageImport, buildClassPackageImport, classPackageImportHistory,
  importClassPackageAttachments, undoClassPackageImport
} from '../../utils/cadre/classPackageImport'
import { exportJSON } from '../../utils/exportSheets'

defineOptions({ name: 'ClassPackageImportDialog' })

const store = useAppStore()
const visible = ref(false)
const pkg = ref(null)
const plan = ref({ modules: [], unknownFields: [], suggestedDeletes: [], invalidRows: [], classConflicts: [] })
const approvedKeys = ref([])
const importing = ref(false)
const undoing = ref(false)

/** M-13：最近一次可撤销的导入（设置里保留 20 条报告）。 */
const lastImport = computed(() => {
  const history = classPackageImportHistory(store)
  return [...history].reverse().find(item => item && !item.undoneAt) || null
})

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
    {
      allowedUnknownFields: new Set(approvedKeys.value),
      signatureValid: pkg.value.signature?.valid === true,
      signatureCode: pkg.value.signature?.code || 'UNSIGNED'
    }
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
  pkg.value = {
    manifest: opened.manifest,
    modules,
    attachments: opened.attachments || {},
    signature: opened.signature || { valid: false, code: 'UNSIGNED', publicKey: '' }
  }
  approvedKeys.value = []
  refreshPlan()
}

async function confirmImport() {
  if (!pkg.value || importing.value) return
  if (plan.value.signature?.valid === false) {
    ElMessage.error(plan.value.signatureLabel || '班级包签名无效，不能导入')
    return
  }
  // M-2：跨班信号必须显式确认，不能「看起来很成功」地把别人的班导进来。
  if (plan.value.classConflicts?.length) {
    try {
      await ElMessageBox.confirm(
        `这个包里 ${plan.value.classConflicts.length} 个学号在本机属于别的班级。继续导入会把它们并入包内班级，请确认这确实是你要的数据。`,
        '检测到跨班导入',
        { type: 'warning', confirmButtonText: '确认继续', cancelButtonText: '取消' }
      )
    } catch (_) {
      return
    }
  }
  // M-2：包内 classId 与当前工作区 classId 不一致 → 二次确认。
  const localClassId = String(store.settings?.cadreWorkspace?.classId || '')
  const packageClassId = String(pkg.value.manifest?.classId || '')
  if (localClassId && packageClassId && localClassId !== packageClassId) {
    try {
      await ElMessageBox.confirm(
        `这个包属于「${pkg.value.manifest.className || packageClassId}」，当前工作区是「${store.settings?.cadreWorkspace?.name || localClassId}」。`
        + '确认要导入到当前班级吗？',
        '班级不一致',
        { type: 'warning', confirmButtonText: '我确认导入到当前班级', cancelButtonText: '取消' }
      )
    } catch (_) {
      return
    }
    plan.value = buildClassPackageImport(
      store,
      pkg.value.manifest,
      pkg.value.modules,
      {
        allowedUnknownFields: new Set(approvedKeys.value),
        signatureValid: pkg.value.signature?.valid === true,
        signatureCode: pkg.value.signature?.code || 'UNSIGNED',
        crossClassConfirmed: true
      }
    )
  }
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
    // X-1：数据落地后把随包附件写回附件库（按 sha256 去重，走统一 mutation）。
    const attachmentResult = await importClassPackageAttachments(store, pkg.value.manifest, pkg.value.attachments)
    const report = lastImport.value
    const counts = report?.counts || {}
    ElMessage.success(
      `班级交接包已导入：生效 ${counts.applied || 0} 条`
      + (counts.duplicate ? `，重复跳过 ${counts.duplicate} 条` : '')
      + (counts.unchanged ? `，无变化 ${counts.unchanged} 条` : '')
      + (plan.value.invalidRows?.length ? `，校验未通过 ${plan.value.invalidRows.length} 条` : '')
      + `（附件 ${attachmentResult.imported} 个）`
    )
    visible.value = false
  } finally {
    importing.value = false
  }
}

/** M-13：导出最近一次导入报告（JSON，复用现有 exportJSON 通道）。 */
function exportLastReport() {
  const report = lastImport.value
  if (!report) return
  exportJSON(`班级交接包导入报告-${report.className || report.packageId || '班级'}`, report)
}

/** M-13：整批撤销——新增的删除、更新的恢复成导入前的值。 */
async function undoLast() {
  const report = lastImport.value
  if (!report || undoing.value) return
  try {
    await ElMessageBox.confirm(
      `将撤销 ${report.importedAt?.slice(0, 16).replace('T', ' ') || '上次'} 导入的「${report.className || report.packageId}」：`
      + '新增的记录会被删除，更新过的记录恢复成导入前的值。',
      '撤销这次导入',
      { type: 'warning', confirmButtonText: '确认撤销', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  undoing.value = true
  try {
    const result = undoClassPackageImport(store, report.batchId)
    if (!result.ok) return ElMessage.error(result.conflict?.message || result.reason || '撤销失败')
    if (result.unrestored?.length) {
      ElMessage.warning(`部分记录导入后被修改过，未自动回滚 ${result.unrestored.length} 条：` + result.unrestored.slice(0, 3).map(u => u.id).join('、'))
    } else {
      ElMessage.success('已撤销这次导入')
    }
  } finally {
    undoing.value = false
  }
}

function reset() {
  pkg.value = null
  plan.value = { modules: [], unknownFields: [], suggestedDeletes: [], invalidRows: [], classConflicts: [] }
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
.cp-sign { padding: var(--sp-2) var(--sp-3); border-radius: var(--r-sm); font-size: var(--fs-xs); }
.cp-sign--ok { background: var(--ok-soft); color: var(--success-ink); }
.cp-sign--warn { background: var(--warn-soft); color: var(--warn-ink); }
.cp-sign--bad { background: var(--danger-soft); color: var(--danger-ink); }
.cp-sign__note { margin: var(--sp-1) 0 var(--sp-2); color: var(--text-mute, #667085); font-size: var(--fs-xs); line-height: 1.6; }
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
