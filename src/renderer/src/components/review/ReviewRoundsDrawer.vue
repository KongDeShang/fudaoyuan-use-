<template>
  <!-- P-4：embedded 时不再套抽屉，直接作为全页正文（评议详情页复用同一份逻辑）。 -->
  <component
    :is="embedded ? 'div' : 'el-drawer'"
    v-bind="embedded ? {} : {
      modelValue,
      title: `${module === 'honor' ? '评优' : '资助'}评议批次`,
      size: '100%',
      appendToBody: true
    }"
    :class="embedded ? 'rr-embedded' : ''"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div v-if="modelValue || embedded" class="rr" :class="{ 'rr--fullscreen': !embedded }">
      <!-- F：全屏模式下顶部固定操作条——标题/语境 + 主次操作，保存不再沉在表单底部。 -->
      <div v-if="!embedded" class="rr-topbar">
        <div class="rr-topbar__left">
          <span class="rr-topbar__heading">
            {{ isNew ? `新建${moduleText}评议` : (form.title || `${moduleText}评议批次`) }}
          </span>
          <span v-if="className || form.term" class="rr-topbar__ctx">
            {{ [className, form.term || props.term].filter(Boolean).join(' · ') }}
          </span>
        </div>
        <div class="rr-topbar__actions">
          <template v-if="editingId || isNew">
            <el-button :disabled="saving" @click="cancelEdit">取消</el-button>
            <el-button type="primary" :loading="saving" :disabled="!editable" @click="saveRound">保存批次</el-button>
          </template>
          <el-button v-else type="primary" @click="startCreate">新建评议批次</el-button>
        </div>
      </div>
      <div v-if="embedded" class="rr-top">
        <div>
          <div v-if="showClassColumns && (className || term)" class="rr-context">
            <template v-if="className">{{ className }}</template>
            <span v-if="term">{{ className ? ' · ' : '' }}{{ term }}</span>
          </div>
          <div class="rr-sub">一个批次保存这一次评议的照片、签到、记录和小组名单。</div>
        </div>
        <el-button type="primary" size="small" @click="startCreate">新建评议批次</el-button>
      </div>

      <div v-if="!rounds.length && !editingId && !isNew" class="rr-empty">
        <el-icon><Document /></el-icon>
        <span>还没有评议批次。新建一个，再上传评议照片和小组名单。</span>
      </div>
      <div v-else-if="embedded && !editingId && !isNew" class="rr-empty">
        <el-icon><Document /></el-icon>
        <span>该评议批次不存在或已删除。</span>
      </div>

      <div v-else class="rr-layout">
        <div v-if="!embedded" class="rr-list">
          <button
            v-for="r in rounds"
            :key="r.id"
            type="button"
            class="rr-card"
            :class="{ 'is-active': r.id === editingId }"
            @click="selectRound(r)"
          >
            <span class="rr-card__title">{{ r.title }}</span>
            <span class="rr-card__meta">{{ r.reviewDate || '未填日期' }} · {{ r.status || '草稿' }}</span>
            <span class="rr-card__meta">{{ (r.committeeMembers || []).length }} 名成员 · 材料 {{ statsOf(r.id).count }}</span>
            <span v-if="statsOf(r.id).missing.length" class="rr-card__missing">缺 {{ statsOf(r.id).missing.map(m => m.label).join('、') }}</span>
          </button>
        </div>

        <div v-if="editingId || isNew" class="rr-form">
          <div class="rr-form__head">
            <strong>{{ isNew ? '新建评议批次' : '编辑评议批次' }}</strong>
            <div class="rr-head-actions">
              <el-button v-if="!isNew" link size="small" @click="exportRound">导出评议包</el-button>
              <el-button link size="small" type="danger" :disabled="isNew" @click="removeRound">删除批次</el-button>
            </div>
          </div>
          <el-form label-width="82px" label-position="right">
            <h4 class="rr-section-title">基本信息</h4>
            <el-form-item label="标题">
              <el-input ref="titleRef" v-model="form.title" :disabled="!editable" placeholder="如：2026 年国家励志奖学金班级评议" />
            </el-form-item>
            <el-form-item label="评议日期">
              <el-date-picker v-model="form.reviewDate" :disabled="!editable" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" style="width: 100%" />
            </el-form-item>
            <el-form-item label="学期">
              <el-input v-model="form.term" :disabled="!editable" placeholder="如：2026-2027学年第一学期" />
            </el-form-item>
            <el-form-item label="状态">
              <div class="rr-status">
                <el-tag :type="statusTagType(form.status)" effect="plain">{{ statusLabel(form.status) }}</el-tag>
                <el-button v-if="form.status === 'archived'" link size="small" @click="doReopen">解锁</el-button>
                <el-button v-else-if="form.status === 'reviewed'" link size="small" type="warning" @click="doReopenReviewed">重新打开评议</el-button>
                <el-button v-else-if="!isNew" link size="small" type="primary" @click="doArchive">归档</el-button>
              </div>
            </el-form-item>
            <h4 class="rr-section-title">小组成员</h4>
            <el-form-item label-width="0" label=" ">
              <div class="rr-members">
                <div class="rr-members__bar">
                  <span class="rr-members__hint">评议小组与记录人；保存后随批次留档</span>
                  <el-button link size="small" type="primary" :disabled="!editable" @click="bringCurrentDuties">
                    从现任班委带入
                  </el-button>
                </div>
                <div v-for="(m, i) in form.committeeMembers" :key="i" class="rr-member">
                  <el-input v-model="m.name" :disabled="!editable" placeholder="姓名" />
                  <el-input v-model="m.role" :disabled="!editable" placeholder="角色（组长/学生代表）" />
                  <el-button link size="small" type="danger" :disabled="!editable" @click="form.committeeMembers.splice(i, 1)">移除</el-button>
                </div>
                <el-button link size="small" type="primary" :disabled="!editable" @click="form.committeeMembers.push({ name: '', role: '' })">+ 添加成员</el-button>
              </div>
            </el-form-item>
            <el-form-item label="备注">
              <el-input v-model="form.notes" :disabled="!editable" type="textarea" :rows="2" placeholder="评议范围、公示时间等" />
            </el-form-item>
            <div v-if="embedded" class="rr-actions">
              <el-button size="small" @click="cancelEdit">取消</el-button>
              <el-button size="small" type="primary" :disabled="!editable" @click="saveRound">保存批次</el-button>
            </div>
          </el-form>
        </div>

        <div v-if="!isNew" class="rr-side">
            <h4 class="rr-section-title">评议材料</h4>
            <AttachmentPanel owner-type="reviewRound" :owner-id="editingId" compact />
            <el-divider content-position="left">关联学生记录</el-divider>
            <div v-if="linked.length" class="rr-linked">
              <div v-for="r in linked" :key="r._collection + r.id" class="rr-linked__row">
                <span>{{ r.studentName || '未填学生' }} · {{ r.title || r.type || r.stage || '记录' }}</span>
                <span class="rr-linked__meta">{{ r.status || '' }}</span>
              </div>
            </div>
            <el-empty v-else description="还没有学生记录关联到这个批次；在荣誉/资助记录里选择“所属评议”。" :image-size="60" />

            <el-divider content-position="left">参与学生（{{ participants.length }}）</el-divider>
            <div class="rr-participants">
              <div class="rr-participants__bar">
                <span class="rr-participants__hint">草稿态可改；已评议 / 已归档只读。</span>
                <el-button link size="small" type="primary" :disabled="!editable" @click="bringWholeClass">从全班带入</el-button>
              </div>
              <el-empty v-if="!participants.length" description="还没有参与学生；可从全班带入，或关联下方记录后回填" :image-size="56" />
              <div v-else class="rr-participant-list">
                <div v-for="p in participants" :key="participantKey(p)" class="rr-participant">
                  <span class="rr-participant__name">
                    {{ p.name }}<span v-if="p.studentNo"> · {{ p.studentNo }}</span>
                    <el-tag v-if="p.identityPending" size="small" type="warning" effect="plain">待确认</el-tag>
                  </span>
                  <el-select
                    :model-value="p.status"
                    size="small"
                    :disabled="!editable"
                    style="width: 88px"
                    @change="v => onParticipantChange(p, 'status', v)"
                  >
                    <el-option v-for="s in REVIEW_PARTICIPANT_STATUS" :key="s" :label="s" :value="s" />
                  </el-select>
                  <el-select
                    :model-value="p.decision"
                    size="small"
                    :disabled="!editable"
                    clearable
                    placeholder="结论"
                    style="width: 110px"
                    @change="v => onParticipantChange(p, 'decision', v)"
                  >
                    <el-option v-for="d in REVIEW_DECISIONS" :key="d" :label="d" :value="d" />
                  </el-select>
                  <el-input
                    :model-value="p.result"
                    size="small"
                    :disabled="!editable"
                    placeholder="结果说明"
                    style="width: 150px"
                    @change="v => onParticipantChange(p, 'result', v)"
                  />
                  <el-button link size="small" type="primary" :disabled="!editable" @click="generateRecord(p)">
                    生成记录
                  </el-button>
                </div>
              </div>
            </div>

            <el-divider content-position="left">待关联学生记录</el-divider>
            <div v-if="candidates.length" class="rr-candidates">
              <el-checkbox-group v-model="selectedIds">
                <el-checkbox v-for="r in candidates" :key="r.id" :label="r.id" :value="r.id" class="rr-candidate">
                  {{ r.studentName || '未填学生' }} · {{ r.title || r.type || r.stage || '记录' }}
                </el-checkbox>
              </el-checkbox-group>
              <div class="rr-candidate-actions">
                <el-button size="small" :disabled="!selectedIds.length" @click="linkSelected">
                  关联选中（{{ selectedIds.length }}）
                </el-button>
              </div>
            </div>
            <el-empty v-else description="本班当前没有待关联的记录。" :image-size="60" />
        </div>
      </div>
    </div>
  </component>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Document } from '@element-plus/icons-vue'
