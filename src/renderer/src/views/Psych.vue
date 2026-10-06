<template>
  <div class="psych-view">
    <div class="page-header">
      <h2 class="page-title">心理摸排</h2>
      <div class="header-actions">
        <el-radio-group v-model="ui.viewMode" size="small" style="margin-right: 8px">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="period">按时间节点</el-radio-button>
        </el-radio-group>
        <el-tag v-if="!ui.level1" size="small" effect="plain" style="margin-right: 8px">{{ granularity === 'week' ? '摸排周期：按周' : '摸排周期：按月' }}</el-tag>
        <!-- 班级筛选在两种视图下都生效（先按班级收窄、再按时间/班级分组），
             所以两种视图都得能看见它。原先只在「按班级」视图里画这个下拉，
             切到「按时间节点」后筛选仍在 `scopedRecords` 里生效却看不见了。 -->
        <el-select v-if="!ui.level1" v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增摸排
        </el-button>
      </div>
    </div>

    <!-- P9：心理摸排分析面板（默认折叠） -->
    <DataPanel
      title="心理摸排分析"
      :brief="panelBrief"
      :kpis="panelKpis"
      :bars="panelBars"
      bar-legend="班级摸排覆盖率：已摸排人数 / 班级总人数"
    />

    <!-- 一级卡片：按班级视图=班级卡片；按时间节点视图=节点卡片 -->
    <template v-if="!ui.level1">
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
            v-activate @click="openAddFor(s.name)"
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
          v-activate @click="ui.level1 = g.key"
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
    <template v-else-if="!ui.level2">
      <div class="sub-back">
        <el-button link @click="ui.level1 = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ level1Title }}</span>
        <ActiveFilterTag label="班级" :value="ui.level1 ? ui.filterClass : ''" @clear="ui.filterClass = ''" />
      </div>
      <div class="psych-groups">
        <div
          v-for="g in groups2"
          :key="g.key"
          class="psych-group-card"
          v-activate @click="ui.level2 = g.key"
        >
          <div class="psych-group-card__name">{{ g.label }}</div>
          <div class="psych-group-card__count">{{ g.count }} 人次</div>
          <div class="psych-group-card__arrow"><el-icon><ArrowRight /></el-icon></div>
        </div>
        <EmptyState v-if="!groups2.length" icon="FirstAidKit" title="暂无摸排记录" description="该分组暂无心理摸排记录" />
      </div>
    </template>

    <!-- 学生列表 -->
    <template v-else-if="!ui.studentFocus">
      <div class="sub-back">
        <el-button link @click="ui.level2 = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ level2Title }}</span>
        <ActiveFilterTag label="班级" :value="ui.filterClass" @clear="ui.filterClass = ''" />
      </div>
      <div class="psych-student-grid">
        <div
          v-for="rec in studentList"
          :key="rec.id"
          class="psych-student-card"
          v-activate @click="openTimeline(rec)"
        >
          <AvatarChip :name="rec.studentName" />
          <span class="mood-badge" :class="`mood-badge--${rec.mood || '晴'}`">{{ moodEmoji(rec.mood) }} {{ rec.mood || '晴' }}</span>
          <StatusBadge :label="psychLevelLabel(rec)" :variant="psychLevelVariant(rec)" />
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
            <StatusBadge :label="psychLevelLabel(r)" :variant="psychLevelVariant(r)" />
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
import { groupCount } from '../utils/group'
import { useViewState } from '../utils/useViewState'
import { today, toDateStr } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { psychLevelLabel, psychLevelVariant } from '../utils/psych'
import { PSYCH_RISK_LEVELS, PSYCH_MOODS } from '../utils/constants/status'
import { PSYCH_SCALES } from '../utils/constants/dict'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import ActiveFilterTag from '../components/data-display/ActiveFilterTag.vue'
import DataPanel from '../components/analysis/DataPanel.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

