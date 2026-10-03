<template>
  <div class="warnhelp-view">
    <div class="page-header">
      <h2 class="page-title">学业预警</h2>
      <div class="header-actions">
        <el-select v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-select v-model="filterLevel" placeholder="预警等级" aria-label="预警等级" clearable size="small" style="width: 130px">
          <el-option label="黄色预警" value="黄色预警" />
          <el-option label="红色预警" value="红色预警" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增预警
        </el-button>
      </div>
    </div>

    <!-- 统计 -->
    <div class="warn-stats">
      <div class="warn-stat warn-stat--active">
        <span class="warn-stat__value">{{ activeCount }}</span>
        <span class="warn-stat__label">预警中</span>
      </div>
      <div class="warn-stat warn-stat--helped">
        <span class="warn-stat__value">{{ helpedCount }}</span>
        <span class="warn-stat__label">已帮扶</span>
      </div>
      <div class="warn-stat warn-stat--resolved">
        <span class="warn-stat__value">{{ resolvedCount }}</span>
        <span class="warn-stat__label">已解除</span>
      </div>
      <div class="warn-stat warn-stat--yellow">
        <span class="warn-stat__value">{{ yellowCount }}</span>
        <span class="warn-stat__label">黄色预警</span>
      </div>
      <div class="warn-stat warn-stat--red">
        <span class="warn-stat__value">{{ redCount }}</span>
        <span class="warn-stat__label">红色预警</span>
      </div>
    </div>

    <!-- 班级卡片 -->
    <div v-if="classGroups.length" class="warn-class-grid">
      <div v-for="g in classGroups" :key="g.className" class="warn-class-card" @click="openClass(g.className)">
        <div class="warn-class-card__head">
          <span class="warn-class-card__name">{{ g.className }}</span>
          <span v-if="g.red" class="warn-class-card__red">红 {{ g.red }}</span>
        </div>
        <div class="warn-class-card__stats">
          <span class="warn-class-card__stat">预警 {{ g.records.length }} 人</span>
          <span v-if="g.yellow" class="warn-class-card__stat warn-class-card__stat--yellow">黄 {{ g.yellow }}</span>
          <span v-if="g.red" class="warn-class-card__stat warn-class-card__stat--red">红 {{ g.red }}</span>
        </div>
        <div class="warn-class-card__last">最近预警 {{ g.lastDate }}</div>
      </div>
    </div>
    <EmptyState v-else icon="Warning" title="暂无学业预警" description="点击上方按钮新增预警记录">
      <template #action><el-button type="primary" @click="openAdd">新增预警</el-button></template>
    </EmptyState>

    <!-- 班级抽屉：学生列表 -->
    <el-drawer v-model="classDrawer" :title="classDrawerName" size="420px">
      <div class="drawer-toolbar">
        <el-button type="primary" size="small" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增预警
        </el-button>
      </div>
      <div v-if="classStudents.length" class="warn-student-list">
        <div
          v-for="s in classStudents"
          :key="s.studentName"
          class="warn-student"
          @click="openStudent(s.studentName)"
        >
          <AvatarChip :name="s.studentName" :gender="genderOf(s.studentName)" size="small" />
          <div class="warn-student__info">
            <div class="warn-student__meta">预警 {{ s.count }} 次 · 最近 {{ s.lastLevel }} {{ s.lastDate }}</div>
          </div>
          <el-icon class="warn-student__arrow"><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-else icon="Warning" title="该班暂无预警" description="点击「新增预警」录入" />
    </el-drawer>

    <!-- 学生抽屉：预警时间线 -->
    <el-drawer v-model="studentDrawer" size="520px">
      <template #header>
        <div class="warn-drawer-head">
          <AvatarChip :name="studentDrawerName" :gender="genderOf(studentDrawerName)" size="small" />
          <div class="warn-drawer-head__info">
            <div class="warn-drawer-head__meta">共预警 {{ studentRecords.length }} 次</div>
          </div>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">
            <el-icon><Plus /></el-icon> 新增预警
          </el-button>
        </div>
      </template>
      <div v-if="studentRecords.length" class="warn-timeline">
        <el-timeline>
          <el-timeline-item
            v-for="r in studentRecords"
            :key="r.id"
            :timestamp="r.date"
            placement="top"
          >
            <div class="tl-card" :class="{ 'tl-card--red': levelLabel(r) === '红色预警' }">
              <div class="tl-card__head">
                <span class="tl-card__level" :class="{ 'is-red': levelLabel(r) === '红色预警' }">{{ levelLabel(r) }}</span>
                <span class="tl-card__semester">{{ r.semester || '未标注学期' }}</span>
                <StatusBadge :label="r.status || '预警中'" :variant="statusVariant(r.status)" />
              </div>
              <div class="tl-card__row">不及格学分：<b>{{ r.failCredits ?? '—' }}</b> 学分</div>
              <div v-if="r.reason" class="tl-card__reason">{{ r.reason }}</div>
              <div v-if="r.measures" class="tl-card__row">帮扶措施：{{ r.measures }}</div>
              <div v-if="r.notes" class="tl-card__row">备注：{{ r.notes }}</div>
              <div class="tl-card__actions">
                <el-button link size="small" @click="openEdit(r)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDelete(r)">删除</el-button>
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="Warning" title="该生暂无预警" description="点击「新增预警」录入" />
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑预警' : '新增预警'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function classOf(name) { return store.studentByName(name)?.class || '' }
function genderOf(name) { return store.studentByName(name)?.gender || '' }
const filterLevel = ref('')

