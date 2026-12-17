/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="announcements-view">
    <PageHeader
      title="班级公告"
      :subtitle="isStudent
        ? '这里只显示已发布、面向全班公开的公告。'
        : '班务公开与通知统一在这里发布；草稿先预览，班干部提交的公告由辅导员审核后再发布。'"
    >
      <template #actions>
        <el-button v-if="canManage" type="primary" @click="openCreate">
          <el-icon><Plus /></el-icon>
          新建公告
        </el-button>
      </template>
    </PageHeader>

    <!-- 状态概览：给"有多少待审核、多少已发布"一个第一眼答案 -->
    <section v-if="!isStudent" class="announcement-stats" aria-label="公告状态概览">
      <button
        v-for="item in statCards"
        :key="item.value"
        type="button"
        class="announcement-stat"
        :class="{ 'is-active': ui.filterStatus === item.value }"
        :aria-pressed="ui.filterStatus === item.value ? 'true' : 'false'"
        @click="ui.filterStatus = ui.filterStatus === item.value ? '' : item.value"
      >
        <span class="announcement-stat__value">{{ item.count }}</span>
        <span class="announcement-stat__label">{{ item.label }}</span>
      </button>
    </section>

    <ListToolbar>
      <template #filters>
        <el-select v-model="ui.filterScope" placeholder="公开范围" aria-label="公开范围" clearable size="small" style="width: 130px">
          <el-option v-for="s in scopeOptions" :key="s.value" :label="s.label" :value="s.value" />
        </el-select>
        <el-input
          v-model="ui.keyword"
          placeholder="搜索标题或正文"
          aria-label="搜索公告"
          clearable
          size="small"
          style="width: 220px"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
      </template>
    </ListToolbar>

    <div v-if="filteredRecords.length" class="announcement-list">
      <article v-for="row in filteredRecords" :key="row.id" class="announcement-card">
        <header class="announcement-card__head">
          <div class="announcement-card__titleline">
            <h3 class="announcement-card__title">{{ row.title || '未命名公告' }}</h3>
            <StatusBadge :label="statusLabel(row.status)" :variant="statusVariant(row.status)" />
            <span class="announcement-card__scope">{{ scopeLabel(row.scope) }}</span>
          </div>
          <div class="announcement-card__meta">
            <span v-if="row.author">发布人：{{ row.author }}</span>
            <span>{{ formatBeijingDateTime(row.publishedAt || row.updatedAt, { seconds: false }) }}<template v-if="row.publishedAt">（北京时间）</template></span>
          </div>
        </header>

        <p class="announcement-card__content">{{ row.content || '（正文为空）' }}</p>

        <p v-if="row.status === 'rejected' && row.rejectReason" class="announcement-card__reject">
          驳回原因：{{ row.rejectReason }}
        </p>

        <footer v-if="!isStudent" class="announcement-card__foot">
          <div class="announcement-card__ops">
            <el-button size="small" @click="openPreview(row)">预览</el-button>
            <el-button v-if="canRow(row, 'preview')" size="small" @click="runAction(row, 'preview')">提交预览</el-button>
            <el-button v-if="canRow(row, 'submit')" size="small" type="primary" plain @click="runAction(row, 'submit')">提交审核</el-button>
            <el-button v-if="canRow(row, 'publish')" size="small" type="primary" @click="runAction(row, 'publish')">发布</el-button>
            <el-button v-if="canRow(row, 'reject')" size="small" type="danger" plain @click="openReject(row)">驳回</el-button>
            <el-button v-if="canRow(row, 'withdraw')" size="small" type="warning" plain @click="runAction(row, 'withdraw')">撤回</el-button>
            <el-button v-if="canRow(row, 'reopen')" size="small" @click="runAction(row, 'reopen')">恢复为草稿</el-button>
            <el-button v-if="editable(row)" size="small" @click="editRow(row)">编辑</el-button>
            <el-button v-if="editable(row)" size="small" type="danger" plain @click="confirmDelete(row)">删除</el-button>
          </div>
          <span v-if="row.status === 'pending'" class="announcement-card__hint">
            班干部端提交的公告经交接批次上交后，由辅导员在这里审核。
          </span>
        </footer>
      </article>
    </div>

    <EmptyState
      v-else-if="records.length"
      icon="Search"
      title="没有符合条件的公告"
      description="换个状态、范围或关键词再试一次"
    >
      <template #action><el-button @click="clearFilters">清除筛选</el-button></template>
    </EmptyState>
    <EmptyState
      v-else
      icon="Bell"
      :title="isStudent ? '暂时没有面向全班的公告' : '还没有公告'"
      :description="isStudent
        ? '辅导员发布面向全班的公告后，这里会出现。'
        : '新建一条草稿，先预览再发布；也可以只发给班委。'"
    >
      <template v-if="canManage" #action>
        <el-button type="primary" @click="openCreate">新建公告</el-button>
      </template>
    </EmptyState>

    <!-- 新建 / 编辑 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑公告' : '新建公告'"
      :fields="formFields"
      :model-value="formData"
      @submit="onSubmit"
      @close="resetEdit"
    />

    <!-- 预览：按学生看到的样子展示 -->
    <el-dialog v-model="previewOpen" title="公告预览" width="560px">
      <div v-if="previewRow" class="announcement-preview">
        <h3>{{ previewRow.title || '未命名公告' }}</h3>
        <p class="announcement-preview__meta">
          {{ scopeLabel(previewRow.scope) }} ·
          {{ formatBeijingDateTime(previewRow.publishedAt || previewRow.updatedAt, { seconds: false }) }}（北京时间）
        </p>
        <p class="announcement-preview__content">{{ previewRow.content || '（正文为空）' }}</p>
      </div>
      <template #footer>
        <el-button @click="previewOpen = false">关闭</el-button>
        <el-button
          v-if="previewRow && canRow(previewRow, 'submit')"
          type="primary"
          @click="runAction(previewRow, 'submit'); previewOpen = false"
        >提交审核</el-button>
      </template>
    </el-dialog>

    <!-- 驳回原因（必填） -->
    <el-dialog v-model="rejectOpen" title="驳回公告" width="460px">
      <p class="announcement-reject__desc">
        驳回「{{ rejectRow?.title || '未命名公告' }}」必须写明原因，班干部修改后可以重新提交。
      </p>
      <el-input
        v-model="rejectReason"
        type="textarea"
        :rows="3"
        maxlength="200"
        show-word-limit
        placeholder="例如：缺少活动时间与地点，请补充后重新提交"
      />
      <template #footer>
        <el-button @click="rejectOpen = false">取消</el-button>
        <el-button type="danger" @click="submitReject">确认驳回</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import { useAppStore } from '../stores/appStore'
