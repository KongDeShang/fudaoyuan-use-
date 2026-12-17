/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="task-collect-view">
    <PageHeader
      title="任务收集"
      :subtitle="isStudent
        ? '这里是面向你收集的任务：按必填项填写并提交，截止前可以修改或撤回。'
        : '创建收集任务，学生提交后在这里汇总已交、未交与迟交名单；催办只生成本地名单，不做推送。'"
    >
      <template #actions>
        <el-button v-if="canManage" type="primary" @click="openCreate">
          <el-icon><Plus /></el-icon>
          新建收集任务
        </el-button>
      </template>
    </PageHeader>

    <!-- 管理侧概览：点卡片即筛 -->
    <section v-if="canManage" class="collect-stats" aria-label="任务收集概览">
      <button
        v-for="card in statCards"
        :key="card.value"
        type="button"
        class="collect-stat"
        :class="{ 'is-active': ui.filterState === card.value }"
        :aria-pressed="ui.filterState === card.value ? 'true' : 'false'"
        @click="ui.filterState = ui.filterState === card.value ? '' : card.value"
      >
        <span class="collect-stat__value">{{ card.count }}</span>
        <span class="collect-stat__label">{{ card.label }}</span>
      </button>
      <div class="collect-stat collect-stat--plain">
        <span class="collect-stat__value">{{ totalMissing }}</span>
        <span class="collect-stat__label">进行中任务未交合计</span>
      </div>
    </section>

    <ListToolbar>
      <template #filters>
        <el-input
          v-model="ui.keyword"
          placeholder="搜索任务标题或说明"
          aria-label="搜索收集任务"
          clearable
          size="small"
          style="width: 240px"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
      </template>
    </ListToolbar>

    <div v-if="visibleTasks.length" class="collect-list">
      <article v-for="task in visibleTasks" :key="task.id" class="collect-card" :class="{ 'is-closed': isClosed(task) }">
        <header class="collect-card__head">
          <div class="collect-card__titleline">
            <h3 class="collect-card__title">{{ task.title || '未命名任务' }}</h3>
            <StatusBadge :label="stateLabel(task)" :variant="stateVariant(task)" />
            <span class="collect-card__audience">{{ audienceLabel(task) }}</span>
            <span v-if="isClosed(task)" class="collect-card__due">已截止</span>
          </div>
          <div class="collect-card__meta">
            <span>截止：{{ dueText(task.dueAt) }}</span>
            <span v-if="task.attachmentRequired">需附件{{ task.attachmentHint ? `：${task.attachmentHint}` : '' }}</span>
            <span v-if="task.requiredFields && task.requiredFields.length">必填：{{ task.requiredFields.join('、') }}</span>
          </div>
        </header>

        <p v-if="task.description" class="collect-card__desc">{{ task.description }}</p>

        <!-- 管理侧：已交/未交/迟交 + 汇总入口 -->
        <footer v-if="canManage" class="collect-card__foot">
          <div class="collect-card__counts">
            <span class="collect-count">已交 <strong>{{ countsOf(task).submitted }}</strong>/{{ countsOf(task).audience }}</span>
            <span class="collect-count collect-count--missing">未交 <strong>{{ countsOf(task).missing }}</strong></span>
            <span v-if="countsOf(task).late" class="collect-count collect-count--late">其中迟交 {{ countsOf(task).late }}</span>
          </div>
          <div class="collect-card__ops">
            <el-button size="small" type="primary" plain @click="openSummary(task)">汇总</el-button>
            <el-button size="small" @click="openTaskEdit(task)">编辑</el-button>
            <el-button size="small" type="danger" plain @click="confirmDelete(task)">删除</el-button>
          </div>
        </footer>

        <!-- 学生侧：本人提交状态与操作 -->
        <footer v-else class="collect-card__foot">
          <div class="collect-card__counts">
            <span class="collect-count">
              我的提交：
              <strong>{{ ownStatusLabel(task) }}</strong>
            </span>
            <span v-if="ownSubmission(task) && ownSubmission(task).late" class="collect-count collect-count--late">迟交</span>
            <span v-if="ownCount(task) > 1" class="collect-count collect-count--missing">
              本任务共 {{ ownCount(task) }} 条提交，已按最新一条显示
            </span>
          </div>
          <div class="collect-card__ops">
            <template v-if="ownActiveSubmission(task)">
              <el-button size="small" @click="openSubmit(task)">修改</el-button>
              <el-button size="small" type="danger" plain @click="withdrawSubmission(task)">撤回</el-button>
            </template>
            <el-button v-else-if="!isClosed(task)" size="small" type="primary" @click="openSubmit(task)">提交</el-button>
            <span v-else class="collect-card__hint">已截止，不能再提交</span>
          </div>
        </footer>
      </article>
    </div>

    <EmptyState
      v-else-if="visibleTasks.length === 0"
      icon="Tickets"
      :title="isStudent ? '暂时没有需要你提交的任务' : '还没有收集任务'"
      :description="isStudent
        ? '班委发布面向你的收集任务后，会出现在这里。'
        : '新建一条收集任务，写清必填项与截止时间后，学生就能在班干部端提交。'"
    >
      <template v-if="canManage" #action>
        <el-button type="primary" @click="openCreate">新建收集任务</el-button>
      </template>
    </EmptyState>

    <!-- 新建 / 编辑收集任务 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑收集任务' : '新建收集任务'"
      :fields="formFields"
      :model-value="formData"
      @submit="onSubmit"
      @close="resetEdit"
    />

    <!-- 学生提交 -->
    <el-dialog v-model="submitOpen" :title="submitEditingId ? '修改提交' : '提交任务'" width="560px">
      <div v-if="submitTask" class="submit-dialog">
        <p class="submit-dialog__title">{{ submitTask.title }}</p>
        <p v-if="submitTask.description" class="submit-dialog__desc">{{ submitTask.description }}</p>
        <p class="submit-dialog__due">截止：{{ dueText(submitTask.dueAt) }}</p>
        <el-alert
          v-if="submitErrors.length"
          type="warning"
          :closable="false"
          show-icon
          :title="`还有 ${submitErrors.length} 项需要处理`"
          class="submit-dialog__errors"
        >
          <ul class="submit-dialog__error-list">
            <li v-for="(item, index) in submitErrors" :key="index">{{ item }}</li>
          </ul>
        </el-alert>
        <el-form label-width="96px" label-position="right">
          <el-form-item v-for="key in submitRequiredFields" :key="key" :label="key" required>
            <el-input v-model="submitForm.values[key]" :placeholder="`请填写${key}`" />
          </el-form-item>
          <el-form-item label="补充说明">
            <el-input v-model="submitForm.content" type="textarea" :rows="3" placeholder="可填写需要说明的情况（选填）" />
          </el-form-item>
          <el-form-item v-if="submitTask.attachmentRequired" label="附件" required>
            <el-input v-model="submitForm.attachmentName" placeholder="建议按「学号-姓名-材料名」命名，或填写存放位置，便于班委核对" />
            <div class="submit-dialog__hint">{{ submitTask.attachmentHint || '按任务要求准备附件' }}</div>
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="submitOpen = false">取消</el-button>
        <el-button type="primary" @click="saveSubmission">保存提交</el-button>
      </template>
    </el-dialog>

    <!-- 汇总 -->
    <el-dialog v-model="summaryOpen" title="收集汇总" width="720px">
      <div v-if="summaryTask && summary">
        <div class="summary-head">
          <div>
            <p class="summary-head__title">{{ summaryTask.title }}</p>
            <p class="summary-head__meta">截止：{{ dueText(summaryTask.dueAt) }} · 面向 {{ summary.counts.audience }} 人</p>
          </div>
          <div class="summary-head__counts">
            <span>已交 {{ summary.counts.submitted }}</span>
            <span>未交 {{ summary.counts.missing }}</span>
            <span v-if="summary.counts.late">迟交 {{ summary.counts.late }}</span>
          </div>
        </div>

        <el-tabs v-model="summaryTab">
          <el-tab-pane :label="`未交 ${summary.counts.missing}`" name="missing">
            <div class="summary-actions">
              <el-button size="small" @click="copyMissing">
                <el-icon><CopyDocument /></el-icon>
                复制未交名单
              </el-button>
              <span class="summary-actions__hint">只复制到本机剪贴板，不会自动发消息。</span>
            </div>
            <ul v-if="summary.missing.length" class="summary-roster">
              <li v-for="row in summary.missing" :key="row.studentNo || row.name">
                <span>{{ row.name }}</span>
                <span class="summary-roster__no">{{ row.studentNo || '—' }}</span>
              </li>
            </ul>
            <p v-else class="summary-empty">全部已交。</p>
          </el-tab-pane>

          <el-tab-pane :label="`已交 ${summary.counts.submitted}`" name="submitted">
            <el-collapse v-if="summary.submitted.length">
              <el-collapse-item
                v-for="row in summary.submitted"
                :key="row.studentNo || row.name"
                :name="row.studentNo || row.name"
              >
                <template #title>
                  <span class="summary-row-title">
                    {{ row.name }}
                    <small>{{ row.studentNo || '—' }}</small>
                    <StatusBadge
                      v-if="row.late"
                      label="迟交"
                      variant="warning"
                    />
                  </span>
                </template>
                <div v-if="submissionOf(row)" class="summary-detail">
                  <p class="summary-detail__time">提交时间：{{ submissionTimeText(submissionOf(row).submittedAt) }}</p>
                  <p v-for="(value, key) in submissionOf(row).values" :key="key" class="summary-detail__field">
                    <span>{{ key }}：</span>{{ value || '—' }}
                  </p>
                  <p v-if="submissionOf(row).content" class="summary-detail__field">
                    <span>补充说明：</span>{{ submissionOf(row).content }}
                  </p>
                  <p v-if="submissionOf(row).attachmentName" class="summary-detail__field">
                    <span>附件：</span>{{ submissionOf(row).attachmentName }}
                  </p>
                  <p v-if="submissionOf(row).history && submissionOf(row).history.length" class="summary-detail__history">
                    历史版本 {{ submissionOf(row).history.length }} 次，已保留在记录里。
                  </p>
                </div>
              </el-collapse-item>
            </el-collapse>
            <p v-else class="summary-empty">还没有人提交。</p>
          </el-tab-pane>

          <el-tab-pane :label="`迟交 ${summary.counts.late}`" name="late">
            <ul v-if="summary.late.length" class="summary-roster">
              <li v-for="row in summary.late" :key="row.studentNo || row.name">
                <span>{{ row.name }}</span>
                <span class="summary-roster__no">{{ submissionTimeText(row.submittedAt) }}</span>
              </li>
            </ul>
            <p v-else class="summary-empty">没有迟交。</p>
          </el-tab-pane>
        </el-tabs>
      </div>
      <template #footer>
        <el-button @click="summaryOpen = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 剪贴板不可用时的本地名单兜底 -->
    <el-dialog v-model="rosterDialog" title="未交名单（本地复制）" width="520px">
      <el-input v-model="rosterText" type="textarea" :rows="10" readonly />
      <template #footer>
        <el-button @click="rosterDialog = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { CopyDocument, Plus, Search } from '@element-plus/icons-vue'
