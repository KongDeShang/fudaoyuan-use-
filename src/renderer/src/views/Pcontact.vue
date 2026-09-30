<template>
  <div class="pcontact-view">
    <div class="page-header">
      <h2 class="page-title">家长联系</h2>
      <div class="header-actions">
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="pcontact-list">
        <div v-for="record in filteredRecords" :key="record.id" class="pcontact-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="pcontact-item__info">
            <div class="pcontact-item__name">{{ record.studentName }} 家长</div>
            <div class="pcontact-item__topic">{{ record.topic || '未填写话题' }}</div>
            <div v-if="record.feedback" class="pcontact-item__feedback">{{ record.feedback }}</div>
          </div>
          <StatusBadge :label="record.result || '已联系'" :variant="record.result === '已解决' ? 'success' : 'info'" />
          <div class="pcontact-item__date">{{ record.date }}</div>
          <div class="pcontact-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Phone" title="暂无家长联系记录" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'pcontact',
  idPrefix: 'pct',
  touch: true,
  messages: { added: '记录已添加', updated: '记录已更新' },
  confirmText: () => '确定删除此记录吗？',
  defaults: () => ({
    studentName: '', date: today(), way: '电话', topic: '', content: '', feedback: '', result: '已联系', notes: ''
  })
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'way', label: '方式', type: 'select', options: ['电话', '微信', '家访', '家长会', '其他'] },
  { key: 'topic', label: '话题', type: 'input', placeholder: '沟通话题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '沟通内容' },
  { key: 'feedback', label: '家长反馈', type: 'textarea', rows: 2 },
  { key: 'result', label: '结果', type: 'select', options: ['已联系', '已解决', '待跟进', '无法联系'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => [...store.pcontact].sort((a, b) => String(b.date).localeCompare(String(a.date))))

</script>

<style scoped>
.pcontact-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.pcontact-list { display: flex; flex-direction: column; gap: 8px; }
.pcontact-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.pcontact-item:hover { background: var(--card-2, #fafafa); }
.pcontact-item__info { flex: 1; min-width: 0; }
.pcontact-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.pcontact-item__topic { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.pcontact-item__feedback { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.pcontact-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.pcontact-item__actions { display: flex; gap: 4px; }
</style>