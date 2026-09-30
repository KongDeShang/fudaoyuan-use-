<template>
  <div class="meeting-view">
    <div class="page-header">
      <h2 class="page-title">主题班会</h2>
      <div class="header-actions">
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增班会
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="store.meeting.length" class="meeting-list">
        <div v-for="record in sortedRecords" :key="record.id" class="meeting-item">
          <div class="meeting-item__date-badge">
            <div class="meeting-item__day">{{ record.date?.slice(8, 10) || '--' }}</div>
            <div class="meeting-item__month">{{ record.date?.slice(5, 7) || '--' }}月</div>
          </div>
          <div class="meeting-item__info">
            <div class="meeting-item__title">{{ record.title }}</div>
            <div class="meeting-item__meta">
              <span v-if="record.class">{{ record.class }}</span>
              <span v-if="record.host">主持人：{{ record.host }}</span>
            </div>
            <div v-if="record.content" class="meeting-item__content">{{ record.content }}</div>
            <div class="meeting-item__attend">出勤：{{ record.attend || '未记录' }}</div>
          </div>
          <div class="meeting-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Notebook" title="暂无主题班会" description="点击上方按钮新增班会记录">
        <template #action><el-button type="primary" @click="openAdd">新增班会</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑班会' : '新增班会'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'meeting',
  idPrefix: 'meet',
  defaults: () => ({ title: '', date: today(), class: '', host: '', content: '', attend: '', notes: '' })
})
const formFields = [
  { key: 'title', label: '主题', type: 'input', placeholder: '班会主题' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'class', label: '班级', type: 'input', placeholder: '适用班级' },
  { key: 'host', label: '主持人', type: 'input', placeholder: '主持人姓名' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '班会内容摘要' },
  { key: 'attend', label: '出勤', type: 'input', placeholder: '如：应到45人，实到43人' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const sortedRecords = computed(() => [...store.meeting].sort((a, b) => String(b.date).localeCompare(String(a.date))))

</script>

<style scoped>
.meeting-view { max-width: 1200px; margin: 0 auto; }
.meeting-list { display: flex; flex-direction: column; gap: 12px; }
.meeting-item { display: flex; align-items: flex-start; gap: 16px; padding: 16px; border-radius: var(--r-sm, 8px); background: var(--card-2, #fafafa); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.meeting-item:hover { background: var(--card, #fff); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.meeting-item__date-badge { min-width: 48px; text-align: center; background: var(--accent-soft, rgba(107,138,255,0.1)); border-radius: var(--r-sm, 8px); padding: 8px; }
.meeting-item__day { font-size: 20px; font-weight: 700; color: var(--accent); }
.meeting-item__month { font-size: 11px; color: var(--text-3); }
.meeting-item__info { flex: 1; min-width: 0; }
.meeting-item__title { font-size: 16px; font-weight: 600; color: var(--text-1); }
.meeting-item__meta { font-size: 13px; color: var(--text-2); margin-top: 4px; display: flex; gap: 12px; }
.meeting-item__content { font-size: 13px; color: var(--text-3); margin-top: 8px; line-height: 1.5; }
.meeting-item__attend { font-size: 12px; color: var(--text-mute); margin-top: 6px; }
.meeting-item__actions { display: flex; gap: 4px; flex-shrink: 0; }
</style>