import { useAppStore } from '../stores/appStore'
import { getMutationService } from '../stores/mutation'
import { useCrud } from '../utils/useCrud'
import { useViewState } from '../utils/useViewState'
import { uid } from '../utils/dates'
import { confirmDanger } from '../utils/confirmDanger'
import { canWriteRecords, viewerRole, viewerStudentNo } from '../features/accessControl'
import { cadreSession } from '../apps/cadre/cadreSession'
import { cadreWorkspaceClassName } from '../utils/workspaceContext'
import { formatBeijingDate } from '@shared/beijingTime.mjs'
import {
  TASK_AUDIENCE,
  TASK_AUDIENCE_LABELS,
  TASK_SUBMISSION_STATUS,
  beijingWallString,
  buildSubmissionRecord,
  buildSubmissionUpdate,
  buildWithdrawPatch,
  dueAtText,
  findActiveSubmission,
  findSubmission,
  isAssignedToStudent,
  isTaskClosed,
  missingRosterText,
  normalizeDueAt,
  parseRequiredFields,
  splitDueAt,
  submissionTimeText,
  summarizeTask,
  taskStateLabel,
  taskStateOf,
  taskStateVariant,
  validateSubmissionForm
} from '../utils/taskCollect'
import { splitNames } from '../utils/nameList'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const mutation = getMutationService(store)

