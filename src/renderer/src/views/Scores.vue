<template>
  <div class="scores-view">
    <h2 class="page-title">成绩管理</h2>

    <el-tabs v-model="activeTab" class="score-tabs">
      <!-- 学业成绩 -->
      <el-tab-pane label="学业成绩" name="academic">
        <div class="page-header">
          <div class="header-actions">
  <el-select v-model="filterClass" placeholder="班级" clearable size="small" style="width: 130px">
    <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
  </el-select>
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

        <!-- 学业成绩表格 -->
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
          <EmptyState v-else icon="DataLine" title="暂无学业成绩记录" description="点击上方按钮录入成绩或新建考试">
            <template #action>
              <el-button type="primary" @click="openAddScore">录入成绩</el-button>
            </template>
          </EmptyState>
        </el-card>
      </el-tab-pane>

      <!-- 综测成绩 -->
      <el-tab-pane label="综测成绩" name="zongce">
        <div class="page-header">
          <div class="header-actions">
  <el-select v-model="filterClass" placeholder="班级" clearable size="small" style="width: 130px">
    <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
  </el-select>
            <el-select v-model="filterZongceTerm" placeholder="学期" clearable size="small" style="width: 220px">
              <el-option v-for="t in zongceTermList" :key="t" :label="t" :value="t" />
            </el-select>
            <el-button type="primary" @click="openAddZongce">
              <el-icon><Plus /></el-icon> 录入综测
            </el-button>
          </div>
        </div>

        <!-- 综测统计 -->
        <div v-if="filteredZongce.length" class="score-stats">
          <div class="score-stat">
            <span class="score-stat__value">{{ zongceAvgTotal }}</span>
            <span class="score-stat__label">平均总分</span>
          </div>
          <div class="score-stat">
            <span class="score-stat__value">{{ zongceMaxTotal }}</span>
            <span class="score-stat__label">最高总分</span>
          </div>
          <div class="score-stat">
            <span class="score-stat__value">{{ zongceExcellentRate }}%</span>
            <span class="score-stat__label">优良率</span>
          </div>
          <div class="score-stat">
            <span class="score-stat__value">{{ filteredZongce.length }}</span>
            <span class="score-stat__label">记录数</span>
          </div>
        </div>

        <!-- 综测表格 -->
        <el-card shadow="hover">
          <el-table v-if="filteredZongce.length" :data="filteredZongce" stripe style="width: 100%" max-height="500">
            <el-table-column prop="studentName" label="学生" width="100" />
            <el-table-column prop="term" label="学期" width="200" />
            <el-table-column prop="total" label="总分" width="80" sortable />
            <el-table-column label="等级" width="90">
              <template #default="{ row }">
                <el-tag v-if="row.grade" size="small" :type="zongceGradeType(row.grade)" effect="plain">{{ row.grade }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="rank" label="排名" width="80" sortable />
            <el-table-column label="分项" min-width="220" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="zongce-dims">{{ zongceDimsText(row) || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button link size="small" @click="openEditZongce(row)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDeleteZongce(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <EmptyState v-else icon="DataLine" title="暂无综测成绩" description="点击上方按钮录入综合素质测评成绩">
            <template #action>
              <el-button type="primary" @click="openAddZongce">录入综测</el-button>
            </template>
          </EmptyState>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- 学业成绩录入弹窗 -->
    <EditorModal ref="scoreEditorRef" :title="editingScoreId ? '编辑成绩' : '录入成绩'" :fields="scoreFormFields" :model-value="scoreFormData" @submit="onScoreSubmit" />

    <!-- 考试创建弹窗 -->
    <EditorModal ref="examEditorRef" title="新建考试" :fields="examFormFields" :model-value="examFormData" @submit="onExamSubmit" />

    <!-- 综测成绩录入弹窗 -->
    <EditorModal ref="zongceEditorRef" :title="zongceEditingId ? '编辑综测成绩' : '录入综测成绩'" :fields="zongceFormFields" :model-value="zongceFormData" width="640px" @submit="onZongceSubmit" />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage } from 'element-plus'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { computeScoreStats } from '../utils/scoreStats'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function classOf(name) { return store.studentByName(name)?.class || '' }
const activeTab = ref('academic')
const filterExam = ref('')
const filterZongceTerm = ref('')
const examEditorRef = ref(null)

// examName 默认跟随当前筛选的考试，用函数形式每次「录入」重新求值
const {
  editorRef: scoreEditorRef, editingId: editingScoreId, formData: scoreFormData,
  openAdd: openAddScore, openEdit: openEditScore, onSubmit: onScoreSubmit, confirmDelete: confirmDeleteScore
} = useCrud(store, {
  collection: 'scores',
  idPrefix: 'score',
  touch: true,
  messages: { added: '成绩已录入', updated: '成绩已更新' },
  confirmText: (record) => `确定删除 ${store.studentLabel(record.studentName)} 的 ${record.subject} 成绩吗？`,
  defaults: () => ({
    studentName: '', examName: filterExam.value || '', subject: '', score: 0, fullScore: 100, notes: ''
  })
})

// 综测成绩（综合素质测评）：studentId/studentName + 学期 + 总分 + 等级 + 分项
const {
  editorRef: zongceEditorRef, editingId: zongceEditingId, formData: zongceFormData,
  openAdd: openAddZongce, openEdit: openEditZongce, onSubmit: onZongceSubmit, confirmDelete: confirmDeleteZongce
} = useCrud(store, {
  collection: 'zongce',
  idPrefix: 'zc',
  touch: true,
  messages: { added: '综测成绩已录入', updated: '综测成绩已更新' },
  confirmText: (record) => `确定删除 ${store.studentLabel(record.studentName)} 的 ${record.term || ''} 综测成绩吗？`,
  defaults: () => ({
    studentName: '', term: '', total: 0, grade: '', rank: 0,
    moral: 0, academic: 0, physical: 0, aesthetic: 0, labor: 0, innovation: 0, notes: ''
  })
})

const scoreFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'examName', label: '考试', type: 'input', placeholder: '考试名称' },
  { key: 'subject', label: '科目', type: 'input', placeholder: '科目名称' },
  { key: 'score', label: '分数', type: 'number' },
  { key: 'fullScore', label: '满分', type: 'number' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const zongceFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'term', label: '学期', type: 'input', placeholder: '如：2025-2026学年第一学期', required: true },
  { key: 'total', label: '总分', type: 'number', max: 150 },
  { key: 'grade', label: '等级', type: 'select', options: ['优秀', '良好', '合格', '不合格'] },
  { key: 'rank', label: '班级排名', type: 'number' },
  { key: 'moral', label: '思想品德', type: 'number', max: 30 },
  { key: 'academic', label: '学业水平', type: 'number', max: 50 },
  { key: 'physical', label: '体育健康', type: 'number', max: 20 },
  { key: 'aesthetic', label: '美育素养', type: 'number', max: 20 },
  { key: 'labor', label: '劳动实践', type: 'number', max: 20 },
  { key: 'innovation', label: '创新实践', type: 'number', max: 20 },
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
if (filterClass.value) list = list.filter(s => classOf(s.studentName) === filterClass.value)
  return list.sort((a, b) => String(a.studentName).localeCompare(String(b.studentName)))
})

