<template>
  <div class="pm-panel">
    <div class="pm-head">
      <div>
        <div class="pm-title">支部 / 团员会议</div>
        <div class="pm-sub">按事件保存会议照片、签到、记录和决议。</div>
      </div>
      <el-button type="primary" size="small" @click="startCreate">新增会议</el-button>
    </div>

    <div v-if="!items.length" class="pm-empty">
      <el-icon><Notebook /></el-icon>
      <span>还没有党团会议记录。</span>
    </div>
    <div v-else class="pm-list">
      <button
        v-for="m in items"
        :key="m.id"
        type="button"
        class="pm-card"
        @click="openEdit(m)"
      >
        <span class="pm-card__type">{{ m.type || '会议' }}</span>
        <span class="pm-card__title">{{ m.title || '未命名会议' }}</span>
        <span class="pm-card__meta">{{ m.date || '未填日期' }} · {{ m.branch || '未填支部/班级' }} · 应到 {{ m.expectedCount ?? '—' }} / 实到 {{ m.actualCount ?? '—' }}</span>
        <span v-if="m.attendeeNames" class="pm-card__meta">参会：{{ m.attendeeNames }}</span>
        <span class="pm-card__meta">材料 {{ statsOf(m.id).count }}<template v-if="statsOf(m.id).missing.length"> · 缺 {{ statsOf(m.id).missing.map(x => x.label).join('、') }}</template></span>
      </button>
    </div>

    <el-drawer
      v-model="editorOpen"
      :title="editingId ? '编辑党团会议' : '新增党团会议'"
      size="min(680px, 94vw)"
      append-to-body
      @closed="resetForm"
    >
      <el-form label-width="92px" label-position="right">
        <el-form-item label="会议类型">
          <el-select v-model="form.type" style="width: 100%">
            <el-option v-for="t in MEETING_KINDS" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="标题">
          <el-input v-model="form.title" placeholder="如：2026 年秋季支部党员大会" />
        </el-form-item>
        <el-form-item label="日期">
          <el-date-picker v-model="form.date" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="支部/班级">
          <el-input v-model="form.branch" placeholder="支部或班级" />
        </el-form-item>
        <el-form-item label="主持人">
          <el-input v-model="form.host" placeholder="主持人" />
        </el-form-item>
        <el-form-item label="应到/实到">
          <div class="pm-counts">
            <el-input-number v-model="form.expectedCount" :min="0" controls-position="right" />
            <span>/</span>
            <el-input-number v-model="form.actualCount" :min="0" controls-position="right" />
          </div>
        </el-form-item>
        <el-form-item label="参会名单">
          <el-input v-model="form.attendeeNames" type="textarea" :rows="2" placeholder="姓名用顿号或逗号分隔；可不填，以签到表为准" />
        </el-form-item>
        <el-form-item label="议题">
          <el-input v-model="form.agenda" type="textarea" :rows="2" placeholder="本次会议议题" />
        </el-form-item>
        <el-form-item label="决议/纪要">
          <el-input v-model="form.resolution" type="textarea" :rows="2" placeholder="形成的决议或纪要摘要" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.notes" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <div class="pm-actions">
        <el-button v-if="editingId" size="small" @click="exportMeeting">导出会议包</el-button>
        <el-button v-if="editingId" size="small" type="danger" plain @click="removeMeeting">删除会议</el-button>
        <span class="pm-spacer"></span>
        <el-button size="small" @click="editorOpen = false">取消</el-button>
        <el-button size="small" type="primary" @click="saveMeeting">保存</el-button>
      </div>

      <template v-if="editingId">
        <el-divider content-position="left">会议材料</el-divider>
        <AttachmentPanel owner-type="partyMeeting" :owner-id="editingId" compact />
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Notebook } from '@element-plus/icons-vue'
import { useAppStore } from '../../stores/appStore'
import { getMutationService } from '../../stores/mutation'
import { today, uid } from '../../utils/dates'
import { logChangeTo } from '../../utils/operationLog'
import { confirmDanger } from '../../utils/confirmDanger'
import { missingCategories } from '../../utils/attachments/policy'
import { packageEntriesForOwners, exportMaterialsPackage } from '../../utils/materialsPackage'
import AttachmentPanel from '../attachments/AttachmentPanel.vue'

const MEETING_KINDS = ['支部委员会', '党员大会', '团支委会', '团员大会', '主题党日', '团日活动', '其他']
const store = useAppStore()
const mutation = getMutationService(store)
const editorOpen = ref(false)
const editingId = ref('')
const form = reactive(emptyForm())

function emptyForm() {
  return {
    type: '支部委员会',
    title: '',
    date: today(),
    branch: '',
    host: '',
    expectedCount: 0,
    actualCount: 0,
    attendeeNames: '',
    agenda: '',
    resolution: '',
    notes: ''
  }
}

const items = computed(() => (Array.isArray(store.partyMeetings) ? store.partyMeetings : [])
  .slice()
  .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))))

function statsOf(id) {
  const list = (Array.isArray(store.attachments) ? store.attachments : [])
    .filter(a => a && a.ownerType === 'partyMeeting' && a.ownerId === id && !a.deletedAt)
  return { count: list.length, missing: missingCategories('partyMeeting', list) }
}