const role = computed(() => viewerRole())
const isStudent = computed(() => role.value === 'student' || role.value === 'anonymous')
const canManage = computed(() => !isStudent.value && canWriteRecords({ collection: 'taskCollections' }))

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

const ui = useViewState('task-collect', { filterState: '', keyword: '' })

const allTasks = computed(() => (Array.isArray(store.taskCollections) ? store.taskCollections : []))
const submissions = computed(() => (Array.isArray(store.taskSubmissions) ? store.taskSubmissions : []))

const tasksForViewer = computed(() => {
  if (!isStudent.value) return allTasks.value
  const me = selfStudent.value
  if (!me) return []
  return allTasks.value.filter(task => isAssignedToStudent(task, me, store.students || []))
})

const summaryMap = computed(() => {
  const now = new Date()
  const map = new Map()
  for (const task of allTasks.value) {
    map.set(task.id, summarizeTask(task, submissions.value, store.students || [], now))
  }
  return map
})

const visibleTasks = computed(() => {
  const keyword = String(ui.keyword || '').trim().toLowerCase()
  return tasksForViewer.value
    .filter(task => {
      if (ui.filterState === 'open' && isClosed(task)) return false
      if (ui.filterState === 'closed' && !isClosed(task)) return false
      if (!keyword) return true
      return `${task.title || ''} ${task.description || ''}`.toLowerCase().includes(keyword)
    })
    .sort((a, b) => {
      const closedA = isClosed(a) ? 1 : 0
      const closedB = isClosed(b) ? 1 : 0
      if (closedA !== closedB) return closedA - closedB
      return String(a.dueAt || '').localeCompare(String(b.dueAt || ''))
    })
})

