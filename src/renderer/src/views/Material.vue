<template>
  <div class="material-view">
    <div class="page-header">
      <h2 class="page-title">工作素材</h2>
      <div class="header-actions">
        <el-select v-model="filterCategory" placeholder="分类" clearable size="small" style="width: 120px">
          <el-option v-for="c in categories" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增素材
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="material-list">
        <div v-for="record in filteredRecords" :key="record.id" class="material-item">
          <div class="material-item__icon">
            <el-icon :size="20" color="var(--accent)"><Document /></el-icon>
          </div>
          <div class="material-item__info">
            <div class="material-item__title">{{ record.title }}</div>
            <div class="material-item__meta">{{ record.category }} · {{ record.date }}</div>
            <div v-if="record.tags" class="material-item__tags">{{ record.tags }}</div>
          </div>
          <div class="material-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Files" title="暂无工作素材" description="点击上方按钮新增素材">
        <template #action><el-button type="primary" @click="openAdd">新增素材</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑素材' : '新增素材'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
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

const categories = ['讲话稿', '模板', '通知', '总结', '方案', '案例', '其他']

const formData = reactive({ title: '', category: '模板', date: today(), content: '', tags: '', notes: '' })
const formFields = [
  { key: 'title', label: '标题', type: 'input', placeholder: '素材标题' },
  { key: 'category', label: '分类', type: 'select', options: categories },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'content', label: '内容', type: 'textarea', rows: 6, placeholder: '素材内容' },
  { key: 'tags', label: '标签', type: 'input', placeholder: '用逗号分隔' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.material]
  if (filterCategory.value) list = list.filter(m => m.category === filterCategory.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function openAdd() { editingId.value = null; Object.assign(formData, { title: '', category: '模板', date: today(), content: '', tags: '', notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { title: r.title, category: r.category, date: r.date, content: r.content, tags: r.tags, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.material.findIndex(m => m.id === editingId.value); if (idx >= 0) Object.assign(store.material[idx], data); ElMessage.success('已更新') }
  else { store.material.push({ ...data, id: uid('mat'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('material')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.material.findIndex(m => m.id === r.id); if (idx >= 0) { store.material.splice(idx, 1); store.markDirty('material'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.material-view { max-width: 1200px; margin: 0 auto; }
.material-list { display: flex; flex-direction: column; gap: 8px; }
.material-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.material-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.material-item__icon { flex-shrink: 0; }
.material-item__info { flex: 1; min-width: 0; }
.material-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.material-item__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.material-item__tags { font-size: 11px; color: var(--accent); margin-top: 2px; }
.material-item__actions { display: flex; gap: 4px; }
</style>