// 视图状态走共享存储（模块 B）：跨「按班级/按时间节点」双视图一致、切页回来不丢。
// 一律用 ui.xxx（reactive 属性），不要解构成普通变量。drawerOpen / showPending 是临时 UI 态，保持本地。
const ui = useViewState('psych', { viewMode: 'class', filterClass: '', level1: '', level2: '', studentFocus: null })

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openAddFor, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'psych',
  idPrefix: 'psych',
  subject: '心理记录',
  describe: (r) => r.studentName,
  defaults: () => ({
    studentName: '', mood: '晴', scale: '', score: 0, riskLevel: '正常',
    date: today(), assessment: '', intervention: '', followUp: false, relieved: false, notes: ''
  })
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'mood', label: '心情', type: 'select', options: PSYCH_MOODS },
  // 空串在最前：量表可以不填（摸排不一定带量表），留空是合法值，不是"没选"
  { key: 'scale', label: '量表', type: 'select', options: ['', ...PSYCH_SCALES] },
  { key: 'score', label: '得分', type: 'number' },
  { key: 'riskLevel', label: '风险等级', type: 'select', options: PSYCH_RISK_LEVELS },
  { key: 'date', label: '摸排日期', type: 'date' },
  { key: 'assessment', label: '评估', type: 'textarea', rows: 2, placeholder: '评估结果' },
  { key: 'intervention', label: '干预措施', type: 'textarea', rows: 2 },
  { key: 'followUp', label: '需跟进', type: 'switch' },
  // 「已缓解」原先只有档案抽屉里有，栏目页没有 —— 而全项目的危机口径都按它算
  // （utils/psych.js 的 isCrisis：relieved === true 就不再计入危机；档案页的
  // 心理标签也据此加"已缓解"）。页面录入的摸排因此永远无法标记缓解，
  // 一条已经稳定下来的高危记录会一直挂在危机人数里。
  { key: 'relieved', label: '已缓解', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 双视图 + 四级钻取；摸排周期为全局设置（设置页设置，按月/按周）
const granularity = computed(() => (store.settings.psychPeriod === 'week' ? 'week' : 'month'))
const drawerOpen = ref(false)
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

// ---- P9 分析面板 ----
const l1PsychCount = computed(() => (store.students || []).filter(s => (s.focusLevel === 'L1' || s.attention === 'L1') && (s.focusCategory === '心理' || s.category === '心理')).length)

const panelKpis = computed(() => [
  { label: '本期已摸排', value: screenedCount.value, hint: `${currentPeriodLabel.value}` },
  { label: '待摸排', value: pendingList.value.length, hint: '本期未填写晴雨表' },
  { label: 'L1 心理关注', value: l1PsychCount.value, hint: '重点学生（心理类）' }
])

const panelBars = computed(() => {
  const map = new Map()
  for (const s of store.students || []) {
    const cls = s.class || '未分班'
    if (!map.has(cls)) map.set(cls, { label: cls, total: 0, done: 0 })
    map.get(cls).total++
  }
  for (const r of store.psych || []) {
    const s = store.studentByName(r.studentName)
    const cls = s?.class || '未分班'
    if (map.has(cls)) map.get(cls).done++
  }
  return [...map.values()]
    .map(g => ({
      label: g.label,
      value: g.total ? Math.round(g.done / g.total * 100) : 0,
      valueText: `${g.done}/${g.total}`
    }))
    .sort((a, b) => (b.value || 0) - (a.value || 0))
    .slice(0, 12)
})

const panelBrief = computed(() => {
  const pct = store.students.length ? Math.round(screenedCount.value / store.students.length * 100) : 0
  return `本期摸排 ${screenedCount.value}/${store.students.length} 人（${pct}%）`
})
const pendingList = computed(() => store.students
  .filter(s => !screenedNames.value.has(s.name))
  .sort((a, b) => String(a.class || '').localeCompare(String(b.class || ''))))

// 预填新增统一走 useCrud 的 openAddFor（它按 defaults 重置、再覆盖姓名）。
// 原先这里手写了一份 Object.assign 副本，漏掉了 relieved —— 上一条编辑留下的
// 「已缓解」会残留到新记录上，而全项目按 relieved 排除危机，于是新摸排被静默
// 排除、首页危机人数少算。删掉副本，从根上不再有"漏一个字段"的机会。

// 切视图只重置「视角」（钻到哪一层），不动 filterClass：
// 班级筛选在两种视图下都成立（先收窄再分组），换了视图它还是有意义的条件，
// 清掉反而会让用户以为自己没筛过。它在下拉里一直看得见（见页头）。
watch(() => ui.viewMode, () => { ui.level1 = ''; ui.level2 = ''; ui.studentFocus = null })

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
  if (ui.filterClass) list = list.filter(p => store.classOf(p.studentName) === ui.filterClass)
  return list
})