const statCards = computed(() => {
  let open = 0
  let closed = 0
  for (const task of allTasks.value) {
    if (isClosed(task)) closed += 1
    else open += 1
  }
  return [
    { value: 'open', label: '进行中', count: open },
    { value: 'closed', label: '已截止', count: closed }
  ]
})

const totalMissing = computed(() => {
  let total = 0
  for (const task of allTasks.value) {
    if (isClosed(task)) continue
    total += countsOf(task).missing
  }
  return total
})

/** @param {any} task */
function isClosed(task) {
  return isTaskClosed(task)
}
/** @param {any} task */
function stateLabel(task) {
  return taskStateLabel(taskStateOf(task))
}
/** @param {any} task */
function stateVariant(task) {
  return taskStateVariant(taskStateOf(task))
}
/** @param {any} task */
function dueText(dueAt) {
  return dueAtText(dueAt)
}
/** @param {any} task */
function audienceLabel(task) {
  return TASK_AUDIENCE_LABELS[task.audience || TASK_AUDIENCE.CLASS] || TASK_AUDIENCE_LABELS.class
}
/** @param {any} task */
function countsOf(task) {
  const summary = summaryMap.value.get(task.id)
  return summary ? summary.counts : { audience: 0, submitted: 0, late: 0, missing: 0 }
}