/**
 * 等级由制度推导：黄色 = 一学期必修课不及格 5~10 学分；红色 = ≥10 学分。
 *
 * 旧实现用 `Number(r.failCredits)`，两个真实的坑：
 *   · 「10学分」这种带单位的写法 → NaN → 落进兜底判成**黄色**（该红的判黄了）；
 *   · 留空时 `'' != null` 为真 → `Number('')` = 0 → 也是黄色。
 * 两处都错，且都错成了"看起来合理"的黄色，没人会察觉。改用 parseFloat
 * 能读出「10学分」里的 10；读不出来的仍然算黄色，与旧行为一致。
 *
 * 兜底那行原来的 `r.level === '红'` 是**幽灵字段**：全项目没有任何地方
 * 写过 warnhelp 的 level，它恒为假，也就是兜底永远走 else。删掉它，
 * 直接返回黄色 —— 行为一模一样，只是不再假装读过什么。
 */
function levelLabel(r) {
  const c = parseFloat(r.failCredits)
  return !Number.isNaN(c) && c >= 10 ? '红色预警' : '黄色预警'
}

const { editorRef, editingId, formData, openAdd, openEdit, openAddFor, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'warnhelp',
  idPrefix: 'warn',
  touch: true,
  messages: { added: '预警已添加', updated: '预警已更新' },
  confirmText: () => '确定删除此预警记录吗？',
  defaults: () => ({
    studentName: '', semester: '', failCredits: '', date: today(), reason: '', measures: '', status: '预警中', notes: ''
  })
})

