<template>
  <div class="discipline-view">
    <div class="page-header">
      <h2 class="page-title">记过处分</h2>
      <div class="header-actions">
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增处分
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="store.discipline.length" class="disc-list">
        <div v-for="record in sortedRecords" :key="record.id" class="disc-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="disc-item__info">
            <div class="disc-item__name">{{ record.studentName }}</div>
            <div class="disc-item__type">{{ record.type }}</div>
            <div v-if="record.reason" class="disc-item__reason">{{ record.reason }}</div>
          </div>
          <StatusBadge :label="record.status || '生效中'" :variant="record.status === '已撤销' ? 'success' : 'danger'" />
          <div class="disc-item__date">{{ record.date }}</div>
          <div class="disc-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Warning" title="暂无处分记录" description="点击上方按钮新增处分记录">
        <template #action><el-button type="primary" @click="openAdd">新增处分</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑处分' : '新增处分'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '处分类型', type: 'select', options: ['警告', '严重警告', '记过', '记大过', '留校察看', '开除学籍'] },
  { key: 'date', label: '处分日期', type: 'date' },
  { key: 'reason', label: '原因', type: 'input', placeholder: '违纪原因' },
  { key: 'description', label: '详细描述', type: 'textarea', rows: 3 },
  { key: 'measures', label: '处理措施', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: ['生效中', '已撤销', '已到期'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'discipline',
  idPrefix: 'disc',
  touch: true,
  messages: { added: '处分已添加', updated: '处分已更新' },
  defaults: {
    studentName: '', type: '警告', date: '', reason: '', description: '', measures: '', status: '生效中', notes: ''
  },
  confirmText: () => '确定删除此处分记录吗？'
})

const sortedRecords = computed(() => [...store.discipline].sort((a, b) => String(b.date).localeCompare(String(a.date))))
</script>

<style scoped>
.discipline-view { max-width: 1200px; margin: 0 auto; }
.disc-list { display: flex; flex-direction: column; gap: 8px; }
.disc-item { display: flex; align-items: flex-start; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.disc-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.disc-item__info { flex: 1; min-width: 0; }
.disc-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.disc-item__type { font-size: 13px; color: var(--danger-ink, #b33431); font-weight: 500; margin-top: 2px; }
.disc-item__reason { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.disc-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.disc-item__actions { display: flex; gap: 4px; }
</style>