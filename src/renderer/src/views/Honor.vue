<template>
  <div class="honor-view">
    <div class="page-header">
      <h2 class="page-title">评优榜样</h2>
      <div class="header-actions">
        <el-select v-if="!drillIn" v-model="filterTerm" placeholder="学期" clearable size="small" style="width: 200px">
          <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-radio-group v-model="viewMode" size="small" @change="switchView">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="type">按荣誉奖项</el-radio-button>
        </el-radio-group>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增荣誉
        </el-button>
      </div>
    </div>

    <!-- 分组卡片 -->
    <div v-if="!drillIn" class="honor-groups">
      <div
        v-for="g in groups"
        :key="g.key"
        class="honor-group-card"
        @click="openGroup(g.key)"
      >
        <div class="honor-group-card__name">{{ g.label }}</div>
        <div class="honor-group-card__count">{{ g.count }} 人次</div>
        <div class="honor-group-card__arrow">
          <el-icon><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-if="!groups.length" icon="Trophy" title="暂无荣誉记录" description="点击右上角按钮新增荣誉">
        <template #action><el-button type="primary" @click="openAdd">新增荣誉</el-button></template>
      </EmptyState>
    </div>

    <!-- 组内记录 -->
    <template v-else>
      <div class="sub-back">
        <el-button link @click="drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回{{ viewMode === 'class' ? '班级列表' : '奖项列表' }}</el-button>
        <span class="sub-back__title">{{ drillTitle }}</span>
        <el-select v-model="detailTerm" placeholder="学期" clearable size="small" style="width: 200px; margin-left: auto">
          <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
        </el-select>
      </div>
      <el-card shadow="hover">
        <div v-if="activeRecords.length" class="honor-list">
          <div
            v-for="record in activeRecords"
            :key="record.id"
            class="honor-item"
            title="点击查看该学生荣誉时间线"
            @click="openTimeline(record.studentName)"
          >
            <AvatarChip :name="record.studentName" size="small" />
            <div class="honor-item__info">
              <div class="honor-item__title">{{ honorName(record) }}</div>
              <div v-if="honorTypeLine(record)" class="honor-item__type">{{ honorTypeLine(record) }}</div>
            </div>
            <div v-if="record.issuer" class="honor-item__issuer">颁发：{{ record.issuer }}</div>
            <StatusBadge :label="record.level || record.type" variant="success" />
            <div class="honor-item__date">
              {{ record.date }}
              <span v-if="termOf(record)" class="honor-item__term">{{ termOf(record) }}</span>
            </div>
            <div class="honor-item__actions" @click.stop>
              <el-button link size="small" @click="openEdit(record)">编辑</el-button>
              <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="Trophy" title="暂无记录" description="点击上方按钮新增荣誉">
          <template #action><el-button type="primary" @click="openAdd">新增荣誉</el-button></template>
        </EmptyState>
      </el-card>
    </template>

    <!-- 学生荣誉时间线抽屉 -->
    <el-drawer v-model="timelineOpen" :title="timelineTitle" size="480px">
      <el-timeline v-if="timelineRecords.length">
        <el-timeline-item
          v-for="r in timelineRecords"
          :key="r.id"
          :timestamp="`${r.date} · ${termOf(r) || '未分学期'}`"
          placement="top"
        >
          <div class="honor-tl-card">
            <div class="honor-tl-top">
              <span class="honor-tl-title">{{ honorName(r) }}</span>
              <StatusBadge :label="r.level || r.type" variant="success" />
            </div>
            <div v-if="honorTypeLine(r)" class="honor-tl-line">{{ honorTypeLine(r) }}</div>
            <div v-if="r.issuer" class="honor-tl-line">颁发单位：{{ r.issuer }}</div>
            <div v-if="r.notes" class="honor-tl-notes">{{ r.notes }}</div>
          </div>
        </el-timeline-item>
      </el-timeline>
      <EmptyState v-else icon="Trophy" title="暂无荣誉记录" description="该学生还没有评优获奖记录" />
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑荣誉' : '新增荣誉'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today, termOfDate, TERM_OPTIONS } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { HONOR_TYPES, SINGLE_SCHOLARSHIP_TYPES, honorLevelOptions } from '../utils/constants/school'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const viewMode = ref('class')
const drillIn = ref('')
const filterTerm = ref('') // 分组页学期筛选
const detailTerm = ref('') // 组内详情学期筛选

function classOf(name) { return store.studentByName(name)?.class || '' }

// 荣誉奖项展示名：单项奖学金显示子类（如精神文明奖学金），其余用 title 或 type
function honorName(record) {
  if (record.type === '单项奖学金') return record.subtype || '单项奖学金'
  return record.title || record.type
}
// 类型行：仅当类型与奖项名不同（如单项奖学金）时显示"类型 · 级别"，避免与奖项名重复
function honorTypeLine(record) {
  if (record.type === '单项奖学金') {
    return record.level ? `单项奖学金 · ${record.level}` : '单项奖学金'
  }
  const name = record.title || record.type
  if (name === record.type) return ''
  return record.level ? `${record.type} · ${record.level}` : record.type
}

