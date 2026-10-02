<template>
  <div class="comp-view">
    <div class="page-header">
      <h2 class="page-title">科创竞赛</h2>
      <div class="header-actions">
        <el-radio-group v-model="viewTab" size="small" @change="switchTab">
          <el-radio-button value="competitions">赛事</el-radio-button>
          <el-radio-button value="awards">获奖</el-radio-button>
          <el-radio-button value="works">成果</el-radio-button>
        </el-radio-group>
        <el-button type="primary" @click="viewTab === 'competitions' ? openAddComp() : viewTab === 'awards' ? openAddAward() : openAddWork()">
          <el-icon><Plus /></el-icon> {{ viewTab === 'competitions' ? '新增赛事' : viewTab === 'awards' ? '新增获奖' : '新增成果' }}
        </el-button>
      </div>
    </div>

    <!-- 赛事列表 -->
    <el-card v-if="viewTab === 'competitions'" shadow="hover">
      <div v-if="store.comp.length" class="comp-list">
        <div v-for="record in sortedComps" :key="record.id" class="comp-item">
          <div class="comp-item__info">
            <div class="comp-item__name">
              {{ record.name }}
              <span v-if="record.compClass" class="comp-class-tag">{{ record.compClass }}</span>
            </div>
            <div class="comp-item__meta">{{ record.level }} · {{ record.organizer || '未指定' }}</div>
            <div v-if="record.date" class="comp-item__date">{{ record.date }}</div>
          </div>
          <StatusBadge :label="record.status || '进行中'" :variant="record.status === '已结束' ? 'info' : 'warning'" />
          <div class="comp-item__actions">
            <el-button link size="small" @click="openEditComp(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDeleteComp(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Medal" title="暂无赛事" description="点击上方按钮新增赛事">
        <template #action><el-button type="primary" @click="openAddComp">新增赛事</el-button></template>
      </EmptyState>
    </el-card>

    <!-- 获奖：双视图卡片 -->
    <template v-else-if="viewTab === 'awards'">
      <div class="award-toolbar">
        <el-select v-if="!drillIn" v-model="filterTerm" placeholder="学期" clearable size="small" style="width: 200px">
          <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-radio-group v-model="viewMode" size="small" @change="switchView">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="comp">按赛事</el-radio-button>
        </el-radio-group>
      </div>

      <!-- 分组卡片 -->
      <div v-if="!drillIn" class="comp-groups">
        <div
          v-for="g in groups"
          :key="g.key"
          class="comp-group-card"
          @click="openGroup(g.key)"
        >
          <div class="comp-group-card__name">{{ g.label }}</div>
          <div class="comp-group-card__count">{{ g.count }} 人次</div>
          <div class="comp-group-card__arrow">
            <el-icon><ArrowRight /></el-icon>
          </div>
        </div>
        <EmptyState v-if="!groups.length" icon="Trophy" title="暂无获奖记录" description="点击右上角按钮新增获奖">
          <template #action><el-button type="primary" @click="openAddAward">新增获奖</el-button></template>
        </EmptyState>
      </div>

      <!-- 组内记录 -->
      <template v-else>
        <div class="sub-back">
          <el-button link @click="drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回{{ viewMode === 'class' ? '班级列表' : '赛事列表' }}</el-button>
          <span class="sub-back__title">{{ drillTitle }}</span>
          <el-select v-model="detailTerm" placeholder="学期" clearable size="small" style="width: 200px; margin-left: auto">
            <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
          </el-select>
        </div>
        <el-card shadow="hover">
          <div v-if="activeRecords.length" class="comp-list">
            <div
              v-for="record in activeRecords"
              :key="record.id"
              class="comp-item"
              title="点击查看该学生获奖与成果时间线"
              @click="openTimeline(record.studentName)"
            >
              <AvatarChip :name="record.studentName" size="small" />
              <span v-if="record.authorOrder" class="author-tag">{{ record.authorOrder }}</span>
              <div class="comp-item__info">
                <div class="comp-item__name">
                  {{ record.compName }}
                  <span v-if="compClassOf(record.compName)" class="comp-class-tag">{{ compClassOf(record.compName) }}</span>
                </div>
                <div class="comp-item__meta">{{ awardLabel(record) }}</div>
              </div>
              <div class="comp-item__date">
                {{ record.date }}
                <span v-if="termOf(record)" class="comp-item__term">{{ termOf(record) }}</span>
              </div>
              <div class="comp-item__actions" @click.stop>
                <el-button link size="small" @click="openEditAward(record)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDeleteAward(record)">删除</el-button>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="Trophy" title="暂无记录" description="点击上方按钮新增获奖">
            <template #action><el-button type="primary" @click="openAddAward">新增获奖</el-button></template>
          </EmptyState>
        </el-card>
      </template>
    </template>

    <!-- 成果：双视图卡片（按班级 / 按成果类型） -->
    <template v-else>
      <div class="award-toolbar">
        <el-select v-if="!worksDrillIn" v-model="worksFilterTerm" placeholder="学期" clearable size="small" style="width: 200px">
          <el-option v-for="t in worksTermOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-radio-group v-model="worksViewMode" size="small" @change="switchWorksView">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="type">按成果类型</el-radio-button>
        </el-radio-group>
      </div>

      <!-- 分组卡片 -->
      <div v-if="!worksDrillIn" class="comp-groups">
        <div
          v-for="g in worksGroups"
          :key="g.key"
          class="comp-group-card"
          @click="openWorksGroup(g.key)"
        >
          <div class="comp-group-card__name">{{ g.label }}</div>
          <div class="comp-group-card__count">{{ g.count }} 人次</div>
          <div class="comp-group-card__arrow">
            <el-icon><ArrowRight /></el-icon>
          </div>
        </div>
        <EmptyState v-if="!worksGroups.length" icon="Document" title="暂无科创成果" description="点击右上角按钮新增成果">
          <template #action><el-button type="primary" @click="openAddWork">新增成果</el-button></template>
        </EmptyState>
      </div>

      <!-- 组内记录 -->
      <template v-else>
        <div class="sub-back">
          <el-button link @click="worksDrillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回{{ worksViewMode === 'class' ? '班级列表' : '类型列表' }}</el-button>
          <span class="sub-back__title">{{ worksDrillTitle }}</span>
          <el-select v-model="worksDetailTerm" placeholder="学期" clearable size="small" style="width: 200px; margin-left: auto">
            <el-option v-for="t in worksTermOptions" :key="t" :label="t" :value="t" />
          </el-select>
        </div>
        <el-card shadow="hover">
          <div v-if="activeWorks.length" class="comp-list">
            <div
              v-for="record in activeWorks"
              :key="record.id"
              class="comp-item"
              title="点击查看该学生获奖与成果时间线"
              @click="openTimeline(record.studentName)"
            >
              <AvatarChip :name="record.studentName" size="small" />
              <div class="comp-item__info">
                <div class="comp-item__name">{{ record.title }}</div>
                <div class="comp-item__meta">{{ workLabel(record) }}</div>
              </div>
              <div class="comp-item__date">
                {{ record.date }}
                <span v-if="worksTermOf(record)" class="comp-item__term">{{ worksTermOf(record) }}</span>
              </div>
              <div class="comp-item__actions" @click.stop>
                <el-button link size="small" @click="openEditWork(record)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDeleteWork(record)">删除</el-button>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="Document" title="暂无记录" description="点击上方按钮新增成果">
            <template #action><el-button type="primary" @click="openAddWork">新增成果</el-button></template>
          </EmptyState>
        </el-card>
      </template>
    </template>

    <!-- 学生获奖与成果时间线抽屉 -->
    <el-drawer v-model="timelineOpen" :title="timelineTitle" size="480px">
      <el-timeline v-if="timelineRecords.length">
        <el-timeline-item
          v-for="r in timelineRecords"
          :key="r.id"
          :timestamp="`${r.date} · ${r.term || '未分学期'}`"
          placement="top"
        >
          <div class="honor-tl-card">
            <div class="honor-tl-top">
              <span class="honor-tl-title">
                {{ r.title }}
                <span v-if="r.kind === '竞赛获奖' && compClassOf(r.title)" class="comp-class-tag">{{ compClassOf(r.title) }}</span>
              </span>
              <StatusBadge :label="r.kind" :variant="r.kind === '竞赛获奖' ? 'success' : 'info'" />
            </div>
            <div class="honor-tl-line">{{ r.detail }}</div>
            <div v-if="r.notes" class="honor-tl-notes">{{ r.notes }}</div>
          </div>
        </el-timeline-item>
      </el-timeline>
      <EmptyState v-else icon="Trophy" title="暂无获奖或成果记录" description="该学生还没有科创获奖或成果记录" />
    </el-drawer>

    <EditorModal ref="compEditorRef" :title="editingCompId ? '编辑赛事' : '新增赛事'" :fields="compFormFields" :model-value="compFormData" @submit="onCompSubmit" />
    <EditorModal ref="awardEditorRef" :title="editingAwardId ? '编辑获奖' : '新增获奖'" :fields="awardFormFields" :model-value="awardFormData" @submit="onAwardSubmit" />
    <EditorModal ref="workEditorRef" :title="editingWorkId ? '编辑成果' : '新增成果'" :fields="workFormFields" :model-value="workFormData" @submit="onWorkSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today, termOfDate, TERM_OPTIONS } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
