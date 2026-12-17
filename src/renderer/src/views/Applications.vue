/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="applications-view">
    <PageHeader
      title="申请审批"
      :subtitle="isStudent
        ? '这里是你提交的申请：班干部初审、辅导员终审，每一步都留在时间线里；终审前可以撤回。'
        : '学生提交 → 班干部初审 → 辅导员终审；驳回必须写明原因，班干部初审后经交接批次交辅导员终审。'"
    >
      <template #actions>
        <el-button v-if="perms.canCreate" type="primary" @click="openCreate">
          <el-icon><Plus /></el-icon>
          新建申请
        </el-button>
      </template>
    </PageHeader>

    <!-- 状态概览：点卡片即筛 -->
    <section v-if="visibleRecords.length" class="application-stats" aria-label="申请状态概览">
      <button
        v-for="card in statCards"
        :key="card.value"
        type="button"
        class="application-stat"
        :class="{ 'is-active': ui.filterStatus === card.value }"
        :aria-pressed="ui.filterStatus === card.value ? 'true' : 'false'"
        @click="ui.filterStatus = ui.filterStatus === card.value ? '' : card.value"
      >
        <span class="application-stat__value">{{ card.count }}</span>
        <span class="application-stat__label">{{ card.label }}</span>
      </button>
    </section>

    <ListToolbar>
      <template #filters>
        <el-select v-model="ui.filterType" placeholder="申请类型" aria-label="申请类型" clearable size="small" style="width: 150px">
          <el-option v-for="item in typeOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-input
          v-model="ui.keyword"
          placeholder="搜索姓名、学号或原因"
          aria-label="搜索申请"
          clearable
          size="small"
          style="width: 240px"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
      </template>
    </ListToolbar>

    <div v-if="filteredRecords.length" class="application-list">
      <article v-for="row in filteredRecords" :key="row.id" class="application-card">
        <header class="application-card__head">
          <div class="application-card__titleline">
            <h3 class="application-card__title">{{ applicationTitleOf(row) }}</h3>
            <StatusBadge :label="statusLabel(row.status)" :variant="statusVariant(row.status)" />
            <span v-if="overdueHint(row)" class="application-card__overdue">已过顺延时间</span>
          </div>
          <div class="application-card__meta">
            <span v-if="row.studentNo">学号 {{ row.studentNo }}</span>
            <span v-if="row.className">{{ row.className }}</span>
            <span>提交：{{ applicationTimeText(row.submittedAt) || '—' }}</span>
            <span v-if="row.proxyName">代理人：{{ row.proxyName }}</span>
            <span v-if="row.dueAt">顺延截止：{{ dueText(row.dueAt) }}</span>
          </div>
        </header>

        <p class="application-card__reason">{{ row.reason || '（未填写原因）' }}</p>
        <p v-if="row.attachmentName" class="application-card__attachment">附件：{{ row.attachmentName }}</p>
        <p v-if="row.status === 'rejected' && row.rejectReason" class="application-card__reject">
          {{ row.rejectedStage === 'counselor' ? '终审' : '初审' }}驳回原因：{{ row.rejectReason }}
        </p>
        <p v-if="overdueHint(row)" class="application-card__overdue-hint">{{ overdueHint(row) }}</p>

        <footer class="application-card__foot">
          <div class="application-card__ops">
            <el-button size="small" @click="openTimeline(row)">进度时间线</el-button>

            <!-- 学生：只能撤回本人的申请 -->
            <el-button
              v-if="isStudent && canWithdrawApplication(row)"
              size="small"
              type="danger"
              plain
              @click="runAction(row, APPLICATION_ACTIONS.WITHDRAW)"
            >撤回</el-button>

            <!-- 班干部 / 辅导员：初审 -->
            <template v-if="canRow(row, APPLICATION_ACTIONS.CADRE_APPROVE)">
              <el-button size="small" type="primary" plain @click="runAction(row, APPLICATION_ACTIONS.CADRE_APPROVE)">
                {{ role === 'counselor' ? '代初审通过' : '初审通过' }}
              </el-button>
              <el-button size="small" type="danger" plain @click="runAction(row, APPLICATION_ACTIONS.CADRE_REJECT)">
                {{ role === 'counselor' ? '代初审驳回' : '初审驳回' }}
              </el-button>
            </template>

            <!-- 辅导员：终审 -->
            <template v-if="role === 'counselor'">
              <template v-if="canRow(row, APPLICATION_ACTIONS.COUNSELOR_APPROVE)">
                <el-button size="small" type="primary" @click="runAction(row, APPLICATION_ACTIONS.COUNSELOR_APPROVE)">终审通过</el-button>
                <el-button size="small" type="danger" plain @click="runAction(row, APPLICATION_ACTIONS.COUNSELOR_REJECT)">终审驳回</el-button>
              </template>
            </template>
          </div>
          <span v-if="row.status === 'cadre_approved' && role === 'cadre'" class="application-card__hint">
            已通过初审；经交接批次上交后，由辅导员终审。
          </span>
        </footer>
      </article>
    </div>

    <EmptyState
      v-else-if="visibleRecords.length"
      icon="Search"
      title="没有符合条件的申请"
      description="换个状态、类型或关键词再试一次"
    >
      <template #action><el-button @click="clearFilters">清除筛选</el-button></template>
    </EmptyState>
    <EmptyState
      v-else
      icon="Document"
      :title="isStudent ? '你还没有提交过申请' : '还没有学生申请'"
      :description="isStudent
        ? '点「新建申请」写清事由；提交后可以查看初审、终审进度，终审前可以撤回。'
        : '学生提交的申请会出现在这里；班干部初审后，辅导员可以做终审。'"
    >
      <template v-if="perms.canCreate" #action>
        <el-button type="primary" @click="openCreate">新建申请</el-button>
      </template>
    </EmptyState>

    <!-- 新建申请 -->
    <EditorModal
      ref="createRef"
      title="新建申请"
      :fields="createFields"
      :model-value="createForm"
      @submit="saveApplication"
    />

    <!-- 驳回原因（必填） -->
    <el-dialog v-model="rejectOpen" :title="rejectTitle" width="460px">
      <p class="application-reject__desc">
        驳回「{{ rejectRow ? applicationTitleOf(rejectRow) : '' }}」必须写明原因，学生修改后可以重新提交。
      </p>
      <el-input
        v-model="rejectReason"
        type="textarea"
        :rows="3"
        maxlength="200"
        show-word-limit
        placeholder="例如：缺少请假起止时间，请补充后重新提交"
      />
      <template #footer>
        <el-button @click="rejectOpen = false">取消</el-button>
        <el-button type="danger" @click="submitReject">确认驳回</el-button>
      </template>
    </el-dialog>

    <!-- 进度时间线 -->
    <el-dialog v-model="timelineOpen" title="进度时间线" width="540px">
      <div v-if="timelineRow" class="application-timeline">
        <p class="application-timeline__title">{{ applicationTitleOf(timelineRow) }}</p>
        <el-timeline v-if="timelineNodes.length">
          <el-timeline-item
            v-for="(node, index) in timelineNodes"
            :key="index"
            :timestamp="applicationTimeText(node.at)"
            placement="top"
          >
            <p class="application-timeline__label">{{ node.label }}<template v-if="node.actor"> · {{ node.actor }}</template></p>
            <p v-if="node.reason" class="application-timeline__reason">原因：{{ node.reason }}</p>
          </el-timeline-item>
        </el-timeline>
        <p v-else class="application-timeline__empty">还没有处理记录。</p>
        <p v-if="timelineRow.status === 'cadre_approved'" class="application-timeline__hint">
          待辅导员终审；跨端结论经交接批次传递，本机不显示实时审批。
        </p>
      </div>
      <template #footer>
        <el-button @click="timelineOpen = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import { useAppStore } from '../stores/appStore'