// ---------------- 管理侧：创建 / 编辑 / 删除 ----------------

const defaultDue = () => ({ dueDate: formatBeijingDate(new Date()), dueTime: '23:59' })

const defaults = () => ({
  title: '',
  description: '',
  requiredFieldsText: '',
  attachmentRequired: false,
  attachmentHint: '',
  audience: TASK_AUDIENCE.CLASS,
  audienceNames: '',
  ...defaultDue()
})

/** @param {any} value */
function dueTimeValid(value) {
  if (!value) return true
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value)) || '时间格式为 HH:mm，例如 23:59'
}

/** @param {any} value @param {any} form */
function dueNotPast(value, form) {
  const due = normalizeDueAt(value, form.dueTime)
  if (!due) return true
  return due > beijingWallString(new Date()) || '截止时间已经过去，请选择之后的时间'
}

const formFields = [
  { key: 'title', label: '任务标题', type: 'input', required: true, placeholder: '如：提交寒假去向登记' },
  { key: 'description', label: '说明', type: 'textarea', rows: 3, placeholder: '写清提交要求、用途与注意事项' },
  { key: 'requiredFieldsText', label: '必填项', type: 'input', placeholder: '用「、」分隔，如：联系电话、家庭住址' },
  {
    key: 'audience',
    label: '面向对象',
    type: 'select',
    options: [
      { value: TASK_AUDIENCE.CLASS, label: TASK_AUDIENCE_LABELS.class },
      { value: TASK_AUDIENCE.SELECTED, label: TASK_AUDIENCE_LABELS.selected }
    ]
  },
  {
    key: 'audienceNames',
    label: '指定学生',
    type: 'student-multi',
    hidden: (form) => form.audience !== TASK_AUDIENCE.SELECTED
  },
  { key: 'dueDate', label: '截止日期', type: 'date', required: true, validator: dueNotPast },
  { key: 'dueTime', label: '截止时间', type: 'input', placeholder: 'HH:mm（北京时间）', validator: dueTimeValid },
  { key: 'attachmentRequired', label: '需要附件', type: 'switch' },
  {
    key: 'attachmentHint',
    label: '附件要求',
    type: 'input',
    placeholder: '如：成绩单 PDF、缴费凭证照片',
    hidden: (form) => !form.attachmentRequired
  }
]

/** @param {any} data */
function shapeTask(data) {
  const {
    dueDate, dueTime, requiredFieldsText,
    audienceNames, attachmentHint, ...rest
  } = data
  const audience = rest.audience || TASK_AUDIENCE.CLASS
  return {
    ...rest,
    audience,
    audienceNames: audience === TASK_AUDIENCE.SELECTED ? splitNames(audienceNames) : [],
    requiredFields: parseRequiredFields(requiredFieldsText),
    dueAt: normalizeDueAt(dueDate, dueTime),
    attachmentHint: rest.attachmentRequired ? String(attachmentHint || '') : '',
    className: cadreWorkspaceClassName(store.settings) || String(store.settings?.workspaceClass || '')
  }
}

const {
  editorRef,
  editingId,
  formData,
  openAdd,
  openEdit,
  onSubmit,
  resetEdit,
  confirmDelete
} = useCrud(store, {
  collection: 'taskCollections',
  idPrefix: 'tcol',
  touch: true,
  subject: '收集任务',
  describe: (task) => task.title,
  messages: { added: '收集任务已创建', updated: '收集任务已更新' },
  confirmText: (task) => {
    const related = submissions.value.filter(row => String(row.collectionId || '') === String(task.id)).length
    return `将删除收集任务「${task.title}」${related ? `及其 ${related} 条提交记录` : ''}。删除会写进操作日志，可在日志里撤销。`
  },
  defaults,
  pick: (task) => {
    const due = splitDueAt(task.dueAt)
    return {
      title: task.title || '',
      description: task.description || '',
      requiredFieldsText: (Array.isArray(task.requiredFields) ? task.requiredFields : []).join('、'),
      attachmentRequired: task.attachmentRequired === true,
      attachmentHint: task.attachmentHint || '',
      audience: task.audience || TASK_AUDIENCE.CLASS,
      audienceNames: (Array.isArray(task.audienceNames) ? task.audienceNames : []).join('、'),
      dueDate: due.date || formatBeijingDate(new Date()),
      dueTime: due.time || '23:59'
    }
  },
  mapCreate: (draft) => ({
    ...shapeTask(draft),
    createdAt: new Date().toISOString(),
    createdBy: String(store.settings?.userName || store.settings?.counselor || '')
  }),
  mapUpdate: (data) => shapeTask(data),
  onAfterDelete: (task) => cascadeDeleteSubmissions(task)
})

