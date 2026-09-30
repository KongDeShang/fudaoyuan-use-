<template>
  <div class="dorm-view">
    <div class="page-header">
      <h2 class="page-title">宿舍管理</h2>
      <div class="header-actions">
        <el-select v-model="filterBuilding" placeholder="楼栋" clearable size="small" style="width: 120px">
          <el-option v-for="b in buildingList" :key="b" :label="b" :value="b" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增检查
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="dorm-list">
        <div v-for="record in filteredRecords" :key="record.id" class="dorm-item">
          <div class="dorm-item__info">
            <div class="dorm-item__room">{{ record.building }} {{ record.room }}</div>
            <div class="dorm-item__members">{{ record.members }}</div>
          </div>
          <StatusBadge :label="record.score >= 80 ? '优秀' : record.score >= 60 ? '合格' : '待整改'" :variant="record.score >= 80 ? 'success' : record.score >= 60 ? 'warning' : 'danger'" />
          <div class="dorm-item__score">{{ record.score }}分</div>
          <div class="dorm-item__date">{{ record.date }}</div>
          <div class="dorm-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="House" title="暂无宿舍检查记录" description="点击上方按钮新增检查记录">
        <template #action><el-button type="primary" @click="openAdd">新增检查</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑检查' : '新增检查'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { uid, today } from '../utils/dates'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const filterBuilding = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  building: '', room: '', members: '', score: 80, date: today(), issues: '', status: '合格'
})

const formFields = [
  { key: 'building', label: '楼栋', type: 'input', placeholder: '如：1号楼' },
  { key: 'room', label: '房间号', type: 'input', placeholder: '如：301' },
  { key: 'members', label: '成员', type: 'textarea', rows: 2, placeholder: '宿舍成员姓名' },
  { key: 'score', label: '分数', type: 'number' },
  { key: 'date', label: '检查日期', type: 'date' },
  { key: 'issues', label: '问题', type: 'textarea', rows: 2, placeholder: '检查发现的问题' },
  { key: 'status', label: '状态', type: 'select', options: ['合格', '待整改', '已整改'] }
]

const buildingList = computed(() => {
  const buildings = new Set(store.dorm.map(d => d.building).filter(Boolean))
  return [...buildings].sort()
})

const filteredRecords = computed(() => {
  let list = [...store.dorm]
  if (filterBuilding.value) list = list.filter(d => d.building === filterBuilding.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function openAdd() {
  editingId.value = null
  Object.assign(formData, { building: '', room: '', members: '', score: 80, date: today(), issues: '', status: '合格' })
  editorRef.value?.open()
}

function openEdit(record) {
  editingId.value = record.id
  Object.assign(formData, { building: record.building, room: record.room, members: record.members, score: record.score, date: record.date, issues: record.issues, status: record.status })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.dorm.findIndex(d => d.id === editingId.value)
    if (idx >= 0) Object.assign(store.dorm[idx], data, { updatedAt: new Date().toISOString() })
    ElMessage.success('检查记录已更新')
  } else {
    store.dorm.push({ ...data, id: uid('dorm'), createdAt: today() })
    ElMessage.success('检查记录已添加')
  }
  store.markDirty('dorm')
}

async function confirmDelete(record) {
  try {
    await ElMessageBox.confirm('确定删除此检查记录吗？', '确认删除', { type: 'warning' })
    const idx = store.dorm.findIndex(d => d.id === record.id)
    if (idx >= 0) { store.dorm.splice(idx, 1); store.markDirty('dorm'); ElMessage.success('已删除') }
  } catch (_) {}
}
</script>

<style scoped>
.dorm-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.dorm-list { display: flex; flex-direction: column; gap: 8px; }
.dorm-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.dorm-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.dorm-item__info { flex: 1; min-width: 0; }
.dorm-item__room { font-size: 15px; font-weight: 600; color: var(--text-1); }
.dorm-item__members { font-size: 13px; color: var(--text-3); margin-top: 2px; }
.dorm-item__score { font-size: 16px; font-weight: 700; color: var(--text-1); min-width: 50px; text-align: center; }
.dorm-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.dorm-item__actions { display: flex; gap: 4px; }
</style>