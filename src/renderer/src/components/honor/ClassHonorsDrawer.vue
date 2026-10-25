<template>
  <el-drawer
    :model-value="modelValue"
    title="班级荣誉"
    size="min(760px, 94vw)"
    append-to-body
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ch">
      <div class="ch-top">
        <div>
          <div class="ch-title">班级集体荣誉</div>
          <div class="ch-sub">优秀班集体、先进班级等按班级登记；材料挂在班级荣誉本身，不复制到学生个人。</div>
        </div>
        <el-button type="primary" size="small" @click="startCreate">新增班级荣誉</el-button>
      </div>

      <div v-if="!items.length && !editingId && !isNew" class="ch-empty">
        <el-icon><Trophy /></el-icon>
        <span>还没有班级荣誉记录。</span>
      </div>
      <div v-else class="ch-layout">
        <div class="ch-list">
          <button
            v-for="r in items"
            :key="r.id"
            type="button"
            class="ch-card"
            :class="{ 'is-active': r.id === editingId }"
            @click="openEdit(r)"
          >
            <span class="ch-card__class">{{ r.className || '未填班级' }}</span>
            <span class="ch-card__title">{{ r.title || r.type || '班级荣誉' }}</span>
            <span class="ch-card__meta">{{ r.date || '未填日期' }} · {{ r.level || r.type || '未定级别' }}</span>
            <span class="ch-card__meta">材料 {{ statsOf(r.id).count }}<template v-if="statsOf(r.id).missing.length"> · 缺 {{ statsOf(r.id).missing.map(x => x.label).join('、') }}</template></span>
          </button>
        </div>

        <div v-if="isNew || editingId" class="ch-form">
          <div class="ch-form__head">
            <strong>{{ isNew ? '新增班级荣誉' : '编辑班级荣誉' }}</strong>
            <div class="ch-head-actions">
              <el-button v-if="!isNew" link size="small" @click="exportHonor">导出荣誉包</el-button>
              <el-button v-if="!isNew" link size="small" type="danger" @click="removeHonor">删除荣誉</el-button>
            </div>
          </div>
          <el-form label-width="82px" label-position="right">
            <el-form-item label="班级">
              <!-- 班委端单班工作区：荣誉固定记在绑定班，不提供班级选择 -->
              <span v-if="singleClass" class="ch-locked-class">{{ form.className || '未绑定班级' }}</span>
              <el-select v-else v-model="form.className" filterable allow-create default-first-option style="width: 100%" placeholder="选择或输入班级">
                <el-option v-for="c in classOptions" :key="c" :label="c" :value="c" />
              </el-select>
            </el-form-item>
            <el-form-item label="荣誉类型">
              <el-select v-model="form.type" style="width: 100%">
                <el-option v-for="t in CLASS_HONOR_TYPES" :key="t" :label="t" :value="t" />
              </el-select>
            </el-form-item>
            <el-form-item label="荣誉名称">
              <el-input v-model="form.title" placeholder="如：2026 年优秀班集体" />
            </el-form-item>
            <el-form-item label="级别">
              <el-select v-model="form.level" style="width: 100%">
                <el-option v-for="l in LEVELS" :key="l" :label="l" :value="l" />
              </el-select>
            </el-form-item>
            <el-form-item label="日期">
              <el-date-picker v-model="form.date" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
            </el-form-item>
            <el-form-item label="学期">
              <el-input v-model="form.term" placeholder="如：2026秋，可留空" />
            </el-form-item>
            <el-form-item label="颁发单位">
              <el-input v-model="form.issuer" placeholder="颁发单位" />
            </el-form-item>
            <el-form-item label="备注">
              <el-input v-model="form.notes" type="textarea" :rows="2" />
            </el-form-item>
          </el-form>
          <div class="ch-actions">
            <el-button size="small" @click="cancelEdit">取消</el-button>
            <el-button size="small" type="primary" @click="saveHonor">保存</el-button>
          </div>
          <template v-if="editingId">
            <el-divider content-position="left">班级荣誉材料</el-divider>
            <AttachmentPanel owner-type="honor" :owner-id="editingId" compact />
          </template>
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Trophy } from '@element-plus/icons-vue'
import { useAppStore } from '../../stores/appStore'
import { getMutationService } from '../../stores/mutation'
import { useWorkspaceCapabilities, cadreWorkspaceClassName, classScopeOptions } from '../../utils/workspaceContext'
import { today, uid } from '../../utils/dates'
import { logChangeTo } from '../../utils/operationLog'
import { confirmDanger } from '../../utils/confirmDanger'
import { missingCategories } from '../../utils/attachments/policy'
import { packageEntriesForOwners, exportMaterialsPackage } from '../../utils/materialsPackage'
import AttachmentPanel from '../attachments/AttachmentPanel.vue'