function openCreate() {
  if (!canManage.value) {
    ElMessage.warning('当前身份不能新建收集任务')
    return
  }
  openAdd()
}

/** @param {any} task */
function openTaskEdit(task) {
  if (!canManage.value) return
  openEdit(task)
}

/**
 * 删除任务时一并清理它的提交记录（软删除，日志里带撤销快照）。
 * @param {any} task
 */
function cascadeDeleteSubmissions(task) {
  const related = []
  submissions.value.forEach((row, index) => {
    if (String(row && row.collectionId || '') === String(task.id)) related.push({ row, index })
  })
  if (!related.length) return
  // 倒序删除：先删下标大的，前面记录的下标在回收站里仍然准确（撤销要按原位置放回）。
  related.sort((a, b) => b.index - a.index)
  const operations = related.map(({ row, index }) => ({
    type: 'delete',
    collection: 'taskSubmissions',
    id: row.id,
    auditExtra: {
      undoDelete: {
        collection: 'taskSubmissions',
        record: JSON.parse(JSON.stringify(row)),
        index
      }
    }
  }))
  const result = mutation.applyBatch(operations, { reason: 'task-collect:delete-submissions' })
  if (!result.ok) {
    ElMessage.warning('任务已删除，但相关提交记录清理失败，请到操作日志检查')
  }
}

// ---------------- 学生侧：提交 / 修改 / 撤回 ----------------

const submitOpen = ref(false)
const submitTask = ref(/** @type {any} */ (null))
const submitEditingId = ref('')
const submitErrors = ref(/** @type {string[]} */ ([]))
const submitForm = reactive({ values: /** @type {Record<string, any>} */ ({}), content: '', attachmentName: '' })

const submitRequiredFields = computed(() => (
  submitTask.value && Array.isArray(submitTask.value.requiredFields) ? submitTask.value.requiredFields : []
))

/** @param {any} task */
function ownSubmission(task) {
  const me = selfStudent.value
  if (!me || !task) return null
  return findSubmission(submissions.value, task.id, me.studentNo)
}

/** @param {any} task */
function ownActiveSubmission(task) {
  const me = selfStudent.value
  if (!me || !task) return null
  return findActiveSubmission(submissions.value, task.id, me.studentNo)
}

/** @param {any} task */
function ownCount(task) {
  const me = selfStudent.value
  if (!me || !task) return 0
  return submissions.value.filter(row =>
    String(row.collectionId || '') === String(task.id) &&
    String(row.studentNo || '') === String(me.studentNo || '')
  ).length
}

/** @param {any} task */
function ownStatusLabel(task) {
  const active = ownActiveSubmission(task)
  if (active) return active.late ? '已提交（迟交）' : '已提交'
  const latest = ownSubmission(task)
  if (latest && latest.status === TASK_SUBMISSION_STATUS.WITHDRAWN) return '已撤回'
  return isClosed(task) ? '未提交（已截止）' : '未提交'
}