function classOf(name) { return store.studentByName(name)?.class || '' }
function compClassOf(compName) {
  const c = store.comp.find(x => x.name === compName)
  return c?.compClass || ''
}
const viewTab = ref('competitions')

// 获奖双视图
const viewMode = ref('class')
const drillIn = ref('')
const filterTerm = ref('')
const detailTerm = ref('')

// 成果双视图
const worksViewMode = ref('class')
const worksDrillIn = ref('')
const worksFilterTerm = ref('')
const worksDetailTerm = ref('')

function switchTab() {
  viewMode.value = 'class'
  drillIn.value = ''
  filterTerm.value = ''
  detailTerm.value = ''
  worksViewMode.value = 'class'
  worksDrillIn.value = ''
  worksFilterTerm.value = ''
  worksDetailTerm.value = ''
  timelineOpen.value = false
}
function switchView() {
  drillIn.value = ''
  detailTerm.value = ''
}
function switchWorksView() {
  worksDrillIn.value = ''
  worksDetailTerm.value = ''
}
function openGroup(key) {
  drillIn.value = key
  detailTerm.value = ''
}
function openWorksGroup(key) {
  worksDrillIn.value = key
  worksDetailTerm.value = ''
}

// 记录所属学期
function termOf(record) {
  return record.term || termOfDate(record.date)
}
const termOptions = computed(() => {
  const set = new Set()
  for (const r of store.comp_awards) {
    const t = termOf(r)
    if (t) set.add(t)
  }
  return [...set].sort((a, b) => a.localeCompare(b))
})
const scopedAwards = computed(() => {
  let list = store.comp_awards
  if (filterTerm.value) list = list.filter(r => termOf(r) === filterTerm.value)
  return list
})