import { useAppStore } from '../../stores/appStore'
import { getMutationService } from '../../stores/mutation'
import { today, uid } from '../../utils/dates'
import { logChangeTo } from '../../utils/operationLog'
import { confirmDanger } from '../../utils/confirmDanger'
import { linkedRecords, participantsOf, roundMaterialStats, roundsFor } from '../../utils/reviewRounds'
import {
  addParticipants, archiveRound, canMutate, createRecordFromParticipant,
  linkRecordToRound, participantKey, reopenRound, setParticipantDecision, REVIEW_STATUS
} from '../../utils/review/commands'
import { exportMaterialsPackage } from '../../utils/materialsPackage'
import { buildReviewPackagePlan } from '../../utils/review/reviewPackage'
import { classNameOf } from '../../utils/classList'
import { termOf as termOfAny, termForDate } from '../../utils/term'
import { REVIEW_DECISIONS, REVIEW_PARTICIPANT_STATUS } from '../../utils/constants/status'
import AttachmentPanel from '../attachments/AttachmentPanel.vue'
import { useWorkspaceCapabilities } from '../../utils/workspaceContext'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  module: { type: String, required: true },
  className: { type: String, default: '' },
  term: { type: String, default: '' },
  /** 打开时直接定位到这个批次（评议总览页从 ?batch= 跳入） */
  initialRoundId: { type: String, default: '' },
  /** P-4：true 时作为全页正文渲染（不套抽屉），用于 /reviews/:module/:id 页面 */
  embedded: { type: Boolean, default: false }
})
defineEmits(['update:modelValue'])