/** @param {any} task */
function openSubmit(task) {
  const me = selfStudent.value
  if (!me) {
    ElMessage.warning('还没有识别到你的学号，请重新进入浏览模式')
    return
  }
  const existing = ownSubmission(task)
  if (existing && existing.status !== TASK_SUBMISSION_STATUS.WITHDRAWN) {
    ElMessage.warning('这个任务你已经提交过，已为你打开修改；需要重新填写请先撤回。')
    submitEditingId.value = String(existing.id || '')
  } else {
    submitEditingId.value = existing ? String(existing.id || '') : ''
  }
  submitTask.value = task
  const values = {}
  for (const key of (Array.isArray(task.requiredFields) ? task.requiredFields : [])) {
    values[key] = existing && existing.values && existing.values[key] != null
      ? String(existing.values[key])
      : ''
  }
  // 记录里可能有任务后来删掉的必填项，保留原值但不在表单里显示。
  if (existing && existing.values && typeof existing.values === 'object') {
    for (const [key, value] of Object.entries(existing.values)) {
      if (!(key in values)) values[key] = String(value == null ? '' : value)
    }
  }
  submitForm.values = values
  submitForm.content = existing ? String(existing.content || '') : ''
  submitForm.attachmentName = existing ? String(existing.attachmentName || '') : ''
  submitErrors.value = []
  submitOpen.value = true
}

function saveSubmission() {
  const task = submitTask.value
  const me = selfStudent.value
  if (!task || !me) return
  if (isClosed(task)) {
    ElMessage.warning('这个任务已经截止，不能再提交')
    return
  }
  const check = validateSubmissionForm(task, submitForm)
  if (!check.ok) {
    submitErrors.value = check.errors
    return
  }
  submitErrors.value = []
  const actor = String(store.settings?.userName || store.settings?.counselor || me.name || '')
  const existing = findSubmission(submissions.value, task.id, me.studentNo)
  let result
  if (existing) {
    result = mutation.updateRecord({
      collection: 'taskSubmissions',
      id: existing.id,
      patch: buildSubmissionUpdate(existing, { task, form: submitForm, actor }),
      expectedRevision: existing.revision,
      reason: 'task-collect:resubmit'
    })
  } else {
    result = mutation.createRecord({
      collection: 'taskSubmissions',
      record: buildSubmissionRecord({
        task,
        student: me,
        id: uid('tsub'),
        form: submitForm,
        actor
      }),
      reason: 'task-collect:submit'
    })
  }
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '提交失败')
    return
  }
  submitOpen.value = false
  ElMessage.success('已提交，截止前可以修改或撤回')
}

/** @param {any} task */
async function withdrawSubmission(task) {
  const existing = ownSubmission(task)
  if (!existing || existing.status === TASK_SUBMISSION_STATUS.WITHDRAWN) return
  const confirmed = await confirmDanger(
    `将撤回你对「${task.title}」的提交。撤回后不计入已交，截止前仍可重新提交；这次的填写内容与历史版本仍保留在记录里。`,
    '确认撤回提交',
    { confirmButtonText: '撤回' }
  )
  if (!confirmed) return
  const result = mutation.updateRecord({
    collection: 'taskSubmissions',
    id: existing.id,
    patch: buildWithdrawPatch(existing),
    expectedRevision: existing.revision,
    reason: 'task-collect:withdraw'
  })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '撤回失败')
    return
  }
  ElMessage.success('已撤回，截止前可以重新提交')
}

// ---------------- 汇总 ----------------

const summaryOpen = ref(false)
const summaryTask = ref(/** @type {any} */ (null))
const summaryTab = ref('missing')
const rosterDialog = ref(false)
const rosterText = ref('')

const summary = computed(() => (
  summaryTask.value
    ? summarizeTask(summaryTask.value, submissions.value, store.students || [])
    : null
))

/** @param {any} task */
function openSummary(task) {
  summaryTask.value = task
  summaryTab.value = 'missing'
  summaryOpen.value = true
}

/** @param {any} row */
function submissionOf(row) {
  if (!row || !row.submissionId) return null
  return submissions.value.find(item => String(item.id || '') === String(row.submissionId)) || null
}

