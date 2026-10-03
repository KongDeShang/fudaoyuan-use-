<template>
  <div class="psych-view">
    <div class="page-header">
      <h2 class="page-title">心理摸排</h2>
      <div class="header-actions">
        <el-radio-group v-model="viewMode" size="small" style="margin-right: 8px">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="period">按时间节点</el-radio-button>
        </el-radio-group>
        <el-tag v-if="!level1" size="small" effect="plain" style="margin-right: 8px">{{ granularity === 'week' ? '摸排周期：按周' : '摸排周期：按月' }}</el-tag>
        <el-select v-if="viewMode === 'class' && !level1" v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增摸排
        </el-button>
      </div>
    </div>

    <!-- 一级卡片：按班级视图=班级卡片；按时间节点视图=节点卡片 -->
    <template v-if="!level1">
      <div class="psych-period-bar">
        <span class="psych-period-bar__label">本期（{{ currentPeriodLabel }}）</span>
        <span class="psych-period-bar__done">已摸排 <b>{{ screenedCount }}</b> 人</span>
        <el-button link type="primary" @click="showPending = !showPending">
          待摸排 {{ pendingList.length }} 人
          <el-icon><ArrowDown v-if="!showPending" /><ArrowUp v-else /></el-icon>
        </el-button>
        <el-button link type="primary" @click="openAdd">＋ 补录本期摸排</el-button>
      </div>
      <div v-if="showPending && pendingList.length" class="psych-pending">
        <div class="psych-pending__tip">以下学生本期尚未摸排，点击卡片直接补录：</div>
        <div class="psych-student-grid">
          <div
            v-for="s in pendingList"
            :key="s.id"
            class="psych-student-card psych-student-card--pending"
            @click="addFor(s.name)"
          >
            <AvatarChip :name="s.name" />
            <span class="pending-badge">待摸排</span>
          </div>
        </div>
      </div>
      <div class="psych-groups">
        <div
          v-for="g in groups"
          :key="g.key"
          class="psych-group-card"
          @click="level1 = g.key"
        >
          <div class="psych-group-card__name">{{ g.label }}</div>
          <div class="psych-group-card__count">{{ g.count }} 人次</div>
          <div class="psych-group-card__arrow"><el-icon><ArrowRight /></el-icon></div>
        </div>
        <EmptyState v-if="!groups.length" icon="FirstAidKit" title="暂无心理摸排记录" description="点击右上角按钮新增摸排记录">
          <template #action><el-button type="primary" @click="openAdd">新增摸排</el-button></template>
        </EmptyState>
      </div>
    </template>

    <!-- 二级卡片：按班级视图=班内时间节点；按时间节点视图=节点下班级 -->
    <template v-else-if="!level2">
      <div class="sub-back">
        <el-button link @click="level1 = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ level1Title }}</span>
      </div>
      <div class="psych-groups">
        <div
          v-for="g in groups2"
          :key="g.key"
          class="psych-group-card"
          @click="level2 = g.key"
        >
          <div class="psych-group-card__name">{{ g.label }}</div>
          <div class="psych-group-card__count">{{ g.count }} 人次</div>
          <div class="psych-group-card__arrow"><el-icon><ArrowRight /></el-icon></div>
        </div>
        <EmptyState v-if="!groups2.length" icon="FirstAidKit" title="暂无摸排记录" description="该分组暂无心理摸排记录" />
      </div>
    </template>

    <!-- 学生列表 -->
    <template v-else-if="!studentFocus">
      <div class="sub-back">
        <el-button link @click="level2 = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ level2Title }}</span>
      </div>
      <div class="psych-student-grid">
        <div
          v-for="rec in studentList"
          :key="rec.id"
          class="psych-student-card"
          @click="openTimeline(rec)"
        >
          <AvatarChip :name="rec.studentName" />
          <span class="mood-badge" :class="`mood-badge--${rec.mood || '晴'}`">{{ moodEmoji(rec.mood) }} {{ rec.mood || '晴' }}</span>
          <StatusBadge :label="rec.riskLevel || '正常'" :variant="riskVariant(rec.riskLevel)" />
        </div>
        <EmptyState v-if="!studentList.length" icon="FirstAidKit" title="暂无摸排记录" description="该分组暂无学生摸排记录" />
      </div>
    </template>

    <!-- 学生状态时间线抽屉 -->
    <el-drawer v-model="drawerOpen" :title="timelineTitle" size="440px" destroy-on-close>
      <div v-if="studentTimeline.length" class="psych-tl-list">
        <div v-for="r in studentTimeline" :key="r.id" class="psych-tl-card">
          <div class="psych-tl-top">
            <span class="mood-badge" :class="`mood-badge--${r.mood || '晴'}`">{{ moodEmoji(r.mood) }} {{ r.mood || '晴' }}</span>
            <StatusBadge :label="r.riskLevel || '正常'" :variant="riskVariant(r.riskLevel)" />
            <span class="psych-tl-date">{{ r.date }}</span>
          </div>
          <div v-if="r.scale" class="psych-tl-scale">{{ r.scale }} · 得分：{{ r.score ?? '-' }}</div>
          <div v-else class="psych-tl-scale">心情晴雨表周摸排</div>
          <div v-if="r.assessment" class="psych-tl-notes">{{ r.assessment }}</div>
          <div v-if="r.intervention" class="psych-tl-notes">{{ r.intervention }}</div>
          <div class="psych-tl-actions">
            <el-button link size="small" @click="openEdit(r)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(r)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="FirstAidKit" title="暂无记录" description="该学生暂无心理摸排记录">
        <template #action><el-button type="primary" size="small" @click="openAdd">新增摸排</el-button></template>
      </EmptyState>
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑摸排' : '新增摸排'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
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