function startCreate() {
  editingId.value = ''
  Object.assign(form, emptyForm())
  editorOpen.value = true
}

function openEdit(record) {
  editingId.value = record.id
  Object.assign(form, {
    type: record.type || '支部委员会',
    title: record.title || '',
    date: record.date || today(),
    branch: record.branch || '',
    host: record.host || '',
    expectedCount: Number(record.expectedCount) || 0,
    actualCount: Number(record.actualCount) || 0,
    attendeeNames: record.attendeeNames || '',
    agenda: record.agenda || '',
    resolution: record.resolution || '',
    notes: record.notes || ''
  })
  editorOpen.value = true
}

function resetForm() {
  editingId.value = ''
  Object.assign(form, emptyForm())
}

function saveMeeting() {
  if (!String(form.title || '').trim()) {
    ElMessage.warning('先填会议标题')
    return
  }
  const payload = {
    type: form.type || '支部委员会',
    title: String(form.title).trim(),
    date: form.date || today(),
    branch: String(form.branch || '').trim(),
    host: String(form.host || '').trim(),
    expectedCount: Number(form.expectedCount) || 0,
    actualCount: Number(form.actualCount) || 0,
    attendeeNames: String(form.attendeeNames || '').trim(),
    agenda: String(form.agenda || ''),
    resolution: String(form.resolution || ''),
    notes: String(form.notes || ''),
    updatedAt: new Date().toISOString()
  }
  if (!editingId.value) {
    const record = { id: uid('pm'), createdAt: new Date().toISOString(), ...payload }
    const result = mutation.createRecord({ collection: 'partyMeetings', record, reason: 'party-meeting:create' })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || '会议创建失败')
      return
    }
    editingId.value = result.record.id
    logChangeTo(store, { collection: 'partyMeetings', action: '添加', after: result.record, detail: `新增党团会议：${result.record.title}` })
    ElMessage.success('会议已创建，可以继续添加材料')
    return
  }
  const current = store.partyMeetings.find(x => x && x.id === editingId.value)
  if (!current) return
  const before = { ...current }
  const result = mutation.updateRecord({
    collection: 'partyMeetings',
    id: current.id,
    patch: payload,
    expectedRevision: current.revision,
    reason: 'party-meeting:edit'
  })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '会议保存失败')
    return
  }
  logChangeTo(store, { collection: 'partyMeetings', action: '编辑', before, after: { ...result.record }, detail: `编辑党团会议：${result.record.title}` })
  ElMessage.success('会议已保存')
}

async function exportMeeting() {
  const current = store.partyMeetings.find(x => x && x.id === editingId.value)
  if (!current) return
  await exportMaterialsPackage({
    fileName: `${current.date || '未填日期'} ${current.title || '党团会议'}-会议包.zip`,
    entries: packageEntriesForOwners(store, [{ ownerType: 'partyMeeting', ownerId: current.id }]),
    summary: {
      type: 'partyMeeting',
      meetingType: current.type,
      title: current.title,
      date: current.date,
      branch: current.branch,
      host: current.host,
      expectedCount: current.expectedCount,
      actualCount: current.actualCount,
      attendeeNames: current.attendeeNames,
      agenda: current.agenda,
      resolution: current.resolution,
      notes: current.notes || ''
    }
  })
}

async function removeMeeting() {  const current = store.partyMeetings.find(x => x && x.id === editingId.value)
  if (!current) return
  if (!await confirmDanger(`将删除会议「${current.title}」。其材料会进入材料回收站，30 天内可恢复。`, '确认删除党团会议')) return
  const now = new Date().toISOString()
  const operations = []
  for (const att of Array.isArray(store.attachments) ? store.attachments : []) {
    if (att.ownerType === 'partyMeeting' && att.ownerId === current.id && !att.deletedAt) {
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
    collection: 'partyMeetings',
    id: current.id,
    expectedRevision: current.revision
  })
  const result = mutation.applyBatch(operations, { reason: 'party-meeting:delete' })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '会议删除失败')
    return
  }
  logChangeTo(store, { collection: 'partyMeetings', action: '删除', before: current, detail: `删除党团会议：${current.title}` })
  editorOpen.value = false
  ElMessage.success('会议已删除')
}
</script>

<style scoped>
.pm-panel { display: flex; flex-direction: column; gap: 12px; }
.pm-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.pm-title { font-size: 15px; font-weight: 700; color: var(--text-1); }
.pm-sub { margin-top: 4px; font-size: 12px; color: var(--text-3); }
.pm-empty { display: flex; align-items: center; gap: 8px; padding: 24px 0; color: var(--text-3); font-size: 13px; }
.pm-list { display: flex; flex-direction: column; gap: 8px; }
.pm-card { display: flex; flex-direction: column; gap: 4px; text-align: left; padding: 12px; border: 1px solid var(--line); border-radius: var(--r-sm, 8px); background: var(--card); cursor: pointer; }
.pm-card:hover { border-color: var(--accent); }
.pm-card__type { font-size: 11px; color: var(--accent); }
.pm-card__title { font-size: 14px; font-weight: 600; color: var(--text-1); }
.pm-card__meta { font-size: 12px; color: var(--text-3); }
.pm-counts { display: flex; align-items: center; gap: 8px; }
.pm-actions { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
.pm-spacer { flex: 1; }
</style>