async function copyMissing() {
  const text = missingRosterText(summary.value?.missing || [], summaryTask.value)
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard')
    await navigator.clipboard.writeText(text)
    ElMessage.success(`未交名单已复制（${summary.value?.missing.length || 0} 人）`)
  } catch (_) {
    rosterText.value = text
    rosterDialog.value = true
  }
}
</script>

<style scoped>
.task-collect-view { max-width: var(--content-max-wide); margin: 0 auto; }

.collect-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.collect-stat {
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
button.collect-stat:hover { border-color: var(--accent-line); background: var(--card-2); }
.collect-stat.is-active { border-color: var(--accent-line); background: var(--accent-soft); }
.collect-stat--plain { cursor: default; }
.collect-stat__value { font-size: 22px; font-weight: 650; color: var(--text-1); font-variant-numeric: tabular-nums; }
.collect-stat__label { font-size: 12px; color: var(--text-3); }

.collect-list { display: flex; flex-direction: column; gap: 12px; }
.collect-card {
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}
.collect-card.is-closed { background: var(--card-2); }
.collect-card__head { display: flex; flex-direction: column; gap: 4px; }
.collect-card__titleline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.collect-card__title { margin: 0; font-size: 16px; font-weight: 650; color: var(--text-1); }
.collect-card__audience {
  font-size: 12px;
  color: var(--text-3);
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
}
.collect-card__due { font-size: 12px; color: var(--text-3); }
.collect-card__meta { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; color: var(--text-3); }
.collect-card__desc { margin: 10px 0 0; color: var(--text-2); font-size: 13.5px; line-height: 1.7; white-space: pre-wrap; }
.collect-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line-2);
}
.collect-card__counts { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12.5px; color: var(--text-2); }
.collect-card__ops { display: flex; flex-wrap: wrap; gap: 6px; }
.collect-card__hint { font-size: 12px; color: var(--text-3); }
.collect-count strong { color: var(--text-1); font-variant-numeric: tabular-nums; }
.collect-count--missing strong { color: var(--danger-ink); }
.collect-count--late { color: var(--warn-ink); }

.submit-dialog__title { margin: 0 0 4px; font-size: 15px; font-weight: 650; color: var(--text-1); }
.submit-dialog__desc { margin: 0 0 6px; font-size: 13px; color: var(--text-2); line-height: 1.6; white-space: pre-wrap; }
.submit-dialog__due { margin: 0 0 12px; font-size: 12px; color: var(--text-3); }
.submit-dialog__errors { margin-bottom: 12px; }
.submit-dialog__error-list { margin: 4px 0 0; padding-left: 18px; font-size: 12px; }
.submit-dialog__hint { margin-top: 4px; font-size: 12px; color: var(--text-3); }

.summary-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
.summary-head__title { margin: 0; font-size: 15px; font-weight: 650; color: var(--text-1); }
.summary-head__meta { margin: 4px 0 0; font-size: 12px; color: var(--text-3); }
.summary-head__counts { display: flex; gap: 10px; font-size: 12px; color: var(--text-2); }
.summary-actions { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.summary-actions__hint { font-size: 12px; color: var(--text-3); }
.summary-roster { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.summary-roster li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--card-2);
  font-size: 13px;
  color: var(--text-1);
}
.summary-roster__no { font-size: 12px; color: var(--text-3); }
.summary-empty { margin: 12px 0; font-size: 13px; color: var(--text-3); }
.summary-row-title { display: inline-flex; align-items: center; gap: 8px; }
.summary-row-title small { font-size: 12px; color: var(--text-3); }
.summary-detail { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--text-2); }
.summary-detail__time { margin: 0 0 4px; font-size: 12px; color: var(--text-3); }
.summary-detail__field { margin: 0; }
.summary-detail__field span { color: var(--text-3); }
.summary-detail__history { margin: 6px 0 0; font-size: 12px; color: var(--text-3); }

@media (max-width: 900px) {
  .collect-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