import { getMutationService } from '../stores/mutation'
import { useCrud } from '../utils/useCrud'
import { useViewState } from '../utils/useViewState'
import { viewerRole, canWriteRecords } from '../features/accessControl'
import {
  ANNOUNCEMENT_STATUS,
  ANNOUNCEMENT_SCOPES,
  ANNOUNCEMENT_STATUS_LABELS,
  ANNOUNCEMENT_SCOPE_LABELS,
  ANNOUNCEMENT_ACTIONS,
  canTransition,
  applyAnnouncementTransition,
  isAnnouncementVisibleTo,
  canEditAnnouncement,
  announcementStatusVariant,
  announcementTitleOf
} from '../utils/announcements'
import { formatBeijingDateTime } from '@shared/beijingTime.mjs'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const mutation = getMutationService(store)

const role = computed(() => viewerRole())
const isStudent = computed(() => role.value === 'student' || role.value === 'anonymous')
const canManage = computed(() => !isStudent.value && canWriteRecords({ collection: 'announcements' }))

const ui = useViewState('announcements', { filterStatus: '', filterScope: '', keyword: '' })

const scopeOptions = Object.entries(ANNOUNCEMENT_SCOPE_LABELS).map(([value, label]) => ({ value, label }))

const records = computed(() => {
  const list = Array.isArray(store.announcements) ? store.announcements : []
  return list.filter((row) => isAnnouncementVisibleTo(row, role.value))
})