// 奖项展示：国家级 · 一等奖
function awardLabel(record) {
  return [record.awardLevel, record.awardGrade].filter(Boolean).join(' · ')
}

// 一个页面两个实体，用解构重命名把两套 CRUD 分开
const {
  editorRef: compEditorRef, editingId: editingCompId, formData: compFormData,
  openAdd: openAddComp, openEdit: openEditComp, onSubmit: onCompSubmit, confirmDelete: confirmDeleteComp
} = useCrud(store, {
  collection: 'comp',
  idPrefix: 'comp',
  messages: { added: '赛事已添加', updated: '赛事已更新' },
  confirmText: () => '确定删除此赛事吗？',
  defaults: { name: '', compClass: '', level: '校级', organizer: '', date: '', status: '进行中', notes: '' }
})

const {
  editorRef: awardEditorRef, editingId: editingAwardId, formData: awardFormData,
  openAdd: openAddAward, openEdit: openEditAward, onSubmit: onAwardSubmit, confirmDelete: confirmDeleteAward
} = useCrud(store, {
  collection: 'comp_awards',
  idPrefix: 'caw',
  messages: { added: '获奖已添加', updated: '获奖已更新' },
  confirmText: () => '确定删除此获奖记录吗？',
  defaults: { studentName: '', authorOrder: '', compName: '', awardLevel: '校级', awardGrade: '', date: today(), term: '', notes: '' }
})

