<template>
  <div class="material-view">
    <div class="page-header">
      <h2 class="page-title">工作素材</h2>
      <div class="header-actions">
        <el-select v-model="filterCategory" placeholder="分类" aria-label="分类" clearable size="small" style="width: 120px">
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
      <!-- 两种"空"必须分开说：一条都没有，与"筛掉了"。混成一句「暂无工作素材」时，
           用户会以为素材丢了（或者跑去新增一条，于是库里的分类又多一层）。 -->
      <EmptyState
        v-else
        icon="Files"
        :title="hasFilter ? `没有「${filterCategory}」分类的素材` : '暂无工作素材'"
        :description="hasFilter ? '换个分类看看，或先清掉筛选' : '点击上方按钮新增素材'"
      >
        <template #action>
          <el-button v-if="hasFilter" @click="filterCategory = ''">清除筛选</el-button>
          <el-button type="primary" @click="openAdd">新增素材</el-button>
        </template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑素材' : '新增素材'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const filterCategory = ref('')

const categories = ['讲话稿', '模板', '通知', '总结', '方案', '案例', '其他']

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'material',
  idPrefix: 'mat',
  subject: '资料',
  describe: (r) => r.title,
  defaults: () => ({ title: '', category: '模板', date: today(), content: '', tags: '', notes: '' })
})
const formFields = [
  // 标题与日期必填：列表按日期倒序排列，日期为空的记录会飘到列表末尾且显示成
  // 一张没头没尾的卡片；标题为空的更没法辨认是哪一条。
  { key: 'title', label: '标题', type: 'input', placeholder: '素材标题', required: true },
  { key: 'category', label: '分类', type: 'select', options: categories },
  { key: 'date', label: '日期', type: 'date', required: true },
  { key: 'content', label: '内容', type: 'textarea', rows: 6, placeholder: '素材内容' },
  { key: 'tags', label: '标签', type: 'input', placeholder: '用逗号分隔' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.material]
  if (filterCategory.value) list = list.filter(m => m.category === filterCategory.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

/** 有没有生效中的筛选项 —— 空态文案据此分成"一条都没有"和"筛掉了"两种 */
const hasFilter = computed(() => !!filterCategory.value)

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