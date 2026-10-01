<template>
  <div class="finance-view">
    <div class="page-header">
      <h2 class="page-title">家庭困难</h2>
      <div class="header-actions">
  <el-select v-model="filterClass" placeholder="班级" clearable size="small" style="width: 130px">
    <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
  </el-select>
        <el-select v-model="filterType" placeholder="类型" clearable size="small" style="width: 140px">
          <el-option v-for="t in FINANCE_TYPES" :key="t" :label="t" :value="t" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="finance-list">
        <div v-for="record in filteredRecords" :key="record.id" class="finance-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="finance-item__info">
            <div class="finance-item__type">
              {{ record.type }} · {{ levelLabel(record) }}
              <span v-if="record.type === '贫困认定' && record.basis" class="finance-item__basis">（{{ record.basis }}）</span>
            </div>
            <div v-if="record.amount" class="finance-item__amount">¥{{ record.amount.toLocaleString() }}</div>
          </div>
          <StatusBadge :label="record.status || '已认定'" :variant="record.status === '已认定' ? 'success' : 'info'" />
          <div class="finance-item__date">{{ record.date }}</div>
          <div class="finance-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Money" title="暂无家庭困难记录" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { FINANCE_TYPES, FINANCE_STATUS, POVERTY_LEVEL_LABELS, POVERTY_BASIS, financeLevelOptions } from '../utils/constants/school'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function classOf(name) { return store.studentByName(name)?.class || '' }
const filterType = ref('')

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'finance',
  idPrefix: 'fin',
  touch: true,
  messages: { added: '记录已添加', updated: '记录已更新' },
  confirmText: () => '确定删除此记录吗？',
  defaults: () => ({
    studentName: '', type: '贫困认定', level: '', basis: '', amount: 0, date: today(), reason: '', status: '已认定', notes: ''
  })
})

// level 的选项随 type 联动：贫困认定 → A等/B等/C等；助学金 → 国家励志/A/B/C 类助学金
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '类型', type: 'select', options: FINANCE_TYPES },
  { key: 'level', label: '等级/类别', type: 'select', options: (form) => financeLevelOptions(form.type) },
  { key: 'basis', label: '认定依据', type: 'select', options: POVERTY_BASIS },
  { key: 'amount', label: '金额', type: 'number' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: FINANCE_STATUS },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 等级展示：贫困认定显示「A等（特别困难）」等完整口径
function levelLabel(record) {
  if (record.type === '贫困认定' && record.level) {
    return POVERTY_LEVEL_LABELS[record.level] || record.level
  }
  return record.level || ''
}

const filteredRecords = computed(() => {
  let list = [...store.finance]
  if (filterType.value) list = list.filter(r => r.type === filterType.value)
if (filterClass.value) list = list.filter(r => classOf(r.studentName) === filterClass.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

</script>

<style scoped>
.finance-view { max-width: 1200px; margin: 0 auto; }
.finance-list { display: flex; flex-direction: column; gap: 8px; }
.finance-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.finance-item:hover { background: var(--card-2, #fafafa); }
.finance-item__info { flex: 1; min-width: 0; }
.finance-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.finance-item__type { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.finance-item__basis { color: var(--text-mute); font-size: 12px; }
.finance-item__amount { font-size: 14px; font-weight: 700; color: var(--accent); margin-top: 2px; }
.finance-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.finance-item__actions { display: flex; gap: 4px; }
</style>