// 双视图 + 四级钻取；摸排周期为全局设置（设置页设置，按月/按周）
const viewMode = ref('class')
const granularity = computed(() => (store.settings.psychPeriod === 'week' ? 'week' : 'month'))
const level1 = ref('')
const level2 = ref('')
const drawerOpen = ref(false)
const studentFocus = ref(null)

// 本期摸排进度（按设置的周期）
const showPending = ref(false)
const currentPeriodKey = computed(() => {
  if (granularity.value === 'month') return today().slice(0, 7)
  const d = new Date()
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  return toDateStr(d)
})
const currentPeriodLabel = computed(() => periodLabel(currentPeriodKey.value, granularity.value))
const screenedNames = computed(() => {
  const set = new Set()
  for (const r of store.psych) {
    if (periodOf(r.date, granularity.value) === currentPeriodKey.value) set.add(r.studentName)
  }
  return set
})
const screenedCount = computed(() => screenedNames.value.size)
const pendingList = computed(() => store.students
  .filter(s => !screenedNames.value.has(s.name))
  .sort((a, b) => String(a.class || '').localeCompare(String(b.class || ''))))

function addFor(name) {
  editingId.value = null
  Object.assign(formData, {
    studentName: name, mood: '晴', scale: '', score: 0, riskLevel: '正常',
    date: today(), assessment: '', intervention: '', followUp: false, notes: ''
  })
  editorRef.value?.open()
}

watch(viewMode, () => { level1.value = ''; level2.value = ''; studentFocus.value = null })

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

// 一级卡片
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

const level1Title = computed(() => {
  if (!level1.value) return ''
  return viewMode.value === 'class'
    ? `${level1.value} · ${granularity.value === 'month' ? '按月' : '按周'}节点`
    : `${periodLabel(level1.value, granularity.value)} · 班级`
})

// 二级卡片
const groups2 = computed(() => {
  if (!level1.value) return []
  const map = {}
  if (viewMode.value === 'class') {
    for (const r of scopedRecords.value) {
      if ((classOf(r.studentName) || '未分班') !== level1.value) continue
      const k = periodOf(r.date, granularity.value)
      if (k) map[k] = (map[k] || 0) + 1
    }
    return Object.entries(map)
      .map(([key, count]) => ({ key, label: periodLabel(key, granularity.value), count }))
      .sort((a, b) => b.key.localeCompare(a.key))
  }
  for (const r of scopedRecords.value) {
    if (periodOf(r.date, granularity.value) !== level1.value) continue
    const k = classOf(r.studentName) || '未分班'
    map[k] = (map[k] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

const level2Title = computed(() => {
  if (!level1.value || !level2.value) return ''
  if (viewMode.value === 'class') {
    return `${level1.value} · ${periodLabel(level2.value, granularity.value)} · 学生摸排`
  }
  return `${periodLabel(level1.value, granularity.value)} · ${level2.value} · 学生摸排`
})

// 学生列表
const studentList = computed(() => {
  if (!level1.value || !level2.value) return []
  let list = scopedRecords.value
  if (viewMode.value === 'class') {
    list = list.filter(r => (classOf(r.studentName) || '未分班') === level1.value
      && periodOf(r.date, granularity.value) === level2.value)
  } else {
    list = list.filter(r => periodOf(r.date, granularity.value) === level1.value
      && (classOf(r.studentName) || '未分班') === level2.value)
  }
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// 学生时间线（抽屉）
const timelineTitle = computed(() => studentFocus.value ? `${studentFocus.value.name} · 心情晴雨表时间线` : '')
const studentTimeline = computed(() => {
  if (!studentFocus.value) return []
  return [...store.psych]
    .filter(r => r.studentName === studentFocus.value.name)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
})

function openTimeline(rec) {
  studentFocus.value = { id: rec.id, name: rec.studentName }
  drawerOpen.value = true
}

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

/* 本期摸排进度条 */
.psych-period-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  background: var(--card, #fff);
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 12px;
  padding: 10px 14px;
  margin-bottom: 12px;
  font-size: 13px;
  color: var(--text-2);
}
.psych-period-bar__label { font-weight: 600; color: var(--text-1); }
.psych-period-bar__done b { color: var(--accent, #3a7afe); font-size: 15px; }
.psych-pending { margin-bottom: 12px; }
.psych-pending__tip { font-size: 12px; color: var(--text-3); margin-bottom: 8px; }
.psych-student-card--pending { border-style: dashed; }
.pending-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  background: rgba(250,173,20,.14);
  color: #d48806;
  white-space: nowrap;
}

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

/* 学生卡片 */
.psych-student-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 12px;
}
.psych-student-card {
  background: var(--card, #fff);
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 14px;
  padding: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
  transition: box-shadow var(--dur-fast), transform var(--dur-fast), border-color var(--dur-fast);
}
.psych-student-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.psych-student-card__info { display: none; }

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

/* 学生时间线 */
.psych-tl-list { display: flex; flex-direction: column; gap: 10px; }
.psych-tl-card {
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 12px;
  padding: 12px 14px;
  background: var(--card, #fff);
}
.psych-tl-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.psych-tl-date { margin-left: auto; font-size: 12px; color: var(--text-mute); }
.psych-tl-scale { font-size: 13px; color: var(--text-2); margin-top: 6px; }
.psych-tl-notes { font-size: 12px; color: var(--text-3); margin-top: 3px; }
.psych-tl-actions { display: flex; gap: 4px; margin-top: 6px; }
</style>
