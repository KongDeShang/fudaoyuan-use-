<template>
  <div class="finance-view">
    <div class="page-header">
      <h2 class="page-title">家庭困难</h2>
      <div class="header-actions">
        <el-select v-model="filterTerm" placeholder="学期" clearable size="small" style="width: 200px">
          <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-radio-group v-model="viewMode" size="small" @change="switchView">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="level">按评定等级</el-radio-button>
        </el-radio-group>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <!-- 分组卡片 -->
    <div v-if="!drillIn" class="finance-groups">
      <div
        v-for="g in groups"
        :key="g.key"
        class="finance-group-card"
        @click="drillIn = g.key"
      >
        <div class="finance-group-card__name">{{ g.label }}</div>
        <div class="finance-group-card__count">{{ g.count }} 条记录</div>
        <div class="finance-group-card__arrow">
          <el-icon><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-if="!groups.length" icon="Money" title="暂无家庭困难记录" description="点击右上角按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </div>

    <!-- 组内记录 -->
    <template v-else>
      <div class="sub-back">
        <el-button link @click="drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回{{ viewMode === 'class' ? '班级列表' : '等级列表' }}</el-button>
        <span class="sub-back__title">{{ drillTitle }}</span>
      </div>
      <el-card shadow="hover">
        <div v-if="activeRecords.length" class="finance-list">
          <div
            v-for="record in activeRecords"
            :key="record.id"
            class="finance-item"
            title="点击查看该学生资助时间线"
            @click="openTimeline(record.studentName)"
          >
            <div class="finance-item__chip">
              <AvatarChip :name="record.studentName" size="small" />
            </div>
            <div class="finance-item__info">
              <div class="finance-item__type">
                {{ record.type }} · {{ levelLabel(record) }}
                <span v-if="record.type === '贫困认定' && record.basis" class="finance-item__basis">（{{ record.basis }}）</span>
              </div>
            </div>
            <div v-if="record.amount" class="finance-item__amount">¥{{ record.amount.toLocaleString() }}</div>
            <StatusBadge :label="record.status || '已认定'" :variant="record.status === '已认定' ? 'success' : 'info'" />
            <div class="finance-item__date">
              {{ record.date }}
              <span v-if="termOf(record)" class="finance-item__term">{{ termOf(record) }}</span>
            </div>
            <div class="finance-item__actions" @click.stop>
              <el-button link size="small" @click="openEdit(record)">编辑</el-button>
              <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="Money" title="暂无记录" description="点击右上角按钮新增记录">
          <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
        </EmptyState>
      </el-card>
    </template>

    <!-- 学生资助时间线抽屉 -->
    <el-drawer v-model="timelineOpen" :title="timelineTitle" size="480px">
      <el-timeline v-if="timelineRecords.length">
        <el-timeline-item
          v-for="r in timelineRecords"
          :key="r.id"
          :timestamp="`${r.date} · ${termOf(r) || '未分学期'}`"
          placement="top"
        >
          <div class="finance-tl-card">
            <div class="finance-tl-top">
              <span class="finance-tl-type">{{ r.type }} · {{ levelLabel(r) }}</span>
              <StatusBadge :label="r.status || '已认定'" :variant="r.status === '已认定' ? 'success' : 'info'" />
            </div>
            <div v-if="r.type === '贫困认定' && r.basis" class="finance-tl-line">认定依据：{{ r.basis }}</div>
            <div v-if="r.amount" class="finance-tl-line">金额：¥{{ r.amount.toLocaleString() }}</div>
            <div v-if="r.reason" class="finance-tl-reason">{{ r.reason }}</div>
            <div v-if="r.notes" class="finance-tl-notes">{{ r.notes }}</div>
          </div>
        </el-timeline-item>
      </el-timeline>
      <EmptyState v-else icon="Money" title="暂无资助记录" description="该学生还没有家庭困难相关记录" />
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today, termOfDate, TERM_OPTIONS } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { FINANCE_TYPES, POVERTY_LEVEL_LABELS, POVERTY_BASIS, financeLevelOptions, financeStatusOptions } from '../utils/constants/school'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const viewMode = ref('class')
const drillIn = ref('') // 当前进入的组 key（班级名 或 等级组合键）
const filterTerm = ref('') // 学期筛选

// 切换视图时清空钻取状态，避免班级视图的 drillIn 残留到等级视图
function switchView() {
  drillIn.value = ''
}

function classOf(name) { return store.studentByName(name)?.class || '' }

// 记录所属学期：优先用记录自带 term，否则按日期自动推断
function termOf(record) {
  return record.term || termOfDate(record.date)
}
const termOptions = computed(() => {
  const set = new Set()
  for (const r of store.finance) {
    const t = termOf(r)
    if (t) set.add(t)
  }
  return [...set].sort((a, b) => a.localeCompare(b))
})
// 按学期过滤后的记录（分组与详情都基于它）
const scopedFinance = computed(() => {
  let list = store.finance
  if (filterTerm.value) list = list.filter(r => termOf(r) === filterTerm.value)
  return list
})

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'finance',
  idPrefix: 'fin',
  touch: true,
  messages: { added: '记录已添加', updated: '记录已更新' },
  confirmText: () => '确定删除此记录吗？',
  defaults: () => ({
    studentName: '', type: '贫困认定', level: '', basis: '', amount: 0, date: today(), term: '', reason: '', status: '已认定', notes: ''
  })
})