import { getMutationService } from '../stores/mutation'
import { useViewState } from '../utils/useViewState'
import { uid } from '../utils/dates'
import { confirmDanger } from '../utils/confirmDanger'
import { viewerRole, viewerStudentNo } from '../features/accessControl'
import { cadreSession } from '../apps/cadre/cadreSession'
import { cadreWorkspaceClassName } from '../utils/workspaceContext'
import {
  APPLICATION_TYPES,
  APPLICATION_TYPE_LABELS,
  APPLICATION_STATUS,
  APPLICATION_STATUS_LABELS,
  APPLICATION_ACTIONS,
  applicationPermissions,
  applicationStatusVariant,
  applicationTitleOf,
  applicationTimeText,
  applicationTimeline,
  applyApplicationTransition,
  buildApplicationRecord,
  canTransition,
  canWithdrawApplication,
  isApplicationVisibleTo,
  overdueHint,
  validateApplicationForm
} from '../utils/applications'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const mutation = getMutationService(store)

const role = computed(() => viewerRole())
const isStudent = computed(() => role.value === 'student' || role.value === 'anonymous')
const perms = computed(() => applicationPermissions(role.value))

/** 学生身份：优先按学号在花名册里找，找不到就用会话快照（名单未同步时的兜底）。 */
const selfStudent = computed(() => {
  const no = String(viewerStudentNo() || cadreSession.value?.studentNo || '')
  if (!no) return null
  const hit = (store.students || []).find(s => String(s && s.studentNo || '') === no)
  if (hit) return hit
  const name = String(cadreSession.value?.name || '')
  if (!name) return null
  return { name, studentNo: no, class: String(cadreSession.value?.className || '') }
})

