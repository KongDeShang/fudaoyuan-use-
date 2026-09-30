<template>
  <div class="learning-view">
    <div class="page-header">
      <h2 class="page-title">学习助手</h2>
      <div class="header-actions">
        <el-select v-model="filterCategory" placeholder="分类" clearable size="small" style="width: 120px">
          <el-option v-for="c in categories" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增资源
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="learning-list">
        <div v-for="record in filteredRecords" :key="record.id" class="learning-item">
          <div class="learning-item__icon">
            <el-icon :size="24" color="var(--accent)"><Reading /></el-icon>
          </div>
          <div class="learning-item__info">
            <div class="learning-item__title">{{ record.title }}</div>
            <div class="learning-item__meta">{{ record.category }} · {{ record.date }}</div>
            <div v-if="record.content" class="learning-item__content">{{ record.content }}</div>
            <div v-if="record.url" class="learning-item__url">
              <a :href="record.url" target="_blank" rel="noopener">{{ record.url }}</a>
            </div>
          </div>
          <div class="learning-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Reading" title="暂无学习资源" description="点击上方按钮新增学习资源">
        <template #action><el-button type="primary" @click="openAdd">新增资源</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑资源' : '新增资源'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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

const categories = ['政策文件', '业务培训', '心理辅导', '就业指导', '安全管理', '党团知识', '其他']

const formData = reactive({ title: '', category: '业务培训', date: today(), content: '', url: '', notes: '' })
const formFields = [
  { key: 'title', label: '标题', type: 'input', placeholder: '资源标题' },
  { key: 'category', label: '分类', type: 'select', options: categories },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'content', label: '内容', type: 'textarea', rows: 4, placeholder: '学习内容或笔记' },
  { key: 'url', label: '链接', type: 'input', placeholder: '相关链接' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.learning]
  if (filterCategory.value) list = list.filter(l => l.category === filterCategory.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function openAdd() { editingId.value = null; Object.assign(formData, { title: '', category: '业务培训', date: today(), content: '', url: '', notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { title: r.title, category: r.category, date: r.date, content: r.content, url: r.url, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.learning.findIndex(l => l.id === editingId.value); if (idx >= 0) Object.assign(store.learning[idx], data); ElMessage.success('已更新') }
  else { store.learning.push({ ...data, id: uid('lrn'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('learning')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.learning.findIndex(l => l.id === r.id); if (idx >= 0) { store.learning.splice(idx, 1); store.markDirty('learning'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.learning-view { max-width: 1200px; margin: 0 auto; }
.learning-list { display: flex; flex-direction: column; gap: 8px; }
.learning-item { display: flex; align-items: flex-start; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.learning-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.learning-item__icon { flex-shrink: 0; }
.learning-item__info { flex: 1; min-width: 0; }
.learning-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.learning-item__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.learning-item__content { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.learning-item__url { font-size: 12px; margin-top: 4px; }
.learning-item__url a { color: var(--accent); text-decoration: none; }
.learning-item__url a:hover { text-decoration: underline; }
.learning-item__actions { display: flex; gap: 4px; }
</style>