const store = useAppStore()
const mutation = getMutationService(store)
const { showClassColumns } = useWorkspaceCapabilities()
const editingId = ref('')
const isNew = ref(false)
const selectedIds = ref([])
const saving = ref(false)
const titleRef = ref(null)
const form = reactive(emptyForm())

const moduleText = computed(() => (props.module === 'finance' ? '资助' : '评优'))

/** P-6：草稿与已评议可编辑基本信息；已归档需先解锁（解锁后状态回到草稿）。 */
const editable = computed(() =>
  isNew.value || form.status === REVIEW_STATUS.DRAFT || form.status === REVIEW_STATUS.REVIEWED)

function emptyForm() {
  return {
    title: '',
    reviewDate: today(),
    term: '',
    status: 'draft',
    committeeMembers: [],
    notes: ''
  }
}

const rounds = computed(() => roundsFor(store, {
  module: props.module, className: props.className, term: props.term
}))
const linked = computed(() => linkedRecords(store, editingId.value))
const participants = computed(() => participantsOf(store, editingId.value))
const statsOf = (id) => roundMaterialStats(store, id)

const candidates = computed(() => {
  const round = store.reviewRounds.find(r => r && r.id === editingId.value)
  if (!round) return []
  const collection = round.module === 'honor' ? 'honor' : 'finance'
  const list = Array.isArray(store[collection]) ? store[collection] : []
  return list.filter(r => {
    if (!r || !r.id || r.roundId || r.subjectType === 'class') return false
    if (round.className) {
      const cls = classNameOf(store, r.studentName)
      if ((cls || '') !== round.className) return false
    }
    if (round.term) {
      const term = termOfAny(collection, r)
      if (term && term !== round.term) return false
    }
    return true
  }).slice(0, 80)
})