// 统计全部走 computeScoreStats：score / fullScore 在演示数据和导入数据里都是
// **字符串**，原来的 `reduce((acc, s) => acc + (s.score || 0), 0)` 会把它们一路
// 拼成一个上百位的数字串，界面上显示 1.8757539374976916e+98。详见 utils/scoreStats.js。
const stats = computed(() => computeScoreStats(filteredScores.value))

const avgScore = computed(() => (stats.value.avg === null ? '-' : stats.value.avg.toFixed(1)))
const passRate = computed(() => stats.value.passRate)
const excellentRate = computed(() => stats.value.excellentRate)

// ===== 综测 =====
const zongceTermList = computed(() => {
  const terms = new Set(store.zongce.map(z => z.term).filter(Boolean))
  return [...terms].sort().reverse()
})

const filteredZongce = computed(() => {
  let list = [...store.zongce]
  if (filterZongceTerm.value) list = list.filter(z => z.term === filterZongceTerm.value)
  return list.sort((a, b) => {
    const termCmp = String(b.term || '').localeCompare(String(a.term || ''))
    if (termCmp !== 0) return termCmp
    return (a.studentName || '').localeCompare(b.studentName || '', 'zh')
  })
})

const zongceAvgTotal = computed(() => {
  const nums = filteredZongce.value.map(z => parseFloat(z.total)).filter(Number.isFinite)
  if (!nums.length) return '-'
  return (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)
})

const zongceMaxTotal = computed(() => {
  const nums = filteredZongce.value.map(z => parseFloat(z.total)).filter(Number.isFinite)
  return nums.length ? Math.max(...nums) : '-'
})

const zongceExcellentRate = computed(() => {
  const graded = filteredZongce.value.filter(z => z.grade)
  if (!graded.length) return '-'
  const good = graded.filter(z => z.grade === '优秀' || z.grade === '良好').length
  return Math.round(good / graded.length * 100)
})

function zongceGradeType(grade) {
  if (grade === '优秀') return 'success'
  if (grade === '良好') return 'primary'
  if (grade === '合格') return 'warning'
  return 'danger'
}

function zongceDimsText(row) {
  const dims = [
    ['思想品德', row.moral], ['学业水平', row.academic], ['体育健康', row.physical],
    ['美育素养', row.aesthetic], ['劳动实践', row.labor], ['创新实践', row.innovation]
  ]
  return dims
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([label, value]) => `${label} ${value}`)
    .join(' · ')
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
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0 0 16px; }
.score-tabs { margin-bottom: 4px; }
.page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.header-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.score-stats { display: flex; gap: 24px; margin-bottom: 16px; }
.score-stat { display: flex; align-items: baseline; gap: 6px; }
.score-stat__value { font-size: 24px; font-weight: 700; color: var(--text-1); }
.score-stat__label { font-size: 13px; color: var(--text-3); }
.zongce-dims { font-size: 12px; color: var(--text-2); }
</style>
