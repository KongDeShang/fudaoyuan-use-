/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="safety-view">
    <div class="page-header">
      <h2 class="page-title">安全事件</h2>
      <div class="header-actions">
        <el-select v-model="filterLevel" placeholder="级别" aria-label="级别" clearable size="small" style="width: 120px">
          <el-option v-for="lv in SAFETY_LEVELS" :key="lv" :label="lv" :value="lv" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增事件
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="safety-list">
        <div v-for="record in filteredRecords" :key="record.id" class="safety-item" :class="`safety-item--${record.level}`">
          <div class="safety-item__info">
            <div class="safety-item__title">{{ record.title }}</div>
            <div class="safety-item__meta">
              <span>{{ record.type }}</span>
              <span>{{ record.level }}</span>
              <span>{{ record.date }}</span>
            </div>
            <div v-if="record.description" class="safety-item__desc">{{ record.description }}</div>
            <div v-if="record.handling" class="safety-item__handling">处理：{{ record.handling }}</div>
          </div>
          <StatusBadge :label="record.status || '处理中'" :variant="record.status === '已处理' ? 'success' : record.status === '已上报' ? 'warning' : 'danger'" />
          <div class="safety-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <!-- icon 传的是**字符串**名字（EmptyState 里 <component :is="icon">），
           名字写错时不会报错、只是图标那一块空着 —— 原先写的 Shield 在
           @element-plus/icons-vue 里并不存在（那是另一套图标库的名字）。
           tests/iconNames.test.js 现在会把这种名字一个个对过去。 -->
      <EmptyState v-else icon="Warning" title="暂无安全事件" description="点击上方按钮新增事件记录">
        <template #action><el-button type="primary" @click="openAdd">新增事件</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑事件' : '新增事件'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { SAFETY_TYPES, SAFETY_LEVELS, SAFETY_STATUS } from '../utils/constants/status'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const filterLevel = ref('')

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'safety',
  idPrefix: 'safe',
  subject: '安全事件',
  describe: (r) => r.title,
  defaults: () => ({
    title: '', type: '人身安全', level: '一般', date: today(),
    studentName: '', description: '', handling: '', status: '处理中', reported: false, notes: ''
  })
})

const formFields = [
  { key: 'title', label: '事件标题', type: 'input', placeholder: '事件标题' },
  // 安全事件原先没有任何学生字段，于是这类记录在结构上就进不了学生档案。
  // 非必填：宿舍消防、网络诈骗这类事件未必指向某一个学生。
  { key: 'studentName', label: '相关学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '事件类型', type: 'select', options: SAFETY_TYPES },
  { key: 'level', label: '级别', type: 'select', options: SAFETY_LEVELS },
  { key: 'date', label: '发生日期', type: 'date' },
  { key: 'description', label: '事件描述', type: 'textarea', rows: 3, placeholder: '详细描述' },
  { key: 'handling', label: '处理措施', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: SAFETY_STATUS },
  { key: 'reported', label: '已上报学校', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.safety]
  if (filterLevel.value) list = list.filter(s => s.level === filterLevel.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

</script>

<style scoped>
.safety-view { max-width: 1200px; margin: 0 auto; }
.safety-list { display: flex; flex-direction: column; gap: 8px; }
.safety-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.safety-item:hover { background: var(--card-2, #fafafa); }
.safety-item--重大 { border-left: 3px solid var(--danger-ink, #b33431); }
.safety-item--较大 { border-left: 3px solid var(--warn-ink, #8a5d0a); }
.safety-item__info { flex: 1; min-width: 0; }
.safety-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.safety-item__meta { font-size: 12px; color: var(--text-3); margin-top: 4px; display: flex; gap: 12px; }
.safety-item__desc { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.safety-item__handling { font-size: 12px; color: var(--text-3); margin-top: 4px; font-style: italic; }
.safety-item__actions { display: flex; gap: 4px; flex-shrink: 0; }
</style>