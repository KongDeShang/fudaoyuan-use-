<template>
  <div class="policy-view">
    <div class="page-header">
      <h2 class="page-title">政策智库</h2>
      <div class="header-actions">
        <el-select v-model="filterCategory" placeholder="分类" clearable size="small" style="width: 120px">
          <el-option v-for="c in categories" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增政策
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="policy-list">
        <div v-for="record in filteredRecords" :key="record.id" class="policy-item">
          <div class="policy-item__info">
            <div class="policy-item__title">{{ record.title }}</div>
            <div class="policy-item__meta">
              <span>{{ record.category }}</span>
              <span v-if="record.issuer">{{ record.issuer }}</span>
              <span v-if="record.docNo">{{ record.docNo }}</span>
            </div>
            <div v-if="record.summary" class="policy-item__summary">{{ record.summary }}</div>
          </div>
          <div class="policy-item__date">{{ record.date }}</div>
          <div class="policy-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Document" title="暂无政策文件" description="点击上方按钮新增政策">
        <template #action><el-button type="primary" @click="openAdd">新增政策</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑政策' : '新增政策'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { uid, today } from '../utils/dates'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const filterCategory = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const categories = ['学生管理', '资助政策', '就业政策', '心理教育', '安全稳定', '党团建设', '教学管理', '其他']

const formData = reactive({ title: '', category: '学生管理', issuer: '', docNo: '', date: '', summary: '', content: '', notes: '' })
const formFields = [
  { key: 'title', label: '标题', type: 'input', placeholder: '政策标题' },
  { key: 'category', label: '分类', type: 'select', options: categories },
  { key: 'issuer', label: '发布单位', type: 'input', placeholder: '发布单位' },
  { key: 'docNo', label: '文号', type: 'input', placeholder: '文件编号' },
  { key: 'date', label: '发布日期', type: 'date' },
  { key: 'summary', label: '摘要', type: 'textarea', rows: 2, placeholder: '政策摘要' },
  { key: 'content', label: '正文', type: 'textarea', rows: 4, placeholder: '政策正文' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.policy]
  if (filterCategory.value) list = list.filter(p => p.category === filterCategory.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function openAdd() { editingId.value = null; Object.assign(formData, { title: '', category: '学生管理', issuer: '', docNo: '', date: '', summary: '', content: '', notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { title: r.title, category: r.category, issuer: r.issuer, docNo: r.docNo, date: r.date, summary: r.summary, content: r.content, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.policy.findIndex(p => p.id === editingId.value); if (idx >= 0) Object.assign(store.policy[idx], data); ElMessage.success('已更新') }
  else { store.policy.push({ ...data, id: uid('pol'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('policy')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.policy.findIndex(p => p.id === r.id); if (idx >= 0) { store.policy.splice(idx, 1); store.markDirty('policy'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.policy-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.policy-list { display: flex; flex-direction: column; gap: 8px; }
.policy-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.policy-item:hover { background: var(--card-2, #fafafa); }
.policy-item__info { flex: 1; min-width: 0; }
.policy-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.policy-item__meta { font-size: 12px; color: var(--text-3); margin-top: 4px; display: flex; gap: 12px; }
.policy-item__summary { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.policy-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.policy-item__actions { display: flex; gap: 4px; }
</style>