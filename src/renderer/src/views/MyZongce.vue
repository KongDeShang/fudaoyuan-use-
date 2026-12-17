/* ==================================================
 * 辅导员工作平台 · 我的综测材料
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<!--
  综测模块的学生侧入口（公开档）。

  权限口径（2026-12-03 确认）：
  - 每个人**只能看到本人**的综测记录 —— 列表按登录学号过滤，别班/他人的数据不可见；
  - 只允许新增 / 编辑 / 删除**本人**材料，mutation 层另有闸门兜底（学号不一致直接拒绝）；
  - 成绩明细、排名、导入等管理功能仍在「成绩管理」页，按职务放行（班长 / 团支书）。
-->
<template>
  <div class="my-zongce-view">
    <PageHeader
      title="我的综测材料"
      subtitle="在这里提交 / 维护你本人的综测材料；其他人看不到你的材料，你也看不到别人的。"
    >
      <template #actions>
        <el-button type="primary" size="small" :disabled="!selfReady" @click="openAdd">
          <el-icon><Plus /></el-icon>
          提交本人材料
        </el-button>
      </template>
    </PageHeader>

    <section class="my-zongce__self" aria-label="当前身份">
      <div class="my-zongce__self-card">
        <span class="my-zongce__self-label">当前身份</span>
        <strong>{{ selfName || '未识别' }}</strong>
        <span class="my-zongce__self-meta">学号 {{ viewerStudentNo || '—' }} · {{ className || '本班' }}</span>
      </div>
      <p class="my-zongce__hint">
        提交后由辅导员与班干部在「成绩管理 → 综测成绩」里复核；如需修改请联系辅导员。
      </p>
    </section>

    <section class="my-zongce__panel" aria-label="本人综测记录">
      <header class="my-zongce__panel-head">
        <h2>我的综测记录</h2>
        <el-tag size="small" effect="plain" type="info">{{ myRows.length }} 条</el-tag>
      </header>

      <el-table
        v-if="myRows.length"
        :data="myRows"
        size="small"
        class="my-zongce__table"
      >
        <el-table-column prop="term" label="学期" min-width="180" />
        <el-table-column prop="total" label="总分" width="90" />
        <el-table-column prop="grade" label="等级" width="90" />
        <el-table-column prop="rank" label="排名" width="90" />
        <el-table-column label="操作" width="160" align="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" size="small" @click="removeRow(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <EmptyState
        v-else
        icon="Document"
        title="还没有提交过综测材料"
        description="点右上角「提交本人材料」填写本学期综测信息；字段口径与学院综测表一致。"
      />
    </section>

    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑本人综测材料' : '提交本人综测材料'"
      :fields="fields"
      :model-value="formData"
      @submit="onSubmit"
      @close="resetEdit"
    />
  </div>
</template>

<script setup>
/**
 * 页面不判断产品形态：可见性由域的 editions（仅班干部端）与访问矩阵决定；
 * 数据归属由「登录学号」唯一确定，写操作另有 mutation 闸门兜底。
 */
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import PageHeader from '../components/common/PageHeader.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import { useAppStore } from '../stores/appStore'
import { RECORD_EDITOR_FIELDS } from '../utils/recordEditorFields'
import { uid, today } from '../utils/dates'
import { viewerStudentNo as currentStudentNo } from '../features/accessControl'

const store = useAppStore()
const fields = RECORD_EDITOR_FIELDS.zongce.fields

const editorRef = ref(null)
const editingId = ref(null)
const formData = ref({ term: '', total: null, grade: '', rank: null, notes: '' })

const viewerStudentNo = computed(() => currentStudentNo())
const selfStudent = computed(() => {
  const no = viewerStudentNo.value
  if (!no) return null
  return (store.students || []).find((s) => String(s.studentNo || '') === no) || null
})
const selfName = computed(() => String(selfStudent.value?.name || ''))
const className = computed(() => String(selfStudent.value?.class || ''))

const selfReady = computed(() => !!selfStudent.value)

const myRows = computed(() => {
  const no = viewerStudentNo.value
  if (!no) return []
  return (store.zongce || []).filter((row) => {
    const stu = store.studentByName(row.studentName)
    return stu && String(stu.studentNo || '') === no
  })
})

function openAdd() {
  if (!selfReady.value) {
    ElMessage.warning('未识别到你的学号，请退出后用本人学号重新进入')
    return
  }
  editingId.value = null
  formData.value = {
    term: String(store.settings?.semesterLabel || ''),
    total: null,
    grade: '',
    rank: null,
    notes: ''
  }
  editorRef.value?.open()
}

function openEdit(row) {
  editingId.value = row.id
  formData.value = {
    term: row.term || '',
    total: row.total ?? null,
    grade: row.grade || '',
    rank: row.rank ?? null,
    notes: row.notes || ''
  }
  editorRef.value?.open()
}

function resetEdit() {
  editingId.value = null
}

/**
 * 提交：studentName 强制写成本人 —— 就算表单被篡改，闸门也会按学号拒绝。
 * @param {any} raw
 */
function onSubmit(raw) {
  const data = { ...(raw || {}) }
  data.studentName = selfName.value
  data.studentId = selfStudent.value?.id || ''
  const mutation = store.mutations
  if (editingId.value) {
    const row = (store.zongce || []).find((item) => item.id === editingId.value)
    if (!row) {
      ElMessage.error('这条记录已不存在，可能已被删除')
      return
    }
    const result = mutation.updateRecord({
      collection: 'zongce',
      id: row.id,
      patch: data,
      expectedRevision: row.revision,
      reason: 'my-zongce:edit'
    })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || result.reason || '更新失败')
      return
    }
    ElMessage.success('已更新')
  } else {
    const result = mutation.createRecord({
      collection: 'zongce',
      record: { ...data, id: uid('zc'), createdAt: today() },
      reason: 'my-zongce:create'
    })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || result.reason || '提交失败')
      return
    }
    ElMessage.success('已提交，等待复核')
  }
  editorRef.value?.close()
}

async function removeRow(row) {
  try {
    await ElMessageBox.confirm(
      `删除 ${row.term || '该学期'} 的综测材料？删除后需要重新提交。`,
      '删除本人综测材料',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  const result = store.mutations.deleteRecord({
    collection: 'zongce',
    id: row.id,
    expectedRevision: row.revision,
    reason: 'my-zongce:delete'
  })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || result.reason || '删除失败')
    return
  }
  ElMessage.success('已删除')
}
</script>

<style scoped>
.my-zongce-view {
  max-width: var(--content-max-wide);
  margin: 0 auto;
  padding: var(--sp-4) var(--sp-5) var(--sp-8);
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}
.my-zongce__self-card {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  padding: var(--sp-3) var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
}
.my-zongce__self-label {
  font-size: var(--fs-2xs);
  color: var(--text-mute);
}
.my-zongce__self-card strong {
  font-size: var(--fs-h3);
  color: var(--text-1);
}
.my-zongce__self-meta {
  margin-left: auto;
  font-size: var(--fs-2xs);
  color: var(--text-2);
}
.my-zongce__hint {
  margin: 6px 0 0;
  font-size: var(--fs-2xs);
  line-height: 1.6;
  color: var(--text-mute);
}
.my-zongce__panel {
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
  overflow: hidden;
}
.my-zongce__panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-3) var(--sp-4);
  border-bottom: 1px solid var(--line-2);
}
.my-zongce__panel-head h2 {
  margin: 0;
  font-size: var(--fs-h3);
  color: var(--text-1);
}
.my-zongce__table { width: 100%; }
</style>