const ui = useViewState('applications', { filterStatus: '', filterType: '', keyword: '' })

const typeOptions = Object.entries(APPLICATION_TYPE_LABELS).map(([value, label]) => ({ value, label }))

const allRecords = computed(() => (Array.isArray(store.applications) ? store.applications : []))
const steps = computed(() => (Array.isArray(store.applicationSteps) ? store.applicationSteps : []))

const visibleRecords = computed(() => {
  const no = String(viewerStudentNo() || '')
  return allRecords.value.filter(row => isApplicationVisibleTo(row, role.value, no))
})

const filteredRecords = computed(() => {
  const keyword = String(ui.keyword || '').trim().toLowerCase()
  return visibleRecords.value
    .filter(row => {
      if (ui.filterStatus && row.status !== ui.filterStatus) return false
      if (ui.filterType && row.type !== ui.filterType) return false
      if (!keyword) return true
      return `${row.studentName || ''} ${row.studentNo || ''} ${row.reason || ''}`
        .toLowerCase()
        .includes(keyword)
    })
    .sort((a, b) => {
      const pendingA = a.status === APPLICATION_STATUS.APPROVED || a.status === APPLICATION_STATUS.REJECTED ? 1 : 0
      const pendingB = b.status === APPLICATION_STATUS.APPROVED || b.status === APPLICATION_STATUS.REJECTED ? 1 : 0
      if (pendingA !== pendingB) return pendingA - pendingB
      return String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
    })
})

const statCards = computed(() => {
  const order = [
    APPLICATION_STATUS.SUBMITTED,
    APPLICATION_STATUS.CADRE_APPROVED,
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.WITHDRAWN
  ]
  return order.map(status => ({
    value: status,
    label: APPLICATION_STATUS_LABELS[status] || status,
    count: visibleRecords.value.filter(row => row.status === status).length
  }))
})

/** @param {string} status */
function statusLabel(status) {
  return APPLICATION_STATUS_LABELS[status] || status
}
/** @param {string} status */
function statusVariant(status) {
  return applicationStatusVariant(status)
}

/** @param {any} row @param {string} action */
function canRow(row, action) {
  if (!row) return false
  if (!canTransition(row.status, action, role.value)) return false
  if (isStudent.value) return action === APPLICATION_ACTIONS.WITHDRAW
  return true
}

/** @param {any} dueAt */
function dueText(dueAt) {
  const text = String(dueAt || '').trim()
  if (!text) return '未设顺延截止'
  return `${text.replace('T', ' ')}（北京时间）`
}

function clearFilters() {
  ui.filterStatus = ''
  ui.filterType = ''
  ui.keyword = ''
}

// ---------------- 新建申请 ----------------

const createRef = ref(/** @type {any} */ (null))
const createForm = reactive({
  studentName: '',
  type: APPLICATION_TYPES.LEAVE,
  reason: '',
  attachmentName: '',
  proxyName: '',
  dueDate: '',
  dueTime: '23:59'
})