// level 的选项随 type 联动：贫困认定 → A等/B等/C等；助学金 → 国家励志/A/B/C 类助学金
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '类型', type: 'select', options: FINANCE_TYPES },
  { key: 'level', label: '等级/类别', type: 'select', options: (form) => financeLevelOptions(form.type) },
  { key: 'basis', label: '认定依据', type: 'select', options: POVERTY_BASIS },
  // min 0：以前录 -5000 也照收，学生档案的时间线会显示「¥-5,000」
  { key: 'amount', label: '金额', type: 'number', min: 0, step: 100 },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'term', label: '学期', type: 'select', options: TERM_OPTIONS, placeholder: '留空按日期自动推断' },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: (form) => financeStatusOptions(form.type) },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 等级展示：贫困认定显示「A等（特别困难）」等完整口径
function levelLabel(record) {
  if (record.type === '贫困认定' && record.level) {
    return POVERTY_LEVEL_LABELS[record.level] || record.level
  }
  return record.level || ''
}

// ===== 按班级分组 =====
const classGroups = computed(() => {
  const map = {}
  for (const r of scopedFinance.value) {
    const c = classOf(r.studentName) || '未分班'
    map[c] = (map[c] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

// ===== 按评定等级分组 =====
const levelGroups = computed(() => {
  const map = {}
  for (const r of scopedFinance.value) {
    const key = `${r.type || '其他'} · ${levelLabel(r) || '未定级'}`
    map[key] = (map[key] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

const groups = computed(() => viewMode.value === 'class' ? classGroups.value : levelGroups.value)

const activeRecords = computed(() => {
  if (!drillIn.value) return []
  return scopedFinance.value.filter(r => {
    const key = viewMode.value === 'class'
      ? classOf(r.studentName) || '未分班'
      : `${r.type || '其他'} · ${levelLabel(r) || '未定级'}`
    return key === drillIn.value
  })
})

const drillTitle = computed(() => {
  if (!drillIn.value) return ''
  return viewMode.value === 'class' ? `${drillIn.value} · 家庭困难记录` : `${drillIn.value} · 记录`
})

// ===== 学生资助时间线 =====
const timelineOpen = ref(false)
const timelineStudent = ref('')
function openTimeline(name) {
  timelineStudent.value = name
  timelineOpen.value = true
}
// 该学生全部资助记录（不受当前学期筛选影响），按日期升序
const timelineRecords = computed(() => {
  if (!timelineStudent.value) return []
  return store.finance
    .filter(r => r.studentName === timelineStudent.value)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
})
const timelineTitle = computed(() => {
  const s = timelineStudent.value ? store.studentByName(timelineStudent.value) : null
  if (!s) return timelineStudent.value || '资助时间线'
  return `${s.name} · ${s.class} · ${s.gender === '女' ? '女' : '男'} 资助时间线`
})
</script>

<style scoped>
.finance-view { max-width: 1200px; margin: 0 auto; }

.page-header {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 16px; flex-wrap: wrap; gap: 12px;
}
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }

/* 分组卡片 */
.finance-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}
.finance-group-card {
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
.finance-group-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.finance-group-card__name { font-size: 15px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.finance-group-card__count { font-size: 12px; color: var(--text-3); }
.finance-group-card__arrow { color: var(--text-mute); }

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* 记录列表 */
.finance-list { display: flex; flex-direction: column; gap: 8px; }
.finance-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); cursor: pointer; }
.finance-item:hover { background: var(--card-2, #fafafa); }
.finance-item__chip { pointer-events: none; }
.finance-item__info { flex: 1; min-width: 0; }
.finance-item__type { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.finance-item__basis { color: var(--text-mute); font-size: 12px; }
.finance-item__amount { font-size: 14px; font-weight: 700; color: var(--accent); }
.finance-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.finance-item__term { display: block; font-size: 11px; color: var(--text-3); margin-top: 2px; }
.finance-item__actions { display: flex; gap: 4px; }

/* 资助时间线 */
.finance-tl-card {
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--card, #fff);
}
.finance-tl-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.finance-tl-type { font-size: 14px; font-weight: 600; color: var(--text-1); }
.finance-tl-line { font-size: 13px; color: var(--text-2); margin-top: 6px; }
.finance-tl-reason { font-size: 12px; color: var(--text-mute); margin-top: 6px; line-height: 1.5; }
.finance-tl-notes { font-size: 12px; color: var(--text-3); margin-top: 4px; line-height: 1.5; }
</style>