function linkSelected() {
  const round = store.reviewRounds.find(r => r && r.id === editingId.value)
  if (!round || !selectedIds.value.length) return
  const collection = round.module === 'honor' ? 'honor' : 'finance'
  let linked = 0
  let skipped = 0
  for (const id of selectedIds.value) {
    const result = linkRecordToRound(store, collection, id, round.id)
    if (result.ok) linked += 1
    else skipped += 1
  }
  if (linked) {
    store.markDirty(collection)
    logChangeTo(store, { collection, action: '编辑', detail: `批量关联 ${linked} 条记录到评议批次：${round.title}` })
  }
  ElMessage.success(
    linked
      ? `已关联 ${linked} 条记录${skipped ? `，${skipped} 条已归入其他批次未动` : ''}`
      : '这些记录已归入其他评议，未改动'
  )
  selectedIds.value = []
}

function selectRound(r) {
  editingId.value = r.id
  isNew.value = false
  selectedIds.value = []
  Object.assign(form, {
    title: r.title || '',
    reviewDate: r.reviewDate || today(),
    term: r.term || '',
    status: r.status || 'draft',
    committeeMembers: (r.committeeMembers || []).map(m => ({ ...m })),
    notes: r.notes || ''
  })
}

function startCreate() {
  editingId.value = ''
  isNew.value = true
  selectedIds.value = []
  const defaultTerm = props.term || termForDate(today())
  Object.assign(form, {
    ...emptyForm(),
    term: defaultTerm,
    title: defaultTerm ? `${defaultTerm} ${moduleText.value}评议` : ''
  })
}

/** F：小组成员一键带入现任班委（org 中未卸任的记录），可再手动增删。 */
function bringCurrentDuties() {
  if (!store.org || !store.org.length) {
    ElMessage.warning('班团组织里还没有现任班委记录')
    return
  }
  const duties = store.org
    .filter((o) => o && o.studentName && !o.endDate)
    .map((o) => ({ name: String(o.studentName), role: String(o.position || '') }))
  if (!duties.length) {
    ElMessage.warning('没有未卸任的班委记录')
    return
  }
  const existing = new Set(form.committeeMembers.map((m) => m.name).filter(Boolean))
  let added = 0
  for (const d of duties) {
    if (existing.has(d.name)) continue
    form.committeeMembers.push(d)
    added += 1
  }
  ElMessage.success(added ? `已带入 ${added} 名现任班委` : '现任班委都已在名单里')
}

function cancelEdit() {
  editingId.value = ''
  isNew.value = false
  selectedIds.value = []
  Object.assign(form, emptyForm())
}

function statusLabel(status) {
  if (status === REVIEW_STATUS.REVIEWED) return '已评议'
  if (status === REVIEW_STATUS.ARCHIVED) return '已归档'
  return '草稿'
}

function statusTagType(status) {
  if (status === REVIEW_STATUS.ARCHIVED) return 'info'
  if (status === REVIEW_STATUS.REVIEWED) return 'success'
  return 'warning'
}

function doArchive() {
  const result = archiveRound(store, editingId.value)
  if (!result.ok) {
    ElMessage.warning(result.message || '归档失败')
    return
  }
  form.status = REVIEW_STATUS.ARCHIVED
  logChangeTo(store, { collection: 'reviewRounds', action: '编辑', detail: `归档评议批次：${result.data.title}` })
  ElMessage.success('已归档')
}