// 一级卡片
const groups = computed(() => {
  const byClass = ui.viewMode === 'class'
  return groupCount(
    scopedRecords.value,
    byClass ? (r) => store.classOf(r.studentName) || '未分班' : (r) => periodOf(r.date, granularity.value),
    {
      labelOf: (key) => (byClass ? key : periodLabel(key, granularity.value)),
      // 按班级：班级名升序；按时间：节点从近到远
      sort: byClass
        ? (a, b) => String(a.label).localeCompare(String(b.label))
        : (a, b) => String(b.key).localeCompare(String(a.key)),
      // 没有日期的记录进不了任何时间节点
      skipEmptyKey: true
    }
  )
})

const level1Title = computed(() => {
  if (!ui.level1) return ''
  return ui.viewMode === 'class'
    ? `${ui.level1} · ${granularity.value === 'month' ? '按月' : '按周'}节点`
    : `${periodLabel(ui.level1, granularity.value)} · 班级`
})

// 二级卡片
const groups2 = computed(() => {
  if (!ui.level1) return []
  if (ui.viewMode === 'class') {
    // 选中的班级下，再按时间节点分
    const records = scopedRecords.value.filter(r => (store.classOf(r.studentName) || '未分班') === ui.level1)
    return groupCount(records, (r) => periodOf(r.date, granularity.value), {
      labelOf: (key) => periodLabel(key, granularity.value),
      sort: (a, b) => String(b.key).localeCompare(String(a.key)),
      skipEmptyKey: true
    })
  }
  // 选中的时间节点下，再按班级分
  const records = scopedRecords.value.filter(r => periodOf(r.date, granularity.value) === ui.level1)
  return groupCount(records, (r) => store.classOf(r.studentName) || '未分班')
})

const level2Title = computed(() => {
  if (!ui.level1 || !ui.level2) return ''
  if (ui.viewMode === 'class') {
    return `${ui.level1} · ${periodLabel(ui.level2, granularity.value)} · 学生摸排`
  }
  return `${periodLabel(ui.level1, granularity.value)} · ${ui.level2} · 学生摸排`
})

// 学生列表
const studentList = computed(() => {
  if (!ui.level1 || !ui.level2) return []
  let list = scopedRecords.value
  if (ui.viewMode === 'class') {
    list = list.filter(r => (store.classOf(r.studentName) || '未分班') === ui.level1
      && periodOf(r.date, granularity.value) === ui.level2)
  } else {
    list = list.filter(r => periodOf(r.date, granularity.value) === ui.level1
      && (store.classOf(r.studentName) || '未分班') === ui.level2)
  }
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// 学生时间线（抽屉）
const timelineTitle = computed(() => ui.studentFocus ? `${ui.studentFocus.name} · 心情晴雨表时间线` : '')
const studentTimeline = computed(() => {
  if (!ui.studentFocus) return []
  return [...store.psych]
    .filter(r => r.studentName === ui.studentFocus.name)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
})

function openTimeline(rec) {
  ui.studentFocus = { id: rec.id, name: rec.studentName }
  drawerOpen.value = true
}

// 心情晴雨表
const MOOD_MAP = { '晴': '😊', '多云': '😐', '阴': '😔', '雨': '😢' }
function moodEmoji(mood) { return MOOD_MAP[mood] || '😊' }

// 风险等级的文字与色档统一走 utils/psych.js（psychLevelLabel / psychLevelVariant）：
// 本页以前只读 rec.riskLevel，导入旧备份（写的是 level:'危机'）后每条都显示
// 「正常」，而首页 KPI 却算它危机 —— 两页互相打脸。判定已提到共用模块。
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
  border: 1px solid var(--line-2);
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
  border: 1px solid var(--line-2);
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
  border: 1px solid var(--line-2);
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
  border: 1px solid var(--line-2);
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