const filteredRecords = computed(() => {
  const kw = String(ui.keyword || '').trim().toLowerCase()
  return records.value
    .filter((row) => {
      if (ui.filterStatus && row.status !== ui.filterStatus) return false
      if (ui.filterScope && (row.scope || ANNOUNCEMENT_SCOPES.CLASS) !== ui.filterScope) return false
      if (!kw) return true
      return `${row.title || ''} ${row.content || ''}`.toLowerCase().includes(kw)
    })
    .sort((a, b) => String(b.publishedAt || b.updatedAt || '').localeCompare(String(a.publishedAt || a.updatedAt || '')))
})

const statCards = computed(() => ([
  { value: ANNOUNCEMENT_STATUS.PUBLISHED, label: '已发布' },
  { value: ANNOUNCEMENT_STATUS.PENDING, label: '待审核' },
  { value: ANNOUNCEMENT_STATUS.DRAFT, label: '草稿' }
]).map((item) => ({
  ...item,
  count: records.value.filter((row) => row.status === item.value).length
})))

function statusLabel(status) {
  return ANNOUNCEMENT_STATUS_LABELS[status] || status || '草稿'
}

function statusVariant(status) {
  return announcementStatusVariant(status)
}

function scopeLabel(scope) {
  return ANNOUNCEMENT_SCOPE_LABELS[scope || ANNOUNCEMENT_SCOPES.CLASS] || '全班公开'
}

function canRow(row, action) {
  return canTransition(row.status, action, role.value)
}

function editable(row) {
  return canManage.value && canEditAnnouncement(row)
}

function className() {
  return String(store.settings?.cadreWorkspace?.name || store.settings?.workspaceClass || '')
}

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, resetEdit, confirmDelete } = useCrud(store, {
  collection: 'announcements',
  idPrefix: 'ann',
  touch: true,
  subject: '公告',
  describe: (row) => announcementTitleOf(row),
  messages: { added: '公告已保存为草稿', updated: '公告已更新' },
  defaults: {
    title: '',
    scope: ANNOUNCEMENT_SCOPES.CLASS,
    content: '',
    status: ANNOUNCEMENT_STATUS.DRAFT,
    author: '',
    authorRole: '',
    className: ''
  },
  mapCreate: (draft) => ({
    ...draft,
    status: ANNOUNCEMENT_STATUS.DRAFT,
    author: String(store.settings?.userName || store.settings?.counselor || ''),
    authorRole: role.value,
    className: className(),
    createdAt: new Date().toISOString(),
    rejectReason: ''
  })
})

const formFields = [
  { key: 'title', label: '标题', type: 'input', required: true, placeholder: '例如：本周班会时间调整通知' },
  {
    key: 'scope',
    label: '公开范围',
    type: 'select',
    options: [
      { value: ANNOUNCEMENT_SCOPES.CLASS, label: ANNOUNCEMENT_SCOPE_LABELS[ANNOUNCEMENT_SCOPES.CLASS] },
      { value: ANNOUNCEMENT_SCOPES.CADRE, label: ANNOUNCEMENT_SCOPE_LABELS[ANNOUNCEMENT_SCOPES.CADRE] }
    ]
  },
  { key: 'content', label: '正文', type: 'textarea', rows: 6, required: true, placeholder: '写清时间、地点、需要携带的材料等' }
]

function openCreate() {
  if (!canManage.value) {
    ElMessage.warning('当前为浏览模式，只能查看公告')
    return
  }
  openAdd()
}