function doReopen() {
  const result = reopenRound(store, editingId.value)
  if (!result.ok) {
    ElMessage.warning(result.message || '解锁失败')
    return
  }
  form.status = REVIEW_STATUS.DRAFT
  logChangeTo(store, { collection: 'reviewRounds', action: '编辑', detail: `解锁评议批次：${result.data.title}` })
  ElMessage.success('已解锁')
}

/** P-6：已评议 → 重新打开（回到草稿，可继续修改名单与结论），留痕。 */
async function doReopenReviewed() {
  const round = store.reviewRounds.find(r => r && r.id === editingId.value)
  if (!round) return
  const gate = canMutate(round, 'reopen')
  if (!gate.allowed) {
    ElMessage.warning(gate.message || '当前状态不能重新打开')
    return
  }
  try {
    await ElMessageBox.confirm(
      '重新打开后，这个批次回到草稿状态，可以继续修改名单与结论。确定重新打开？',
      '重新打开评议',
      { type: 'warning', confirmButtonText: '重新打开', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  const before = { ...round }
  const result = mutation.updateRecord({
    collection: 'reviewRounds',
    id: round.id,
    patch: { status: REVIEW_STATUS.DRAFT, reopenedAt: new Date().toISOString() },
    expectedRevision: round.revision,
    reason: 'review-round:reopen'
  })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '重新打开失败')
    return
  }
  form.status = REVIEW_STATUS.DRAFT
  logChangeTo(store, { collection: 'reviewRounds', action: '编辑', before, after: { ...result.record }, detail: `重新打开评议批次：${result.record.title}` })
  ElMessage.success('已重新打开，可以继续修改')
}

function bringWholeClass() {
  const round = store.reviewRounds.find(r => r && r.id === editingId.value)
  if (!round) return
  const students = (store.students || []).filter(s =>
    s && (!round.className || String(s.class || '') === round.className))
  if (!students.length) {
    ElMessage.warning('本班还没有学生档案')
    return
  }
  const list = students.map(s => ({
    studentId: String(s.id || ''),
    studentNo: String(s.studentNo || ''),
    name: String(s.name || ''),
    className: String(s.class || round.className || '')
  }))
  const result = addParticipants(store, round.id, list)
  if (!result.ok) {
    ElMessage.warning(result.message || '带入失败')
    return
  }
  ElMessage.success(`已带入 ${result.data.participants.length} 名学生`)
}

function onParticipantChange(participant, field, value) {
  const result = setParticipantDecision(
    store, editingId.value, participantKey(participant), { [field]: value }
  )
  if (!result.ok) ElMessage.warning(result.message || '保存失败')
}

function generateRecord(participant) {
  const round = store.reviewRounds.find(r => r && r.id === editingId.value)
  if (!round) return
  const collection = round.module === 'finance' ? 'finance' : 'honor'
  const result = createRecordFromParticipant(store, round.id, participant, collection)
  if (!result.ok) {
    ElMessage.warning(result.message || '生成失败')
    return
  }
  const label = collection === 'finance' ? '资助' : '荣誉'
  ElMessage.success(`已为 ${participant.name} 生成一条${label}记录，请到${label}页面补全标题与等级`)
}

async function saveRound() {
  if (!String(form.title || '').trim()) {
    ElMessage.warning('先填一个评议标题')
    titleRef.value?.focus?.()
    return
  }
  if (saving.value) return
  saving.value = true
  try {
    await doSave()
  } finally {
    saving.value = false
  }
}

function doSave() {
  const payload = {
    title: String(form.title).trim(),
    reviewDate: form.reviewDate || today(),
    committeeMembers: form.committeeMembers
      .map(m => ({ name: String(m.name || '').trim(), role: String(m.role || '').trim() }))
      .filter(m => m.name),
    notes: String(form.notes || ''),
    module: props.module,
    className: props.className,
    term: String(form.term || props.term || '').trim(),
    scope: 'class',
    updatedAt: new Date().toISOString()
  }
  if (isNew.value || !editingId.value) {
    const record = { id: uid('rr'), createdAt: new Date().toISOString(), status: REVIEW_STATUS.DRAFT, ...payload }
    const result = mutation.createRecord({ collection: 'reviewRounds', record, reason: 'review-round:create' })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || '评议批次创建失败')
      return
    }
    editingId.value = result.record.id
    isNew.value = false
    logChangeTo(store, { collection: 'reviewRounds', action: '添加', after: result.record, detail: `新建评议批次：${result.record.title}` })
    ElMessage.success('评议批次已创建')
    return
  }
  const current = store.reviewRounds.find(r => r && r.id === editingId.value)
  if (!current) return
  const gate = canMutate(current, 'info')
  if (!gate.allowed) {
    ElMessage.warning(gate.message || '当前状态不可编辑')
    return
  }
  const before = { ...current }
  const result = mutation.updateRecord({
    collection: 'reviewRounds',
    id: current.id,
    patch: payload,
    expectedRevision: current.revision,
    reason: 'review-round:edit'
  })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '评议批次保存失败')
    return
  }
  logChangeTo(store, { collection: 'reviewRounds', action: '编辑', before, after: { ...result.record }, detail: `编辑评议批次：${result.record.title}` })
  ElMessage.success('评议批次已保存')
}