const createFields = computed(() => {
  /** @type {Array<Record<string, any>>} */
  const fields = []
  if (!isStudent.value) {
    fields.push({ key: 'studentName', label: '申请人', type: 'student', required: true })
  }
  fields.push({
    key: 'type',
    label: '申请类型',
    type: 'select',
    required: true,
    options: typeOptions
  })
  fields.push({
    key: 'reason',
    label: '申请原因',
    type: 'textarea',
    rows: 3,
    required: true,
    placeholder: '写清事由、时间与需要班委或辅导员处理的事项'
  })
  fields.push({
    key: 'attachmentName',
    label: '附件',
    type: 'input',
    placeholder: '建议命名「学号-姓名-材料名」或填存放位置（选填）'
  })
  fields.push({
    key: 'proxyName',
    label: '代理人',
    type: 'input',
    placeholder: '可指定同学代办（选填）'
  })
  fields.push({
    key: 'dueDate',
    label: '顺延截止',
    type: 'date',
    placeholder: '需要延期处理时填写（选填）'
  })
  fields.push({
    key: 'dueTime',
    label: '截止时间',
    type: 'input',
    placeholder: 'HH:mm（北京时间）',
    validator: (value) => {
      if (!value) return true
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value)) || '时间格式为 HH:mm，例如 18:00'
    }
  })
  return fields
})

function openCreate() {
  if (!perms.value.canCreate) {
    ElMessage.warning('当前身份不能提交申请')
    return
  }
  Object.assign(createForm, {
    studentName: '',
    type: APPLICATION_TYPES.LEAVE,
    reason: '',
    attachmentName: '',
    proxyName: '',
    dueDate: '',
    dueTime: '23:59'
  })
  createRef.value?.open()
}

/** 学生本人；管理侧按姓名从花名册解析（找不到就不让提交，避免申请挂不到任何人头上）。 */
/** @param {any} data */
function resolveStudent(data) {
  if (isStudent.value) return selfStudent.value
  const name = String(data && data.studentName || '').trim()
  if (!name) return null
  return (store.students || []).find(s => String(s && s.name || '') === name) || null
}

/** @param {any} data */
function saveApplication(data) {
  const check = validateApplicationForm(data)
  if (!check.ok) {
    ElMessage.warning(check.errors[0])
    return
  }
  const student = resolveStudent(data)
  if (!student) {
    ElMessage.warning(isStudent.value
      ? '还没有识别到你的学号，请重新进入浏览模式'
      : '请从学生档案中选择申请人；找不到请先在学生档案建档')
    return
  }
  const actor = String(store.settings?.userName || store.settings?.counselor || student.name || '')
  const record = buildApplicationRecord({
    id: uid('appl'),
    form: data,
    student: {
      ...student,
      class: student.class || cadreWorkspaceClassName(store.settings) || String(store.settings?.workspaceClass || '')
    },
    actor
  })
  const result = mutation.createRecord({
    collection: 'applications',
    record,
    reason: 'applications:submit'
  })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '提交失败')
    return
  }
  ElMessage.success('已提交，等待班干部初审；终审前可以撤回')
}

// ---------------- 状态转换：初审 / 终审 / 撤回 ----------------

const rejectOpen = ref(false)
const rejectRow = ref(/** @type {any} */ (null))
const rejectAction = ref('')
const rejectReason = ref('')
const rejectTitle = computed(() => (
  rejectAction.value === APPLICATION_ACTIONS.COUNSELOR_REJECT ? '终审驳回' : '初审驳回'
))

/** @param {any} row @param {string} action */
function openReject(row, action) {
  rejectRow.value = row
  rejectAction.value = action
  rejectReason.value = ''
  rejectOpen.value = true
}

function submitReject() {
  const reason = String(rejectReason.value || '').trim()
  if (!reason) {
    ElMessage.warning('驳回必须填写原因')
    return
  }
  const ok = commitTransition(rejectRow.value, rejectAction.value, reason)
  if (!ok) return
  rejectOpen.value = false
}

