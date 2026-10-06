<template>
  <div class="warnhelp-view">
    <div class="page-header">
      <h2 class="page-title">学业预警</h2>
      <div class="header-actions">
        <el-select v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-select v-model="filterLevel" placeholder="预警等级" aria-label="预警等级" clearable size="small" style="width: 130px">
          <!-- 筛选的值必须是 levelLabel() 的返回值（下面的 scopedRecords 就是这么比的）。
               就地写两份字面量的代价：改名一处，筛选立刻"什么都筛不出来"，且不报错 -->
          <el-option v-for="l in WARN_LEVELS" :key="l" :label="l" :value="l" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增预警
        </el-button>
      </div>
    </div>

    <!-- 统计：与下面的班级卡片同口径（都读 scopedRecords），筛选一变就跟着变；
         生效中的条件由 StatScopeTag 写在脸上 -->
    <div class="warn-stats">
      <StatScopeTag :filters="scopeFilters" @clear="clearFilters" />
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
        <span class="warn-stat__label">{{ WARN_YELLOW }}</span>
      </div>
      <div class="warn-stat warn-stat--red">
        <span class="warn-stat__value">{{ redCount }}</span>
        <span class="warn-stat__label">{{ WARN_RED }}</span>
      </div>
    </div>

    <!-- 班级卡片 -->
    <div v-if="classGroups.length" class="warn-class-grid">
      <div v-for="g in classGroups" :key="g.className" class="warn-class-card" v-activate @click="openClass(g.className)">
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
          v-activate @click="openStudent(s.studentName)"
        >
          <AvatarChip :name="s.studentName" :gender="store.genderOf(s.studentName)" size="small" />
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
          <AvatarChip :name="studentDrawerName" :gender="store.genderOf(studentDrawerName)" size="small" />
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
            <div class="tl-card" :class="{ 'tl-card--red': levelLabel(r) === WARN_RED }">
              <div class="tl-card__head">
                <span class="tl-card__level" :class="{ 'is-red': levelLabel(r) === WARN_RED }">{{ levelLabel(r) }}</span>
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
import { today, TERM_OPTIONS } from '../utils/dates'
import { WARNHELP_STATUS, WARNHELP_TYPES, WARN_YELLOW, WARN_RED, WARN_LEVELS } from '../utils/constants/status'
import { warnLevelLabel } from '../utils/warnhelp'
import { useCrud } from '../utils/useCrud'
import { useGroupDrill } from '../utils/useGroupDrill'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import StatScopeTag from '../components/data-display/StatScopeTag.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const filterLevel = ref('')

/**
 * 等级判定统一走 utils/warnhelp.js 的 warnLevelLabel（一处定义）。
 * 这里保留一个同名壳，函数体内的推导已搬走 —— 工作总结、预警面板从此同源。
 */
function levelLabel(r) {
  return warnLevelLabel(r)
}

const { editorRef, editingId, formData, openAdd, openEdit, openAddFor, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'warnhelp',
  idPrefix: 'warn',
  touch: true,
  messages: { added: '预警已添加', updated: '预警已更新' },
  subject: '预警记录',
  describe: (r) => [r.studentName, r.warnType].filter(Boolean).join(' · '),
  defaults: () => ({
    studentName: '', semester: '', failCredits: '', warnType: '', course: '', date: today(), reason: '', measures: '', status: '预警中', notes: ''
  })
})

