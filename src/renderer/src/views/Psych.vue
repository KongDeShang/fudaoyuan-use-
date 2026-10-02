<template>
  <div class="psych-view">
    <div class="page-header">
      <h2 class="page-title">心理摸排</h2>
      <div class="header-actions">
        <el-radio-group v-model="viewMode" size="small" style="margin-right: 8px">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="period">按时间节点</el-radio-button>
        </el-radio-group>
        <el-radio-group v-if="viewMode === 'period'" v-model="granularity" size="small" style="margin-right: 8px">
          <el-radio-button value="month">按月</el-radio-button>
          <el-radio-button value="week">按周</el-radio-button>
        </el-radio-group>
        <el-select v-if="viewMode === 'class' && !drillIn" v-model="filterClass" placeholder="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增摸排
        </el-button>
      </div>
    </div>

    <!-- 分组卡片 -->
    <div v-if="!drillIn" class="psych-groups">
      <div
        v-for="g in groups"
        :key="g.key"
        class="psych-group-card"
        @click="drillIn = g.key"
      >
        <div class="psych-group-card__name">{{ g.label }}</div>
        <div class="psych-group-card__count">{{ g.count }} 人次</div>
        <div class="psych-group-card__arrow"><el-icon><ArrowRight /></el-icon></div>
      </div>
      <EmptyState v-if="!groups.length" icon="FirstAidKit" title="暂无心理摸排记录" description="点击右上角按钮新增摸排记录">
        <template #action><el-button type="primary" @click="openAdd">新增摸排</el-button></template>
      </EmptyState>
    </div>

    <!-- 钻取详情 -->
    <template v-else>
      <div class="sub-back">
        <el-button link @click="drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ drillInLabel }} · 心情晴雨表</span>
      </div>
      <el-card shadow="hover">
        <div v-if="detailRecords.length" class="psych-list">
          <div v-for="record in detailRecords" :key="record.id" class="psych-item" :class="`psych-item--${record.riskLevel}`">
            <AvatarChip :name="record.studentName" size="small" />
            <span class="mood-badge" :class="`mood-badge--${record.mood || '晴'}`">{{ moodEmoji(record.mood) }} {{ record.mood || '晴' }}</span>
            <div class="psych-item__info">
              <div v-if="record.scale" class="psych-item__scale">{{ record.scale }} · 得分：{{ record.score ?? '-' }}</div>
              <div v-else class="psych-item__scale">心情晴雨表周摸排</div>
              <div v-if="record.assessment" class="psych-item__assessment">{{ record.assessment }}</div>
              <div v-if="record.intervention" class="psych-item__intervention">干预：{{ record.intervention }}</div>
            </div>
            <StatusBadge :label="record.riskLevel || '正常'" :variant="riskVariant(record.riskLevel)" />
            <div class="psych-item__date">{{ record.date }}</div>
            <div class="psych-item__actions">
              <el-button link size="small" @click="openEdit(record)">编辑</el-button>
              <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="FirstAidKit" title="暂无摸排记录" description="该分组暂无心理摸排记录">
          <template #action><el-button type="primary" @click="openAdd">新增摸排</el-button></template>
        </EmptyState>
      </el-card>
    </template>

    <EditorModal ref="editorRef" :title="editingId ? '编辑摸排' : '新增摸排'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today, toDateStr } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function classOf(name) { return store.studentByName(name)?.class || '' }

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'psych',
  idPrefix: 'psych',
  defaults: () => ({
    studentName: '', mood: '晴', scale: '', score: 0, riskLevel: '正常',
    date: today(), assessment: '', intervention: '', followUp: false, notes: ''
  })
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'mood', label: '心情', type: 'select', options: ['晴', '多云', '阴', '雨'] },
  { key: 'scale', label: '量表', type: 'select', options: ['', 'SCL-90', 'SDS', 'SAS', 'PHQ-9', 'UPI', '其他'] },
  { key: 'score', label: '得分', type: 'number' },
  { key: 'riskLevel', label: '风险等级', type: 'select', options: ['高危', '中危', '低危', '正常'] },
  { key: 'date', label: '摸排日期', type: 'date' },
  { key: 'assessment', label: '评估', type: 'textarea', rows: 2, placeholder: '评估结果' },
  { key: 'intervention', label: '干预措施', type: 'textarea', rows: 2 },
  { key: 'followUp', label: '需跟进', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 双视图：按班级 / 按时间节点（月/周）
const viewMode = ref('class')
const granularity = ref('month')
const drillIn = ref('')

function periodOf(date, g) {
  if (!date) return ''
  if (g === 'month') return date.slice(0, 7)
  const d = new Date(`${date}T00:00:00`)
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  return toDateStr(d)
}
function periodLabel(p, g) {
  if (g === 'month') {
    const [y, m] = p.split('-')
    return `${y}年${Number(m)}月`
  }
  const end = new Date(`${p}T00:00:00`)
  end.setDate(end.getDate() + 6)
  return `${p.slice(5)} ~ ${toDateStr(end).slice(5)}`
}
const scopedRecords = computed(() => {
  let list = [...store.psych]
  if (filterClass.value) list = list.filter(p => classOf(p.studentName) === filterClass.value)
  return list
})
const groups = computed(() => {
  const map = {}
  const keyOf = viewMode.value === 'class'
    ? (r) => classOf(r.studentName) || '未分班'
    : (r) => periodOf(r.date, granularity.value)
  for (const r of scopedRecords.value) {
    const k = keyOf(r)
    if (!k) continue
    map[k] = (map[k] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({
      key,
      label: viewMode.value === 'class' ? key : periodLabel(key, granularity.value),
      count
    }))
    .sort((a, b) => (viewMode.value === 'class' ? a.label.localeCompare(b.label) : b.key.localeCompare(a.key)))
})
const drillInLabel = computed(() => {
  if (!drillIn.value) return ''
  return viewMode.value === 'class' ? drillIn.value : periodLabel(drillIn.value, granularity.value)
})
const detailRecords = computed(() => {
  if (!drillIn.value) return []
  let list = scopedRecords.value
  if (viewMode.value === 'class') list = list.filter(r => (classOf(r.studentName) || '未分班') === drillIn.value)
  else list = list.filter(r => periodOf(r.date, granularity.value) === drillIn.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// 心情晴雨表
const MOOD_MAP = { '晴': '😊', '多云': '😐', '阴': '😔', '雨': '😢' }
function moodEmoji(mood) { return MOOD_MAP[mood] || '😊' }

function riskVariant(level) {
  if (level === '高危') return 'danger'
  if (level === '中危') return 'warning'
  if (level === '低危') return 'info'
  return 'success'
}

</script>

<style scoped>
.psych-view { max-width: 1200px; margin: 0 auto; }
.psych-list { display: flex; flex-direction: column; gap: 8px; }
.psych-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.psych-item:hover { background: var(--card-2, #fafafa); }
.psych-item--高危 { border-left: 3px solid var(--danger-ink, #b33431); }
.psych-item--中危 { border-left: 3px solid var(--warn-ink, #8a5d0a); }
.psych-item__info { flex: 1; min-width: 0; }
.psych-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.psych-item__scale { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.psych-item__assessment { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.psych-item__intervention { font-size: 12px; color: var(--text-3); margin-top: 2px; font-style: italic; }
.psych-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.psych-item__actions { display: flex; gap: 4px; }

/* 心情晴雨表徽章 */
.mood-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}
.mood-badge--晴 { background: rgba(82,196,26,.12); color: #389e0d; }
.mood-badge--多云 { background: rgba(250,173,20,.14); color: #d48806; }
.mood-badge--阴 { background: rgba(134,144,156,.14); color: #5c6670; }
.mood-badge--雨 { background: rgba(64,158,255,.14); color: #1d6fe0; }

/* 分组卡片 */
.psych-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}
.psych-group-card {
  background: var(--card, #fff);
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 14px;
  padding: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
  transition: box-shadow var(--dur-fast), transform var(--dur-fast), border-color var(--dur-fast);
}
.psych-group-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.psych-group-card__name { font-size: 15px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.psych-group-card__count { font-size: 12px; color: var(--text-3); }
.psych-group-card__arrow { color: var(--text-mute); }

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }
</style>