/** @param {any} row @param {string} action */
async function runAction(row, action) {
  if (action === APPLICATION_ACTIONS.CADRE_REJECT || action === APPLICATION_ACTIONS.COUNSELOR_REJECT) {
    openReject(row, action)
    return
  }
  if (action === APPLICATION_ACTIONS.WITHDRAW) {
    const confirmed = await confirmDanger(
      `将撤回「${applicationTitleOf(row)}」。撤回后不计入待办，终审前仍可重新提交；这次的内容与处理记录都会保留。`,
      '确认撤回申请',
      { confirmButtonText: '撤回' }
    )
    if (!confirmed) return
  }
  commitTransition(row, action, '')
}

/**
 * 一次状态转换 = 申请记录更新 + 时间线节点写入，整批原子提交。
 * @param {any} row
 * @param {string} action
 * @param {string} reason
 */
function commitTransition(row, action, reason) {
  if (!row) return false
  const actor = String(store.settings?.userName || store.settings?.counselor || row.studentName || '')
  const result = applyApplicationTransition(row, action, { role: role.value, actor, reason })
  if (!result.ok) {
    ElMessage.warning(result.reason || '当前状态不能执行这个操作')
    return false
  }
  const step = { ...(result.step || {}), id: uid('astep') }
  const batch = mutation.applyBatch([
    {
      type: 'update',
      collection: 'applications',
      id: row.id,
      patch: result.patch,
      expectedRevision: row.revision
    },
    {
      type: 'create',
      collection: 'applicationSteps',
      record: step
    }
  ], { reason: `applications:${action}` })
  if (!batch.ok) {
    ElMessage.error(batch.conflict?.message || '操作失败，请稍后重试')
    return false
  }
  ElMessage.success(result.message || '已处理')
  return true
}

// ---------------- 时间线 ----------------

const timelineOpen = ref(false)
const timelineRow = ref(/** @type {any} */ (null))
const timelineNodes = computed(() => applicationTimeline(timelineRow.value, steps.value))

/** @param {any} row */
function openTimeline(row) {
  timelineRow.value = row
  timelineOpen.value = true
}
</script>

<style scoped>
.applications-view { max-width: var(--content-max-wide); margin: 0 auto; }

.application-stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.application-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: var(--card);
  text-align: left;
  cursor: pointer;
}
.application-stat:hover { border-color: var(--accent-line); background: var(--card-2); }
.application-stat.is-active { border-color: var(--accent-line); background: var(--accent-soft); }
.application-stat__value { font-size: 22px; font-weight: 650; color: var(--text-1); font-variant-numeric: tabular-nums; }
.application-stat__label { font-size: 12px; color: var(--text-3); }

.application-list { display: flex; flex-direction: column; gap: 12px; }
.application-card {
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}
.application-card__head { display: flex; flex-direction: column; gap: 4px; }
.application-card__titleline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.application-card__title { margin: 0; font-size: 16px; font-weight: 650; color: var(--text-1); }
.application-card__overdue {
  font-size: 12px;
  color: var(--warn-ink);
  padding: 1px 8px;
  border: 1px solid var(--warn-line, var(--line));
  border-radius: var(--r-pill);
}
.application-card__meta { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; color: var(--text-3); }
.application-card__reason {
  margin: 10px 0 0;
  color: var(--text-2);
  font-size: 13.5px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.application-card__attachment { margin: 6px 0 0; font-size: 12.5px; color: var(--text-3); }
.application-card__reject {
  margin: 8px 0 0;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--danger-soft);
  color: var(--danger-ink);
  font-size: 12.5px;
}
.application-card__overdue-hint { margin: 8px 0 0; font-size: 12px; color: var(--warn-ink); }
.application-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line-2);
}
.application-card__ops { display: flex; flex-wrap: wrap; gap: 6px; }
.application-card__hint { font-size: 12px; color: var(--text-3); }

.application-reject__desc { margin: 0 0 10px; font-size: 13px; color: var(--text-2); line-height: 1.6; }

.application-timeline__title { margin: 0 0 12px; font-size: 15px; font-weight: 650; color: var(--text-1); }
.application-timeline__label { margin: 0; font-size: 13px; color: var(--text-1); }
.application-timeline__reason { margin: 4px 0 0; font-size: 12.5px; color: var(--text-2); }
.application-timeline__empty { margin: 12px 0; font-size: 13px; color: var(--text-3); }
.application-timeline__hint { margin: 12px 0 0; font-size: 12px; color: var(--text-3); }

@media (max-width: 1100px) {
  .application-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .application-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