const SEMESTER_OPTIONS = [
  '2022-2023学年秋季学期', '2022-2023学年春季学期',
  '2023-2024学年秋季学期', '2023-2024学年春季学期',
  '2024-2025学年秋季学期', '2024-2025学年春季学期',
  '2025-2026学年秋季学期', '2025-2026学年春季学期'
]
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'semester', label: '预警学期', type: 'select', options: SEMESTER_OPTIONS },
  // 学分是个阈值，不该是自由文本框：以前这里能填「10学分」「待定」，
  // 阈值判定就跟着变成 NaN。换 number 之后 min 0 把负数也挡在门外。
  // 旧记录里的「10学分」不会显示成空白 —— el-input-number 的 verifyValue
  // 内部就走 parseFloat，能读出 10（见 node_modules 里的 input-number 实现）。
  { key: 'failCredits', label: '不及格学分', type: 'number', min: 0, step: 0.5, placeholder: '一学期必修课不及格学分（≥5 黄色、≥10 红色）' },
  { key: 'date', label: '预警日期', type: 'date' },
  { key: 'reason', label: '预警原因', type: 'textarea', rows: 2 },
  { key: 'measures', label: '帮扶措施', type: 'textarea', rows: 2 },
  { key: 'status', label: '状态', type: 'select', options: ['预警中', '已帮扶', '已解除'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

function statusVariant(s) {
  if (s === '已解除') return 'success'
  if (s === '已帮扶') return 'warning'
  return 'danger'
}

const activeCount = computed(() => store.warnhelp.filter(w => w.status === '预警中').length)
const helpedCount = computed(() => store.warnhelp.filter(w => w.status === '已帮扶').length)
const resolvedCount = computed(() => store.warnhelp.filter(w => w.status === '已解除').length)
const yellowCount = computed(() => store.warnhelp.filter(w => levelLabel(w) === '黄色预警').length)
const redCount = computed(() => store.warnhelp.filter(w => levelLabel(w) === '红色预警').length)

// 班级卡片
const classGroups = computed(() => {
  const map = new Map()
  store.warnhelp.forEach(r => {
    const c = classOf(r.studentName) || '未分班'
    if (!map.has(c)) map.set(c, { className: c, records: [], students: new Set(), yellow: 0, red: 0 })
    const g = map.get(c)
    g.records.push(r)
    if (r.studentName) g.students.add(r.studentName)
    if (levelLabel(r) === '红色预警') g.red++
    else g.yellow++
  })
  return [...map.values()]
    .map(g => ({
      ...g,
      students: [...g.students],
      lastDate: g.records.map(r => r.date).sort().at(-1) || ''
    }))
    .filter(g => {
      if (filterClass.value && g.className !== filterClass.value) return false
      if (filterLevel.value) {
        const rec = g.records
        return rec.some(r => levelLabel(r) === filterLevel.value)
      }
      return true
    })
    .sort((a, b) => String(b.lastDate).localeCompare(String(a.lastDate)))
})

// 班级抽屉：学生列表
const classDrawer = ref(false)
const classDrawerName = ref('')
const classStudents = computed(() => {
  if (!classDrawerName.value) return []
  const map = new Map()
  store.warnhelp
    .filter(r => (classOf(r.studentName) || '未分班') === classDrawerName.value)
    .forEach(r => {
      if (!map.has(r.studentName)) map.set(r.studentName, { studentName: r.studentName, records: [] })
      map.get(r.studentName).records.push(r)
    })
  return [...map.values()].map(s => {
    const sorted = [...s.records].sort((a, b) => String(b.date).localeCompare(String(a.date)))
    return { studentName: s.studentName, count: s.records.length, lastLevel: levelLabel(sorted[0]), lastDate: sorted[0].date }
  }).sort((a, b) => String(b.lastDate).localeCompare(String(a.lastDate)))
})
function openClass(className) {
  classDrawerName.value = className
  classDrawer.value = true
}

// 学生抽屉：预警时间线
const studentDrawer = ref(false)
const studentDrawerName = ref('')
const studentRecords = computed(() =>
  store.warnhelp
    .filter(r => r.studentName === studentDrawerName.value)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
)
function openStudent(name) {
  studentDrawerName.value = name
  studentDrawer.value = true
}
</script>

<style scoped>
.warnhelp-view { max-width: 1200px; margin: 0 auto; }
.warn-stats { display: flex; gap: 24px; margin-bottom: 16px; flex-wrap: wrap; }
.warn-stat { display: flex; align-items: baseline; gap: 6px; }
.warn-stat__value { font-size: 24px; font-weight: 700; }
.warn-stat__label { font-size: 13px; color: var(--text-3); }
.warn-stat--active .warn-stat__value { color: var(--danger-ink, #b33431); }
.warn-stat--helped .warn-stat__value { color: var(--warn-ink, #8a5d0a); }
.warn-stat--resolved .warn-stat__value { color: var(--success-ink, #0b7a51); }
.warn-stat--yellow .warn-stat__value { color: var(--warn-ink, #8a5d0a); }
.warn-stat--red .warn-stat__value { color: var(--danger-ink, #b33431); }

.warn-class-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px; }
.warn-class-card { padding: 16px; background: var(--card, #fff); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-lg, 12px); cursor: pointer; transition: all .15s; }
.warn-class-card:hover { transform: translateY(-2px); box-shadow: 0 6px 18px rgba(0,0,0,.07); border-color: var(--accent, #6B8AFF); }
.warn-class-card__head { display: flex; align-items: center; justify-content: space-between; }
.warn-class-card__name { font-size: 15px; font-weight: 700; color: var(--text-1); }
.warn-class-card__red { font-size: 12px; color: var(--danger-ink, #b33431); background: rgba(217, 48, 48, .08); padding: 2px 8px; border-radius: 999px; }
.warn-class-card__stats { display: flex; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
.warn-class-card__stat { font-size: 12px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 3px 10px; border-radius: 999px; }
.warn-class-card__stat--yellow { color: var(--warn-ink, #8a5d0a); }
.warn-class-card__stat--red { color: var(--danger-ink, #b33431); }
.warn-class-card__last { margin-top: 10px; font-size: 12px; color: var(--text-mute); }

.drawer-toolbar { margin-bottom: 12px; }
.warn-student-list { display: flex; flex-direction: column; gap: 8px; }
.warn-student { display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: var(--r-sm, 8px); cursor: pointer; transition: background var(--dur-fast); }
.warn-student:hover { background: var(--card-2, #fafafa); }
.warn-student__info { flex: 1; min-width: 0; }
.warn-student__meta { font-size: 13px; color: var(--text-2); }
.warn-student__arrow { color: var(--text-mute); }

.warn-drawer-head { display: flex; align-items: center; gap: 12px; width: 100%; padding-right: 8px; }
.warn-drawer-head__info { flex: 1; min-width: 0; }
.warn-drawer-head__meta { font-size: 14px; color: var(--text-2); }

.warn-timeline { padding: 4px 2px; }
.tl-card { background: var(--card-2, #f8f7f5); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-sm, 10px); padding: 10px 12px; }
.tl-card--red { border-color: rgba(217, 48, 48, .35); }
.tl-card__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-card__level { font-size: 14px; font-weight: 700; color: var(--warn-ink, #8a5d0a); }
.tl-card__level.is-red { color: var(--danger-ink, #b33431); }
.tl-card__semester { font-size: 12px; color: var(--text-3); }
.tl-card__row { font-size: 12px; color: var(--text-2); margin-top: 4px; }
.tl-card__reason { font-size: 13px; color: var(--text-1); margin-top: 6px; }
.tl-card__actions { margin-top: 8px; display: flex; gap: 4px; }
</style>