async function exportRound() {
  const current = store.reviewRounds.find(r => r && r.id === editingId.value)
  if (!current) return
  const plan = buildReviewPackagePlan(store, current)
  await exportMaterialsPackage({
    fileName: `${current.className || '班级'} ${current.title || '评议'}-评议包.zip`,
    entries: plan.entries,
    layout: 'review',
    csv: plan.csv,
    missingText: plan.missingText,
    summary: {
      type: 'reviewRound',
      title: current.title,
      module: current.module,
      className: current.className,
      term: current.term,
      reviewDate: current.reviewDate,
      status: current.status,
      committeeMembers: current.committeeMembers || [],
      notes: current.notes || '',
      participants: current.participants || [],
      linkedRecords: linked.value.map(r => ({
        collection: r._collection,
        studentName: r.studentName,
        title: r.title || r.type || r.stage || '',
        roundId: r.roundId
      }))
    }
  })
}

async function removeRound() {  if (!editingId.value) return
  const current = store.reviewRounds.find(r => r && r.id === editingId.value)
  if (!current) return
  const rows = linked.value
  const ok = await confirmDanger(
    `将删除评议批次「${current.title}」。${rows.length ? `有 ${rows.length} 条学生记录关联它，删除后会取消关联。` : '批次里的材料会进入材料回收站。'}`,
    '确认删除评议批次'
  )
  if (!ok) return
  const now = new Date().toISOString()
  const operations = []
  for (const r of rows) {
    const target = store[r._collection]?.find(x => x && x.id === r.id)
    if (target) {
      operations.push({
        type: 'update',
        collection: r._collection,
        id: target.id,
        patch: { roundId: '' },
        expectedRevision: target.revision
      })
    }
  }
  for (const att of Array.isArray(store.attachments) ? store.attachments : []) {
    if (att.ownerType === 'reviewRound' && att.ownerId === current.id && !att.deletedAt) {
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
    collection: 'reviewRounds',
    id: current.id,
    expectedRevision: current.revision
  })
  const result = mutation.applyBatch(operations, { reason: 'review-round:delete' })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '评议批次删除失败')
    return
  }
  logChangeTo(store, { collection: 'reviewRounds', action: '删除', before: current, detail: `删除评议批次：${current.title}` })
  cancelEdit()
  ElMessage.success('评议批次已删除')
}

watch(() => props.modelValue, (v) => {
  if (!v) return
  if (props.initialRoundId) {
    const target = rounds.value.find(r => r.id === props.initialRoundId)
    if (target) { selectRound(target); return }
  }
  const first = rounds.value[0]
  if (first && !rounds.value.some(r => r.id === editingId.value)) selectRound(first)
  else if (!first) startCreate()
})

// P-4 补：全页/嵌入模式没有 modelValue 变化，进入时就要锁定路由带来的批次，
// 否则列表与详情会同时渲染（用户看到的“重复卡片视图”）。
watch(
  () => [props.embedded, props.initialRoundId, rounds.value.length],
  () => {
    if (!props.embedded || editingId.value || isNew.value) return
    const target = props.initialRoundId
      ? rounds.value.find(r => r.id === props.initialRoundId)
      : null
    if (target) selectRound(target)
  },
  { immediate: true }
)
</script>