// 记录所属学期：优先用记录自带 term，否则按日期自动推断
function termOf(record) {
  return record.term || termOfDate(record.date)
}
const termOptions = computed(() => {
  const set = new Set()
  for (const r of store.honor) {
    const t = termOf(r)
    if (t) set.add(t)
  }
  return [...set].sort((a, b) => a.localeCompare(b))
})
const scopedHonor = computed(() => {
  let list = store.honor
  if (filterTerm.value) list = list.filter(r => termOf(r) === filterTerm.value)
  return list
})

// 切换视图时清空钻取状态
function switchView() {
  drillIn.value = ''
  detailTerm.value = ''
}

function openGroup(key) {
  drillIn.value = key
  detailTerm.value = ''
}

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'honor',
  idPrefix: 'honor',
  touch: true,
  messages: { added: '荣誉已添加', updated: '荣誉已更新' },
  confirmText: (record) => `确定删除 ${store.studentLabel(record.studentName)} 的「${record.title || record.subtype || record.type}」吗？`,
  defaults: {
    studentName: '', title: '', type: '优秀团员', subtype: '', level: '', date: today(), term: '', issuer: '', notes: ''
  }
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '荣誉类型', type: 'select', options: HONOR_TYPES },
  { key: 'subtype', label: '单项类别', type: 'select', options: (form) => form.type === '单项奖学金' ? SINGLE_SCHOLARSHIP_TYPES : [] },
  { key: 'level', label: '级别', type: 'select', options: (form) => honorLevelOptions(form.type) },
  { key: 'title', label: '荣誉名称', type: 'input', placeholder: '如：国家奖学金 / 精神文明奖学金' },
  { key: 'date', label: '获奖日期', type: 'date' },
  { key: 'term', label: '学期', type: 'select', options: TERM_OPTIONS, placeholder: '留空按日期自动推断' },
  { key: 'issuer', label: '颁发单位', type: 'input', placeholder: '颁发单位' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// ===== 按班级分组 =====
const classGroups = computed(() => {
  const map = {}
  for (const r of scopedHonor.value) {
    const c = classOf(r.studentName) || '未分班'
    map[c] = (map[c] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

// ===== 按荣誉奖项分组（单项奖学金按子类展开） =====
const typeGroups = computed(() => {
  const map = {}
  for (const r of scopedHonor.value) {
    const key = r.type === '单项奖学金' ? (r.subtype || '单项奖学金') : (r.type || '其他')
    map[key] = (map[key] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

const groups = computed(() => viewMode.value === 'class' ? classGroups.value : typeGroups.value)

const activeRecords = computed(() => {
  if (!drillIn.value) return []
  let list = scopedHonor.value.filter(r => {
    const key = viewMode.value === 'class' ? (classOf(r.studentName) || '未分班') : (r.type === '单项奖学金' ? (r.subtype || '单项奖学金') : (r.type || '其他'))
    return key === drillIn.value
  })
  if (detailTerm.value) list = list.filter(r => termOf(r) === detailTerm.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

const drillTitle = computed(() => {
  if (!drillIn.value) return ''
  return viewMode.value === 'class' ? `${drillIn.value} · 荣誉记录` : `${drillIn.value} · 获奖记录`
})

// ===== 学生荣誉时间线 =====
const timelineOpen = ref(false)
const timelineStudent = ref('')
function openTimeline(name) {
  timelineStudent.value = name
  timelineOpen.value = true
}
// 该学生全部荣誉记录（不受筛选影响），按日期升序
const timelineRecords = computed(() => {
  if (!timelineStudent.value) return []
  return store.honor
    .filter(r => r.studentName === timelineStudent.value)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
})
const timelineTitle = computed(() => {
  const s = timelineStudent.value ? store.studentByName(timelineStudent.value) : null
  if (!s) return timelineStudent.value || '荣誉时间线'
  return `${s.name} · ${s.class} · ${s.gender === '女' ? '女' : '男'} 荣誉时间线`
})
</script>

<style scoped>
.honor-view { max-width: 1200px; margin: 0 auto; }

.page-header {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 16px; flex-wrap: wrap; gap: 12px;
}
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }

/* 分组卡片 */
.honor-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}
.honor-group-card {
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
.honor-group-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.honor-group-card__name { font-size: 15px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.honor-group-card__count { font-size: 12px; color: var(--text-3); }
.honor-group-card__arrow { color: var(--text-mute); }

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* 记录列表 */
.honor-list { display: flex; flex-direction: column; gap: 8px; }
.honor-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); cursor: pointer; }
.honor-item:hover { background: var(--card-2, #fafafa); }
.honor-item__info { flex: 1; min-width: 0; }
.honor-item__title { font-size: 14px; font-weight: 600; color: var(--text-1); }
.honor-item__type { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.honor-item__issuer { font-size: 12px; color: var(--text-mute); min-width: 120px; }
.honor-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.honor-item__term { display: block; font-size: 11px; color: var(--text-3); margin-top: 2px; }
.honor-item__actions { display: flex; gap: 4px; }

/* 荣誉时间线 */
.honor-tl-card {
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--card, #fff);
}
.honor-tl-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.honor-tl-title { font-size: 14px; font-weight: 600; color: var(--text-1); }
.honor-tl-line { font-size: 13px; color: var(--text-2); margin-top: 6px; }
.honor-tl-notes { font-size: 12px; color: var(--text-3); margin-top: 4px; line-height: 1.5; }
</style>