defineProps({ modelValue: { type: Boolean, default: false } })
defineEmits(['update:modelValue'])

const CLASS_HONOR_TYPES = ['优秀班集体', '先进班级', '文明班级', '优良学风班', '其他']
const LEVELS = ['校级', '院级', '市级', '省级', '国家级', '其他']
const store = useAppStore()
const mutation = getMutationService(store)
const { singleClass } = useWorkspaceCapabilities()
const boundClassName = computed(() => cadreWorkspaceClassName(store.settings))
const isNew = ref(false)
const editingId = ref('')
const form = reactive(emptyForm())

function emptyForm() {
  return {
    className: '',
    type: '优秀班集体',
    title: '',
    level: '校级',
    date: today(),
    term: '',
    issuer: '',
    notes: ''
  }
}

const items = computed(() => (Array.isArray(store.honor) ? store.honor : [])
  .filter(r => r && r.subjectType === 'class')
  .slice()
  .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))))
// 班委端候选只有绑定班（classScopeOptions 单班口径）；辅导员端照旧
const classOptions = computed(() => classScopeOptions(store).filter(Boolean))

function statsOf(id) {
  const list = (Array.isArray(store.attachments) ? store.attachments : [])
    .filter(a => a && a.ownerType === 'honor' && a.ownerId === id && !a.deletedAt)
  return { count: list.length, missing: missingCategories('honor', list) }
}

function startCreate() {
  editingId.value = ''
  isNew.value = true
  // 班委端新荣誉默认落在绑定班；辅导员端照旧手动选择
  Object.assign(form, { ...emptyForm(), className: singleClass ? boundClassName.value : '' })
}

function openEdit(record) {
  editingId.value = record.id
  isNew.value = false
  Object.assign(form, {
    className: record.className || '',
    type: record.type || '优秀班集体',
    title: record.title || '',
    level: record.level || '校级',
    date: record.date || today(),
    term: record.term || '',
    issuer: record.issuer || '',
    notes: record.notes || ''
  })
}

function cancelEdit() {
  editingId.value = ''
  isNew.value = false
  Object.assign(form, emptyForm())
}

function saveHonor() {
  if (!String(form.className || '').trim()) {
    ElMessage.warning('先选一个班级')
    return
  }
  if (!String(form.title || '').trim()) {
    ElMessage.warning('先填荣誉名称')
    return
  }
  const payload = {
    subjectType: 'class',
    className: String(form.className).trim(),
    type: form.type || '优秀班集体',
    title: String(form.title).trim(),
    level: form.level || '校级',
    date: form.date || today(),
    term: String(form.term || '').trim(),
    issuer: String(form.issuer || '').trim(),
    notes: String(form.notes || ''),
    updatedAt: new Date().toISOString()
  }
  if (!editingId.value) {
    const record = { id: uid('honor'), createdAt: new Date().toISOString(), ...payload }
    const result = mutation.createRecord({ collection: 'honor', record, reason: 'class-honor:create' })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || '班级荣誉创建失败')
      return
    }
    editingId.value = result.record.id
    isNew.value = false
    logChangeTo(store, { collection: 'honor', action: '添加', after: result.record, detail: `新增班级荣誉：${result.record.className} ${result.record.title}` })
    ElMessage.success('班级荣誉已创建，可以继续添加材料')
    return
  }
  const current = store.honor.find(r => r && r.id === editingId.value)
  if (!current) return
  const before = { ...current }
  const result = mutation.updateRecord({
    collection: 'honor',
    id: current.id,
    patch: payload,
    expectedRevision: current.revision,
    reason: 'class-honor:edit'
  })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '班级荣誉保存失败')
    return
  }
  logChangeTo(store, { collection: 'honor', action: '编辑', before, after: { ...result.record }, detail: `编辑班级荣誉：${result.record.className} ${result.record.title}` })
  ElMessage.success('班级荣誉已保存')
}