const COMP_LEVELS = ['国家级', '省级', '校级']
const COMP_GRADES = ['一等奖', '二等奖', '三等奖']
const COMP_CLASSES = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3']
const AUTHOR_ORDERS = ['第一作者', '第二作者', '第三作者', '第四作者', '第五作者', '其他']
const WORK_TYPES = ['论文', '发明专利', '实用新型专利', '软著']

const compFormFields = [
  { key: 'name', label: '赛事名称', type: 'input', placeholder: '赛事名称' },
  { key: 'compClass', label: '竞赛类别', type: 'select', options: COMP_CLASSES, placeholder: '如 A1、B2、C3' },
  { key: 'level', label: '级别', type: 'select', options: COMP_LEVELS },
  { key: 'organizer', label: '主办方', type: 'input', placeholder: '主办单位' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'status', label: '状态', type: 'select', options: ['进行中', '已结束', '已取消'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const awardFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'authorOrder', label: '作者次序', type: 'select', options: AUTHOR_ORDERS },
  { key: 'compName', label: '赛事', type: 'input', placeholder: '赛事名称' },
  { key: 'awardLevel', label: '获奖级别', type: 'select', options: COMP_LEVELS },
  { key: 'awardGrade', label: '获奖等级', type: 'select', options: COMP_GRADES },
  { key: 'date', label: '获奖日期', type: 'date' },
  { key: 'term', label: '学期', type: 'select', options: TERM_OPTIONS, placeholder: '留空按日期自动推断' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 成果 CRUD
const {
  editorRef: workEditorRef, editingId: editingWorkId, formData: workFormData,
  openAdd: openAddWork, openEdit: openEditWork, onSubmit: onWorkSubmit, confirmDelete: confirmDeleteWork
} = useCrud(store, {
  collection: 'comp_works',
  idPrefix: 'cwk',
  messages: { added: '成果已添加', updated: '成果已更新' },
  confirmText: () => '确定删除此成果记录吗？',
  defaults: { studentName: '', type: '论文', title: '', level: '校级', date: today(), term: '', notes: '' }
})

const workFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'type', label: '成果类型', type: 'select', options: WORK_TYPES },
  { key: 'title', label: '成果名称', type: 'input', placeholder: '论文/专利/软著名称' },
  { key: 'level', label: '级别', type: 'select', options: COMP_LEVELS, hidden: (form) => form.type === '论文' },
  { key: 'date', label: '成果日期', type: 'date' },
  { key: 'term', label: '学期', type: 'select', options: TERM_OPTIONS, placeholder: '留空按日期自动推断' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2, placeholder: '论文可填写分区（如 SCI 一区、中文核心），其余填写备注' }
]

const sortedComps = computed(() => {
  let list = [...store.comp]
  if (filterClass.value) list = list.filter(c => classOf(c.studentName) === filterClass.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// ===== 获奖按班级分组 =====
const classGroups = computed(() => {
  const map = {}
  for (const r of scopedAwards.value) {
    const c = classOf(r.studentName) || '未分班'
    map[c] = (map[c] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

// ===== 获奖按赛事分组 =====
const compGroups = computed(() => {
  const map = {}
  for (const r of scopedAwards.value) {
    const key = r.compName || '未注明赛事'
    map[key] = (map[key] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

const groups = computed(() => viewMode.value === 'class' ? classGroups.value : compGroups.value)

const activeRecords = computed(() => {
  if (!drillIn.value) return []
  let list = scopedAwards.value.filter(r => {
    const key = viewMode.value === 'class' ? (classOf(r.studentName) || '未分班') : (r.compName || '未注明赛事')
    return key === drillIn.value
  })
  if (detailTerm.value) list = list.filter(r => termOf(r) === detailTerm.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

const drillTitle = computed(() => {
  if (!drillIn.value) return ''
  return viewMode.value === 'class' ? `${drillIn.value} · 获奖记录` : `${drillIn.value} · 获奖名单`
})

// ===== 成果：学期推断与分组 =====
function worksTermOf(record) {
  return record.term || termOfDate(record.date)
}
const worksTermOptions = computed(() => {
  const set = new Set()
  for (const r of store.comp_works) {
    const t = worksTermOf(r)
    if (t) set.add(t)
  }
  return [...set].sort((a, b) => a.localeCompare(b))
})
const scopedWorks = computed(() => {
  let list = store.comp_works
  if (worksFilterTerm.value) list = list.filter(r => worksTermOf(r) === worksFilterTerm.value)
  return list
})
const worksClassGroups = computed(() => {
  const map = {}
  for (const r of scopedWorks.value) {
    const c = classOf(r.studentName) || '未分班'
    map[c] = (map[c] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})
const worksTypeGroups = computed(() => {
  const map = {}
  for (const r of scopedWorks.value) {
    const key = r.type || '未分类'
    map[key] = (map[key] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})
const worksGroups = computed(() => worksViewMode.value === 'class' ? worksClassGroups.value : worksTypeGroups.value)
const activeWorks = computed(() => {
  if (!worksDrillIn.value) return []
  let list = scopedWorks.value.filter(r => {
    const key = worksViewMode.value === 'class' ? (classOf(r.studentName) || '未分班') : (r.type || '未分类')
    return key === worksDrillIn.value
  })
  if (worksDetailTerm.value) list = list.filter(r => worksTermOf(r) === worksDetailTerm.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})
const worksDrillTitle = computed(() => {
  if (!worksDrillIn.value) return ''
  return worksViewMode.value === 'class' ? `${worksDrillIn.value} · 成果记录` : `${worksDrillIn.value} · 成果名单`
})

// 成果展示：论文无级别（备注可写分区），专利/软著显示级别
function workLabel(record) {
  if (record.type === '论文') return record.notes || '论文'
  return [record.type, record.level].filter(Boolean).join(' · ')
}

// ===== 学生获奖与成果时间线 =====
const timelineOpen = ref(false)
const timelineStudent = ref('')
function openTimeline(name) {
  timelineStudent.value = name
  timelineOpen.value = true
}
const timelineRecords = computed(() => {
  if (!timelineStudent.value) return []
  const s = timelineStudent.value
  const awards = store.comp_awards.filter(r => r.studentName === s).map(r => ({
    id: `a_${r.id}`,
    date: r.date,
    term: r.term || termOfDate(r.date),
    kind: '竞赛获奖',
    title: r.compName,
    detail: [r.authorOrder, awardLabel(r)].filter(Boolean).join(' · '),
    notes: r.notes
  }))
  const works = store.comp_works.filter(r => r.studentName === s).map(r => ({
    id: `w_${r.id}`,
    date: r.date,
    term: r.term || termOfDate(r.date),
    kind: r.type,
    title: r.title,
    detail: workLabel(r),
    notes: r.notes
  }))
  return [...awards, ...works].sort((a, b) => String(b.date).localeCompare(String(a.date)))
})
const timelineTitle = computed(() => {
  const s = timelineStudent.value ? store.studentByName(timelineStudent.value) : null
  if (!s) return `${timelineStudent.value || ''} 科创时间线`
  return `${s.name} · ${s.class} · ${s.gender === '女' ? '女' : '男'} 科创时间线`
})
</script>

<style scoped>
.comp-view { max-width: 1200px; margin: 0 auto; }

.page-header {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 16px; flex-wrap: wrap; gap: 12px;
}
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }

.award-toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }

/* 分组卡片 */
.comp-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}
.comp-group-card {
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
.comp-group-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.comp-group-card__name { font-size: 15px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.comp-group-card__count { font-size: 12px; color: var(--text-3); }
.comp-group-card__arrow { color: var(--text-mute); }

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* 记录列表 */
.comp-list { display: flex; flex-direction: column; gap: 8px; }
.comp-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.comp-item:hover { background: var(--card-2, #fafafa); }
.comp-item__info { flex: 1; min-width: 0; }
.comp-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.comp-item__meta { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.comp-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.comp-item__term { display: block; font-size: 11px; color: var(--text-3); margin-top: 2px; }
.comp-item__actions { display: flex; gap: 4px; }

/* 竞赛类别标签 / 作者次序标签 */
.comp-class-tag {
  display: inline-block;
  margin-left: 8px;
  padding: 1px 8px;
  font-size: 11px;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(135deg, #6B8AFF, #8BA3FF);
  border-radius: 999px;
  vertical-align: 2px;
}
.author-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  font-size: 12px;
  color: var(--text-2);
  background: var(--card-2, #fafafa);
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 999px;
  white-space: nowrap;
}

/* 时间线抽屉 */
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
