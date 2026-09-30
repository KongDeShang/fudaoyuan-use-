<template>
  <div class="scores-view">
    <div class="page-header">
      <h2 class="page-title">成绩管理</h2>
      <div class="header-actions">
        <el-select v-model="filterExam" placeholder="考试" clearable size="small" style="width: 160px">
          <el-option v-for="e in examList" :key="e" :label="e" :value="e" />
        </el-select>
        <el-button type="primary" @click="openAddScore">
          <el-icon><Plus /></el-icon> 录入成绩
        </el-button>
        <el-button @click="openAddExam">
          <el-icon><DocumentAdd /></el-icon> 新建考试
        </el-button>
      </div>
    </div>

    <!-- 统计 -->
    <div v-if="filteredScores.length" class="score-stats">
      <div class="score-stat">
        <span class="score-stat__value">{{ avgScore }}</span>
        <span class="score-stat__label">平均分</span>
      </div>
      <div class="score-stat">
        <span class="score-stat__value">{{ passRate }}%</span>
        <span class="score-stat__label">及格率</span>
      </div>
      <div class="score-stat">
        <span class="score-stat__value">{{ excellentRate }}%</span>
        <span class="score-stat__label">优秀率</span>
      </div>
      <div class="score-stat">
        <span class="score-stat__value">{{ filteredScores.length }}</span>
        <span class="score-stat__label">记录数</span>
      </div>
    </div>

    <!-- 成绩表格 -->
    <el-card shadow="hover">
      <el-table v-if="filteredScores.length" :data="filteredScores" stripe style="width: 100%" max-height="500">
        <el-table-column prop="studentName" label="学生" width="100" />
        <el-table-column prop="examName" label="考试" width="140" />
        <el-table-column prop="subject" label="科目" width="120" />
        <el-table-column prop="score" label="分数" width="80" sortable />
        <el-table-column prop="fullScore" label="满分" width="80" />
        <el-table-column label="得分率" width="100">
          <template #default="{ row }">
            <span :style="{ color: row.fullScore ? (row.score / row.fullScore >= 0.6 ? 'var(--success-ink)' : 'var(--danger-ink)') : '' }">
              {{ row.fullScore ? Math.round(row.score / row.fullScore * 100) : '-' }}%
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-button link size="small" @click="openEditScore(row)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDeleteScore(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <EmptyState v-else icon="DataLine" title="暂无成绩记录" description="点击上方按钮录入成绩或新建考试">
        <template #action>
          <el-button type="primary" @click="openAddScore">录入成绩</el-button>
        </template>
      </EmptyState>
    </el-card>

    <!-- 成绩录入弹窗 -->
    <EditorModal ref="scoreEditorRef" :title="editingScoreId ? '编辑成绩' : '录入成绩'" :fields="scoreFormFields" :model-value="scoreFormData" @submit="onScoreSubmit" />

    <!-- 考试创建弹窗 -->
    <EditorModal ref="examEditorRef" title="新建考试" :fields="examFormFields" :model-value="examFormData" @submit="onExamSubmit" />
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
const filterExam = ref('')
const scoreEditorRef = ref(null)
const examEditorRef = ref(null)
const editingScoreId = ref(null)

const scoreFormData = reactive({
  studentName: '', examName: '', subject: '', score: 0, fullScore: 100, notes: ''
})

const scoreFormFields = [
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名' },
  { key: 'examName', label: '考试', type: 'input', placeholder: '考试名称' },
  { key: 'subject', label: '科目', type: 'input', placeholder: '科目名称' },
  { key: 'score', label: '分数', type: 'number' },
  { key: 'fullScore', label: '满分', type: 'number' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const examFormData = reactive({
  name: '', date: today(), subjects: '', notes: ''
})

const examFormFields = [
  { key: 'name', label: '考试名称', type: 'input', placeholder: '如：期中考试' },
  { key: 'date', label: '考试日期', type: 'date' },
  { key: 'subjects', label: '科目', type: 'input', placeholder: '用逗号分隔，如：数学,英语,物理' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const examList = computed(() => {
  const exams = new Set(store.scores.map(s => s.examName).filter(Boolean))
  return [...exams].sort()
})

const filteredScores = computed(() => {
  let list = [...store.scores]
  if (filterExam.value) list = list.filter(s => s.examName === filterExam.value)
  return list.sort((a, b) => String(a.studentName).localeCompare(String(b.studentName)))
})

const avgScore = computed(() => {
  if (!filteredScores.value.length) return '-'
  const sum = filteredScores.value.reduce((acc, s) => acc + (s.score || 0), 0)
  return (sum / filteredScores.value.length).toFixed(1)
})

const passRate = computed(() => {
  if (!filteredScores.value.length) return 0
  const pass = filteredScores.value.filter(s => s.fullScore && s.score / s.fullScore >= 0.6).length
  return Math.round(pass / filteredScores.value.length * 100)
})

const excellentRate = computed(() => {
  if (!filteredScores.value.length) return 0
  const exc = filteredScores.value.filter(s => s.fullScore && s.score / s.fullScore >= 0.85).length
  return Math.round(exc / filteredScores.value.length * 100)
})

function openAddScore() {
  editingScoreId.value = null
  Object.assign(scoreFormData, { studentName: '', examName: filterExam.value || '', subject: '', score: 0, fullScore: 100, notes: '' })
  scoreEditorRef.value?.open()
}

function openEditScore(record) {
  editingScoreId.value = record.id
  Object.assign(scoreFormData, { studentName: record.studentName, examName: record.examName, subject: record.subject, score: record.score, fullScore: record.fullScore, notes: record.notes })
  scoreEditorRef.value?.open()
}

function onScoreSubmit(data) {
  if (editingScoreId.value) {
    const idx = store.scores.findIndex(s => s.id === editingScoreId.value)
    if (idx >= 0) Object.assign(store.scores[idx], data, { updatedAt: new Date().toISOString() })
    ElMessage.success('成绩已更新')
  } else {
    store.scores.push({ ...data, id: uid('score'), createdAt: today() })
    ElMessage.success('成绩已录入')
  }
  store.markDirty('scores')
}

async function confirmDeleteScore(record) {
  try {
    await ElMessageBox.confirm(`确定删除 ${record.studentName} 的 ${record.subject} 成绩吗？`, '确认删除', { type: 'warning' })
    const idx = store.scores.findIndex(s => s.id === record.id)
    if (idx >= 0) { store.scores.splice(idx, 1); store.markDirty('scores'); ElMessage.success('已删除') }
  } catch (_) {}
}

function openAddExam() {
  Object.assign(examFormData, { name: '', date: today(), subjects: '', notes: '' })
  examEditorRef.value?.open()
}

function onExamSubmit(data) {
  ElMessage.success(`考试「${data.name}」已创建，请开始录入成绩`)
  // 预填考试名称
  filterExam.value = data.name
}
</script>

<style scoped>
.scores-view { max-width: 1200px; margin: 0 auto; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.score-stats { display: flex; gap: 24px; margin-bottom: 16px; }
.score-stat { display: flex; align-items: baseline; gap: 6px; }
.score-stat__value { font-size: 24px; font-weight: 700; color: var(--text-1); }
.score-stat__label { font-size: 13px; color: var(--text-3); }
</style>