async function removeHonor() {
  const current = store.honor.find(r => r && r.id === editingId.value)
  if (!current) return
  if (!await confirmDanger(`将删除「${current.className} · ${current.title}」。材料会进入当前记录回收站。`, '确认删除班级荣誉')) return
  const now = new Date().toISOString()
  const operations = []
  for (const att of Array.isArray(store.attachments) ? store.attachments : []) {
    if (att.ownerType === 'honor' && att.ownerId === current.id && !att.deletedAt) {
      operations.push({
        type: 'update',
        collection: 'attachments',
        id: att.id,
        patch: { deletedAt: now },
        expectedRevision: att.revision
      })
    }
  }
  operations.push({
    type: 'delete',
    collection: 'honor',
    id: current.id,
    expectedRevision: current.revision
  })
  const result = mutation.applyBatch(operations, { reason: 'class-honor:delete' })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '班级荣誉删除失败')
    return
  }
  logChangeTo(store, { collection: 'honor', action: '删除', before: current, detail: `删除班级荣誉：${current.className} ${current.title}` })
  cancelEdit()
  ElMessage.success('班级荣誉已删除')
}

async function exportHonor() {
  const current = store.honor.find(r => r && r.id === editingId.value)
  if (!current) return
  await exportMaterialsPackage({
    fileName: `${current.className || '班级'} ${current.title || '班级荣誉'}-荣誉包.zip`,
    entries: packageEntriesForOwners(store, [{ ownerType: 'honor', ownerId: current.id }]),
    summary: {
      type: 'classHonor',
      className: current.className,
      title: current.title,
      honorType: current.type,
      level: current.level,
      date: current.date,
      term: current.term,
      issuer: current.issuer,
      notes: current.notes || ''
    }
  })
}
</script>

<style scoped>
.ch { display: flex; flex-direction: column; gap: 14px; }
.ch-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.ch-locked-class { display: inline-block; padding: 2px 10px; border-radius: var(--r-pill); background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
.ch-title { font-size: 14px; font-weight: 700; color: var(--text-1); }
.ch-sub { margin-top: 4px; font-size: 12px; color: var(--text-3); }
.ch-empty { display: flex; align-items: center; gap: 8px; padding: 20px 0; color: var(--text-3); font-size: 13px; }
.ch-layout { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 14px; align-items: start; }
.ch-list { display: flex; flex-direction: column; gap: 8px; }
.ch-card { display: flex; flex-direction: column; gap: 3px; text-align: left; padding: 10px; border: 1px solid var(--line); border-radius: var(--r-sm, 8px); background: var(--card); cursor: pointer; }
.ch-card.is-active { border-color: var(--accent); background: var(--accent-soft, rgba(79,124,255,.08)); }
.ch-card__class { font-size: 11px; color: var(--accent); }
.ch-card__title { font-size: 13px; font-weight: 600; color: var(--text-1); }
.ch-card__meta { font-size: 11px; color: var(--text-3); }
.ch-form { min-width: 0; }
.ch-form__head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.ch-head-actions { display: flex; align-items: center; gap: 4px; }
.ch-actions { display: flex; justify-content: flex-end; gap: 8px; }
@media (max-width: 700px) {
  .ch-layout { grid-template-columns: 1fr; }
  .ch-list { max-height: 180px; overflow: auto; }
}
</style>