function editRow(row) {
  if (!editable(row)) {
    ElMessage.warning('待审核与已发布的公告不能直接编辑，请先撤回或等审核结束')
    return
  }
  openEdit(row)
}

function runAction(row, action, extra = {}) {
  if (!row) return false
  const result = applyAnnouncementTransition(row, action, {
    role: role.value,
    actor: String(store.settings?.userName || store.settings?.counselor || ''),
    reason: extra.reason
  })
  if (!result.ok) {
    ElMessage.warning(result.reason || '当前状态不能执行这个操作')
    return false
  }
  const saved = mutation.updateRecord({
    collection: 'announcements',
    id: row.id,
    patch: result.patch,
    expectedRevision: row.revision,
    reason: `announcement:${action}`
  })
  if (!saved.ok) {
    ElMessage.error(saved.conflict?.message || '操作失败')
    return false
  }
  store.addLog({
    module: '班级公告',
    action: '编辑',
    target: announcementTitleOf(row),
    detail: `${announcementTitleOf(row)}：${result.message}${extra.reason ? `（原因：${extra.reason}）` : ''}`,
    source: 'manual'
  })
  ElMessage.success(result.message)
  return true
}

const previewOpen = ref(false)
const previewRow = ref(null)

function openPreview(row) {
  previewRow.value = row
  previewOpen.value = true
}

const rejectOpen = ref(false)
const rejectRow = ref(null)
const rejectReason = ref('')

function openReject(row) {
  rejectRow.value = row
  rejectReason.value = ''
  rejectOpen.value = true
}

function submitReject() {
  const reason = String(rejectReason.value || '').trim()
  if (!reason) {
    ElMessage.warning('驳回必须填写原因')
    return
  }
  if (runAction(rejectRow.value, ANNOUNCEMENT_ACTIONS.REJECT, { reason })) {
    rejectOpen.value = false
  }
}

function clearFilters() {
  ui.filterStatus = ''
  ui.filterScope = ''
  ui.keyword = ''
}
</script>

<style scoped>
.announcements-view { max-width: var(--content-max-wide); margin: 0 auto; }

.announcement-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.announcement-stat {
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
.announcement-stat:hover { border-color: var(--accent-line); background: var(--card-2); }
.announcement-stat.is-active { border-color: var(--accent-line); background: var(--accent-soft); }
.announcement-stat__value {
  font-size: 22px;
  font-weight: 650;
  color: var(--text-1);
  font-variant-numeric: tabular-nums;
}
.announcement-stat__label { font-size: 12px; color: var(--text-3); }

.announcement-list { display: flex; flex-direction: column; gap: 12px; }

.announcement-card {
  padding: 18px 20px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}
.announcement-card__head { display: flex; flex-direction: column; gap: 4px; }
.announcement-card__titleline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.announcement-card__title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  color: var(--text-1);
}
.announcement-card__scope {
  font-size: 12px;
  color: var(--text-3);
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
}
.announcement-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  color: var(--text-3);
}
.announcement-card__content {
  margin: 10px 0 0;
  color: var(--text-2);
  font-size: 13.5px;
  line-height: 1.7;
  white-space: pre-wrap;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.announcement-card__reject {
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--danger-soft);
  color: var(--danger-ink);
  font-size: 12.5px;
}
.announcement-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line-2);
}
.announcement-card__ops { display: flex; flex-wrap: wrap; gap: 6px; }
.announcement-card__hint { font-size: 12px; color: var(--text-3); }

.announcement-preview h3 { margin: 0 0 6px; color: var(--text-1); }
.announcement-preview__meta { margin: 0 0 12px; font-size: 12px; color: var(--text-3); }
.announcement-preview__content {
  margin: 0;
  color: var(--text-2);
  font-size: 14px;
  line-height: 1.8;
  white-space: pre-wrap;
}
.announcement-reject__desc { margin: 0 0 10px; color: var(--text-2); font-size: 13px; line-height: 1.6; }

@media (max-width: 900px) {
  .announcement-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