<style scoped>
.rr { display: flex; flex-direction: column; gap: 14px; }
.rr-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.rr-context { font-size: 14px; font-weight: 700; color: var(--text-1); }
.rr-sub { margin-top: 4px; font-size: 12px; color: var(--text-3); }
.rr-empty { display: flex; align-items: center; gap: 8px; padding: 20px 0; color: var(--text-3); font-size: 13px; }
.rr-layout { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 14px; align-items: start; }
/* P-4：全页模式下列表让位给详情，避免 210px 占位把正文挤成一列。 */
.rr-embedded .rr-layout { grid-template-columns: minmax(0, 1fr); }
.rr-embedded { width: 100%; }
.rr-list { display: flex; flex-direction: column; gap: 8px; }
.rr-card { display: flex; flex-direction: column; gap: 3px; text-align: left; padding: 10px; border: 1px solid var(--line); border-radius: var(--r-sm, 8px); background: var(--card); cursor: pointer; }
.rr-card.is-active { border-color: var(--accent); background: var(--accent-soft, rgba(79,124,255,.08)); }
.rr-card__title { font-size: 13px; font-weight: 600; color: var(--text-1); }
.rr-card__meta { font-size: 11px; color: var(--text-3); }
.rr-card__missing { font-size: 11px; color: var(--warn); }
.rr-form { min-width: 0; }
.rr-form__head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.rr-head-actions { display: flex; align-items: center; gap: 4px; }
.rr-status { display: flex; align-items: center; gap: 8px; }
.rr-members { display: flex; flex-direction: column; gap: 6px; width: 100%; }
.rr-member { display: grid; grid-template-columns: 1fr 1.2fr auto; gap: 6px; align-items: center; }
.rr-actions { display: flex; justify-content: flex-end; gap: 8px; }
.rr-linked { display: flex; flex-direction: column; gap: 4px; }
.rr-linked__row { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-2); padding: 4px 0; border-bottom: 1px solid var(--line); }
.rr-linked__meta { color: var(--text-3); }
.rr-participants { display: flex; flex-direction: column; gap: 8px; }
.rr-participants__bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rr-participants__hint { font-size: 12px; color: var(--text-3); }
.rr-participant-list { display: flex; flex-direction: column; gap: 6px; max-height: 260px; overflow: auto; }
.rr-participant { display: grid; grid-template-columns: minmax(140px, 1fr) 88px 110px 150px auto; gap: 8px; align-items: center; padding: 6px 8px; border: 1px solid var(--line); border-radius: var(--r-sm, 8px); }
.rr-participant__name { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-1); }
.rr-candidates { display: flex; flex-direction: column; gap: 8px; max-height: 220px; overflow: auto; }
.rr-candidate { height: 26px; }
.rr-candidate-actions { display: flex; justify-content: flex-end; }

/* F：全屏模式（非 embedded）——顶部固定操作条 + 双栏主体。 */
.rr--fullscreen { height: 100%; }
.rr-topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 4px 2px 12px; border-bottom: 1px solid var(--line);
  position: sticky; top: 0; background: var(--card, #fff); z-index: 2;
}
.rr-topbar__left { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.rr-topbar__heading { font-size: 16px; font-weight: 700; color: var(--text-1); }
.rr-topbar__ctx { font-size: 12px; color: var(--text-3); }
.rr-topbar__actions { display: flex; align-items: center; gap: 8px; }
.rr--fullscreen .rr-layout {
  grid-template-columns: minmax(0, 300px) minmax(0, 1fr) minmax(0, 1fr);
  gap: 18px; align-items: start;
}
.rr--fullscreen .rr-form { padding: 2px 0; }
.rr-side { min-width: 0; }
.rr-section-title {
  margin: 14px 0 8px; font-size: 13px; font-weight: 700; color: var(--text-1);
  letter-spacing: .02em;
}
.rr-section-title:first-child { margin-top: 2px; }
.rr-members__bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.rr-members__hint { font-size: 12px; color: var(--text-3); }
@media (max-width: 1399px) {
  .rr--fullscreen .rr-layout { grid-template-columns: minmax(0, 1fr); }
  .rr--fullscreen .rr-list { max-height: 200px; overflow: auto; }
}
@media (max-width: 700px) {
  .rr-layout { grid-template-columns: 1fr; }
  .rr-list { max-height: 180px; overflow: auto; }
}
</style>
