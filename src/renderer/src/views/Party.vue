<template>
  <div class="party-view">
    <div class="page-header">
      <h2 class="page-title">党员发展</h2>
      <div class="header-actions">
        <el-select v-model="filterStage" placeholder="阶段" clearable size="small" style="width: 140px">
          <el-option v-for="s in stages" :key="s" :label="s" :value="s" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <!-- 流程进度条 -->
    <div class="party-pipeline">
      <div v-for="(s, i) in stages" :key="s" class="pipeline-step" :class="{ 'pipeline-step--active': i <= currentStageIdx }">
        <div class="pipeline-dot">{{ i + 1 }}</div>
        <div class="pipeline-label">{{ s }}</div>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="party-list">
        <div v-for="record in filteredRecords" :key="record.id" class="party-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="party-item__info">
            <div class="party-item__name">{{ record.studentName }}</div>
            <div class="party-item__stage">{{ record.stage }} · {{ record.date }}</div>
            <div v-if="record.note" class="party-item__note">{{ record.note }}</div>
          </div>
          <StatusBadge :label="record.stage" :variant="stageVariant(record.stage)" />
          <div class="party-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Flag" title="暂无党员发展记录" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { uid, today } from '../utils/dates'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const filterStage = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const stages = ['入党申请', '积极分子', '发展对象', '预备党员', '正式党员']

const formData = reactive({ studentName: '', stage: '入党申请', date: today(), note: '', notes: '' })
const formFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'stage', label: '阶段', type: 'select', options: stages },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'note', label: '说明', type: 'textarea', rows: 2 },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.party]
  if (filterStage.value) list = list.filter(r => r.stage === filterStage.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

const currentStageIdx = computed(() => {
  if (!filteredRecords.value.length) return -1
  const latest = filteredRecords.value[0]
  return stages.indexOf(latest.stage)
})

function stageVariant(s) {
  const idx = stages.indexOf(s)
  if (idx >= 3) return 'success'
  if (idx >= 1) return 'warning'
  return 'info'
}

function openAdd() { editingId.value = null; Object.assign(formData, { studentName: '', stage: '入党申请', date: today(), note: '', notes: '' }); editorRef.value?.open() }
function openEdit(r) { editingId.value = r.id; Object.assign(formData, { studentName: r.studentName, stage: r.stage, date: r.date, note: r.note, notes: r.notes }); editorRef.value?.open() }
function onSubmit(data) {
  if (editingId.value) { const idx = store.party.findIndex(p => p.id === editingId.value); if (idx >= 0) Object.assign(store.party[idx], data); ElMessage.success('已更新') }
  else { store.party.push({ ...data, id: uid('party'), createdAt: today() }); ElMessage.success('已添加') }
  store.markDirty('party')
}
async function confirmDelete(r) { try { await ElMessageBox.confirm('确定删除吗？', '确认删除', { type: 'warning' }); const idx = store.party.findIndex(p => p.id === r.id); if (idx >= 0) { store.party.splice(idx, 1); store.markDirty('party'); ElMessage.success('已删除') } } catch (_) {} }
</script>

<style scoped>
.party-view { max-width: 1200px; margin: 0 auto; }
.party-pipeline {
  display: flex; gap: 0; margin-bottom: 20px; position: relative;
  padding: 16px 0;
}
/* 连接线：用容器伪元素画一整条，再用 active 宽度覆盖 */
.party-pipeline::before {
  content: ''; position: absolute; top: 28px; left: 10%; right: 10%;
  height: 2px; background: var(--line); z-index: 0;
}
.pipeline-step { display: flex; flex-direction: column; align-items: center; flex: 1; position: relative; z-index: 1; }
.pipeline-dot {
  width: 28px; height: 28px; border-radius: 50%;
  background: var(--card, #fff); border: 2px solid var(--line);
  color: var(--text-mute); display: flex; align-items: center; justify-content: center;
  font-size: 12px; font-weight: 700;
  transition: all 0.2s;
}
.pipeline-step--active .pipeline-dot {
  background: var(--accent); border-color: var(--accent); color: #fff;
  box-shadow: 0 0 0 4px var(--accent-soft, rgba(107,138,255,0.15));
}
.pipeline-label { font-size: 12px; color: var(--text-3); margin-top: 6px; text-align: center; }
.pipeline-step--active .pipeline-label { color: var(--text-1); font-weight: 600; }
.party-list { display: flex; flex-direction: column; gap: 8px; }
.party-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.party-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.party-item:hover { background: var(--card-2, #fafafa); }
.party-item__info { flex: 1; min-width: 0; }
.party-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.party-item__stage { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.party-item__note { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.party-item__actions { display: flex; gap: 4px; }
</style>