<template>
  <div class="org-view">
    <div class="page-header">
      <h2 class="page-title">班团组织</h2>
      <div class="header-actions">
  <el-select v-model="filterClass" placeholder="班级" clearable size="small" style="width: 130px">
    <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
  </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增任职
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="store.org.length" class="org-list">
        <div v-for="record in sortedRecords" :key="record.id" class="org-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="org-item__info">
            <div class="org-item__role">{{ record.position }} · {{ record.org }}</div>
            <div class="org-item__term">{{ record.startDate }} → {{ record.endDate || '至今' }}</div>
          </div>
          <StatusBadge :label="record.endDate ? '已卸任' : '在任'" :variant="record.endDate ? 'default' : 'success'" />
          <div class="org-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="UserFilled" title="暂无班团任职" description="点击上方按钮新增任职记录">
        <template #action><el-button type="primary" @click="openAdd">新增任职</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑任职' : '新增任职'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import { ORG_POSITIONS } from '../utils/constants/school'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function classOf(name) { return store.studentByName(name)?.class || '' }

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'org',
  idPrefix: 'org',
  defaults: { studentName: '', position: '', org: '', startDate: '', endDate: '', notes: '' }
})
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'position', label: '职务', type: 'select', options: ORG_POSITIONS },
  { key: 'org', label: '组织', type: 'input', placeholder: '如：2024级计算机1班' },
  { key: 'startDate', label: '开始日期', type: 'date' },
  { key: 'endDate', label: '结束日期', type: 'date' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const sortedRecords = computed(() => {
  let list = [...store.org]
  if (filterClass.value) list = list.filter(r => classOf(r.studentName) === filterClass.value)
  return list.sort((a, b) => (a.endDate || 'z').localeCompare(b.endDate || 'z'))
})

</script>

<style scoped>
.org-view { max-width: 1200px; margin: 0 auto; }
.org-list { display: flex; flex-direction: column; gap: 8px; }
.org-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.org-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.org-item__info { flex: 1; min-width: 0; }
.org-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.org-item__role { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.org-item__term { font-size: 12px; color: var(--text-3); }
.org-item__actions { display: flex; gap: 4px; }
</style>