// 学期名只有一套出处：dates.js 的 TERM_OPTIONS（`第一/第二学期`）。
//
// 这里以前自己维护一份 `秋季/春季学期` 列表，于是同一个学期在**同一份数据里**
// 有两个名字：学业预警叫「2025-2026学年春季学期」，成绩叫「2025-2026学年第二
// 学期」，Timetable 兜底还叫「2025-2026学年」—— 三套命名并存。表单里
// 「学期」输入框的 placeholder 早就写着「如：2025-2026学年第一学期」，
// 也就是说页面上一半在教用户用一套、另一半自己用另一套。
//
// 顺带修掉陈旧：原列表停在 2025-2026 春季，而 dates.js 已覆盖到 2027。
// 代价：不再提供 2022-2023 / 2023-2024 两个学年（dates.js 覆盖范围之外，
// 学期推断算法本身也叫不出这两个名字）。旧记录里的值仍照常显示与保存。
const SEMESTER_OPTIONS = [...TERM_OPTIONS]
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'semester', label: '预警学期', type: 'select', options: SEMESTER_OPTIONS },
  // 学分是个阈值，不该是自由文本框：以前这里能填「10学分」「待定」，
  // 阈值判定就跟着变成 NaN。换 number 之后 min 0 把负数也挡在门外。
  // 旧记录里的「10学分」不会显示成空白 —— el-input-number 的 verifyValue
  // 内部就走 parseFloat，能读出 10（见 node_modules 里的 input-number 实现）。
  { key: 'failCredits', label: '不及格学分', type: 'number', min: 0, step: 0.5, placeholder: '一学期必修课不及格学分（≥5 黄色、≥10 红色）' },
  // 预警类型与课程：档案抽屉（recordEditorFields 的 warnhelp.warnType / course）
  // 和 AI 写入工具都能写，预警面板的文案也正是「学业预警中（成绩预警）」这一句，
  // 唯独栏目页原先没有这两个输入框 —— 页面上录的预警，类型永远是空的，
  // 面板上的括号里跟着空着，档案页的"课程"一行也永远是空的。
  // 选项取 constants/status.js 的 WARNHELP_TYPES，与抽屉同一份。
  { key: 'warnType', label: '预警类型', type: 'select', options: WARNHELP_TYPES },
  { key: 'course', label: '课程', type: 'input', placeholder: '触发预警的课程（可留空）' },
  { key: 'date', label: '预警日期', type: 'date' },
  { key: 'reason', label: '预警原因', type: 'textarea', rows: 2 },
  { key: 'measures', label: '帮扶措施', type: 'textarea', rows: 2 },
  // 状态选项从 constants/status.js 取：学生档案抽屉里的编辑框用同一份。
  // 抽屉那份原来漏了「已帮扶」—— 打开一条已帮扶记录再保存，状态就被静默改掉了，
  // 上面那三个统计里的「已帮扶」跟着少一个。
  { key: 'status', label: '状态', type: 'select', options: WARNHELP_STATUS },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

function statusVariant(s) {
  if (s === '已解除') return 'success'
  if (s === '已帮扶') return 'warning'
  return 'danger'
}

/**
 * 筛选落在**记录**上，然后下面所有东西（顶部五个数、班级卡片、卡片上的黄/红
 * 计数、班级抽屉）都从这一份取。
 *
 * 原先班级筛选是分组级的（在 `filterGroups` 里比 className），等级筛选是
 * 「挑出有该等级的班级」而不是"只看该等级的记录"，而顶上那五个数读的是
 * 未经筛选的 store.warnhelp —— 筛到「红色预警」，卡片只剩一半，
 * 「预警中 37」一动不动（审查 C6）。同一屏上两个口径，用户只能猜。
 * 现在统计与卡片同源，不可能对不上；等级筛选也就是它的字面意思了。
 */
const scopedRecords = computed(() => {
  let list = store.warnhelp || []
  if (filterClass.value) list = list.filter(w => store.classOf(w.studentName) === filterClass.value)
  if (filterLevel.value) list = list.filter(w => levelLabel(w) === filterLevel.value)
  return list
})

// 生效中的筛选项（给 StatScopeTag）：说明上面那几个数是按什么算的，点 ✕ 一次清空
const scopeFilters = computed(() => [
  { label: '班级', value: filterClass.value },
  { label: '等级', value: filterLevel.value }
])
function clearFilters() {
  filterClass.value = ''
  filterLevel.value = ''
}

// 顶部五个数：与卡片同一份 scopedRecords（原先各自 filter 未经筛选的 store.warnhelp）
const activeCount = computed(() => scopedRecords.value.filter(w => w.status === '预警中').length)
const helpedCount = computed(() => scopedRecords.value.filter(w => w.status === '已帮扶').length)
const resolvedCount = computed(() => scopedRecords.value.filter(w => w.status === '已解除').length)
const yellowCount = computed(() => scopedRecords.value.filter(w => levelLabel(w) === WARN_YELLOW).length)
const redCount = computed(() => scopedRecords.value.filter(w => levelLabel(w) === WARN_RED).length)

// 班级卡片 → 班级抽屉 → 学生抽屉：骨架在 useGroupDrill 里
const {
  classGroups, classDrawer, classDrawerName, classStudents, openClass,
  studentDrawer, studentDrawerName, studentRecords, openStudent
} = useGroupDrill(store, {
  collection: 'warnhelp',
  // 卡片与统计同源：筛选已经在 scopedRecords 里落到记录上了，
  // 分组这一层不再需要 filterGroups（原先那两条班级/等级判断就搬到了上面）
  source: () => scopedRecords.value,
  // 卡片右上角那个红点、以及两个黄/红计数条，原本是在分组循环里边遍历边加的；
  // 这里挪到分组已经建好之后按记录算，结果一致
  groupExtra: (records) => {
    const red = records.filter(r => levelLabel(r) === WARN_RED).length
    return { red, yellow: records.length - red }
  },
  studentExtra: (desc) => ({ lastLevel: levelLabel(desc[0]) })
  // classStudentsSource 保持默认：传了 source 之后，抽屉里那份名单取的是
  // scopedRecords 中属于该班的记录 —— 与 'group' 模式的结果相同
})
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
