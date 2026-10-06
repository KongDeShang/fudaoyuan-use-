<template>
  <div class="talks-view">
    <div class="page-header">
      <h2 class="page-title">谈心谈话</h2>
      <div class="header-actions">
        <el-select v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
        </el-select>
        <SearchBox v-model="ui.searchQuery" placeholder="搜索学生/主题/内容…" style="width: 200px" />
        <el-select v-model="ui.filterWay" placeholder="方式" aria-label="方式" clearable size="small" style="width: 100px">
          <el-option v-for="w in TALK_WAYS" :key="w" :label="w" :value="w" />
        </el-select>
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          range-separator="至"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          value-format="YYYY-MM-DD"
          size="small"
          style="width: 260px"
          aria-label="谈心日期区间"
        />
        <el-button @click="onExportTalks">
          <el-icon><Download /></el-icon> 导出记录
        </el-button>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增谈话
        </el-button>
      </div>
    </div>

    <!-- P9：谈话分析面板（默认折叠） -->
    <DataPanel
      title="谈话数据分析"
      :brief="panelBrief"
      :kpis="panelKpis"
      :bars="panelBars"
      bar-legend="班级对比：条长=谈话人次，数值=人次 / 覆盖学生数"
    />

    <!-- P11：批量登记谈话（多选学生 → 同一次谈话内容） -->
    <BatchBar
      :student-options="batchStudents"
      :fields="batchFields"
      title="批量登记谈话"
      @submit="onBatchSubmit"
    />

    <!-- 统计 -->
    <div class="talk-stats">
      <div class="talk-stat">
        <span class="talk-stat__value">{{ totalCount }}</span>
        <span class="talk-stat__label">总记录</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value">{{ monthCount }}</span>
        <span class="talk-stat__label">本月</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value text-warn">{{ followUpCount }}</span>
        <span class="talk-stat__label">待回访</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value text-danger">{{ overdueFollowUpCount }}</span>
        <span class="talk-stat__label">回访逾期</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value">{{ uniqueStudentCount }}</span>
        <span class="talk-stat__label">覆盖学生</span>
      </div>
    </div>

    <!-- 班级卡片 -->
    <div v-if="classGroups.length" class="talk-groups">
      <div
        v-for="g in classGroups"
        :key="g.className"
        class="talk-card"
        v-activate @click="openClass(g.className)"
      >
        <div class="talk-card__head">
          <span class="talk-card__name">{{ g.className }}</span>
        </div>
        <div class="talk-card__stats">
          <span class="talk-card__stat">谈话 {{ g.records.length }} 次</span>
          <span class="talk-card__stat">学生 {{ g.students.length }} 人</span>
        </div>
        <div class="talk-card__last">最近谈话 {{ g.lastDate }}</div>
      </div>
    </div>
    <EmptyState v-else icon="ChatDotRound" title="暂无谈话记录" description="点击上方按钮新增谈话记录">
      <template #action>
        <el-button type="primary" @click="openAdd">新增谈话</el-button>
      </template>
    </EmptyState>

    <!-- 班级抽屉：学生列表 -->
    <el-drawer v-model="classDrawer" :title="classDrawerName" size="420px">
      <div v-if="classStudents.length" class="talk-student-list">
        <div
          v-for="s in classStudents"
          :key="s.studentName"
          class="talk-student"
          :class="{ 'talk-student--hit': s.hit }"
          v-activate @click="openStudent(s.studentName)"
        >
          <AvatarChip :name="s.studentName" size="small" />
          <div class="talk-student__info">
            <div class="talk-student__meta">谈话 {{ s.count }} 次 · 最近 {{ s.lastDate }}</div>
          </div>
          <el-icon class="talk-student__arrow"><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-else icon="ChatDotRound" title="该班暂无谈话记录" description="点击「新增谈话」录入" />
    </el-drawer>

    <!-- 学生抽屉：谈话时间线 -->
    <el-drawer v-model="studentDrawer" size="540px">
      <template #header>
        <div class="talk-student-drawer-head">
          <AvatarChip :name="studentDrawerName" size="small" />
          <div class="talk-student-drawer-head__info">
            <div class="talk-student-drawer-head__meta">共谈话 {{ studentTalks.length }} 次</div>
          </div>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">
            <el-icon><Plus /></el-icon> 新增谈话
          </el-button>
        </div>
      </template>
      <div v-if="studentTalks.length" class="talk-timeline">
        <el-timeline>
          <el-timeline-item
            v-for="talk in studentTalks"
            :key="talk.id"
            :timestamp="talk.date"
            placement="top"
            :type="tlType(talk)"
          >
            <div class="tl-card" :class="{ 'tl-card--overdue': isFollowUpOverdue(talk) }">
              <div class="tl-card__head">
                <StatusBadge :label="talk.way || '面谈'" variant="info" size="small" />
                <el-tag v-if="talk.followUp && !talk.followUpDone" type="warning" size="small" effect="plain">
                  <el-icon><Bell /></el-icon> 待回访
                </el-tag>
                <el-tag v-if="isFollowUpOverdue(talk)" type="danger" size="small" effect="dark">
                  逾期 {{ followUpOverdueDays(talk) }} 天
                </el-tag>
                <el-tag v-if="talk.followUpDone" type="success" size="small" effect="plain">已回访</el-tag>
                <span class="tl-card__topic">{{ talk.topic || '未填写主题' }}</span>
                <div class="tl-card__actions">
                  <el-button v-if="talk.followUp && !talk.followUpDone" link size="small" type="success" @click="markFollowUpDone(talk)">完成回访</el-button>
                  <el-button link size="small" @click="openEdit(talk)">编辑</el-button>
                  <el-button link size="small" type="danger" @click="confirmDelete(talk)">删除</el-button>
                </div>
              </div>
              <div v-if="talk.content" class="tl-card__content">{{ talk.content }}</div>
              <div v-if="talk.assessment" class="tl-card__assessment"><strong>研判：</strong>{{ talk.assessment }}</div>
              <div v-if="talk.followUpDate" class="tl-card__follow">
                回访日期：{{ talk.followUpDate }}<template v-if="talk.followUpDone">（{{ talk.followUpDoneDate || '已回访' }}）</template>
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="ChatDotRound" title="该生暂无谈话记录" description="点击上方按钮新增谈话">
        <template #action>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">新增谈话</el-button>
        </template>
      </EmptyState>
    </el-drawer>

    <!-- 编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑谈话' : '新增谈话'"
      :fields="formFields"
      :model-value="formData"
      width="600px"
      draft-key="talks"
      template-key="talks"
      :is-edit="!!editingId"
      @submit="onSubmit"
    >
      <template #footer="{ hasDraft: fd, clearDraft: cd, saving: sv }">
        <span v-if="fd && !editingId" class="draft-tip">
          <el-icon><Notebook /></el-icon>
          有未保存草稿
          <el-button link size="small" @click="cd">清除</el-button>
        </span>
        <el-button :disabled="sv" @click="closeEditor">取消</el-button>
        <el-button type="primary" :loading="sv" @click="submitEditor">
          {{ editingId ? '保存修改' : '保存' }}
        </el-button>
      </template>
    </EditorModal>
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { normalizeTalk } from '../utils/normalize'
import { useViewState } from '../utils/useViewState'
import { uid, today, toDateStr } from '../utils/dates'
import { useGroupDrill } from '../utils/useGroupDrill'
import { TALK_WAYS } from '../utils/constants/status'
import { exportCSV } from '../utils/exportSheets'
import { pinyinMatch } from '../utils/pinyin'
import { logChangeTo } from '../utils/operationLog'
import SearchBox from '../components/input/SearchBox.vue'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import DataPanel from '../components/analysis/DataPanel.vue'
import BatchBar from '../components/batch/BatchBar.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

// 筛选状态走共享存储（模块 E）：切页回来筛选不丢。一律用 ui.xxx（reactive 属性）。
const ui = useViewState('talks', { filterClass: '', searchQuery: '', filterWay: '' })

const dateRange = ref(null)
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  date: today(), studentName: '', way: '面谈', topic: '',
  content: '', assessment: '', measures: '', followUp: false, followUpDate: ''
})

const formFields = [
  { key: 'date', label: '日期', type: 'date' },
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'way', label: '方式', type: 'select', options: TALK_WAYS },
  { key: 'topic', label: '主题', type: 'input', placeholder: '谈话主题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '谈话内容' },
  { key: 'assessment', label: '研判', type: 'textarea', rows: 2, placeholder: '研判分析' },
  { key: 'measures', label: '措施', type: 'textarea', rows: 2, placeholder: '后续措施' },
  { key: 'followUp', label: '需回访', type: 'switch' },
  { key: 'followUpDate', label: '回访日期', type: 'date' }
]

// ---- P9 分析面板 ----
const panelKpis = computed(() => [
  { label: '总记录', value: totalCount.value, hint: '全部谈话' },
  { label: '本月', value: monthCount.value, hint: '自然月口径' },
  { label: '回访逾期', value: overdueFollowUpCount.value, hint: '需回访未完成且已过日期' },
  { label: '覆盖学生', value: uniqueStudentCount.value, hint: '去重后' }
])

const panelBars = computed(() => {
  const map = new Map()
  for (const t of store.talks || []) {
    const cls = store.classOf(t.studentName) || '未分班'
    if (!map.has(cls)) map.set(cls, { label: cls, count: 0, names: new Set() })
    map.get(cls).count++
    map.get(cls).names.add(t.studentName)
  }
  return [...map.values()]
    .map(g => ({ label: g.label, value: g.count, valueText: `${g.count} / ${g.names.size}` }))
    .sort((a, b) => (b.value || 0) - (a.value || 0))
    .slice(0, 12)
})

const panelBrief = computed(() => {
  if (!totalCount.value) return ''
  return `${uniqueStudentCount.value} 名学生 · 人均 ${(totalCount.value / (uniqueStudentCount.value || 1)).toFixed(1)} 次`
})

// 统计
const totalCount = computed(() => store.talks.length)
const followUpCount = computed(() => store.talks.filter(t => t.followUp && !t.followUpDone).length)
const overdueFollowUpCount = computed(() => store.talks.filter(t => isFollowUpOverdue(t)).length)
const monthCount = computed(() => {
  const thisMonth = toDateStr().slice(0, 7)
  return store.talks.filter(t => (t.date || '').startsWith(thisMonth)).length
})
const uniqueStudentCount = computed(() => new Set(store.talks.map(t => t.studentName).filter(Boolean)).size)

// 筛选
const filteredTalks = computed(() => {
  let list = [...store.talks]
  if (dateRange.value?.[0] && dateRange.value?.[1]) {
    list = list.filter(t => t.date >= dateRange.value[0] && t.date <= dateRange.value[1])
  }
  if (ui.filterClass) list = list.filter(t => store.classOf(t.studentName) === ui.filterClass)
  if (ui.filterWay) list = list.filter(t => t.way === ui.filterWay)
  if (ui.searchQuery) {
    const q = ui.searchQuery
    list = list.filter(t =>
      (t.studentName || '').includes(q) ||
      (t.topic || '').includes(q) ||
      (t.content || '').includes(q) ||
      (t.studentNo || '').includes(q) ||
      pinyinMatch(q, t.studentName || '')
    )
  }
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// 班级卡片 → 班级抽屉 → 学生抽屉：骨架在 useGroupDrill 里。
// 本页的分组基于**已筛选的结果**（班级 / 方式 / 日期区间 / 搜索词都算），
// 所以直接把 filteredTalks 当数据源，不再单独传分组级筛选。
const {
  classGroups, classDrawer, classDrawerName, classStudents, openClass,
  // 模板里这份记录一直叫 studentTalks，改名会牵动模板，这里就地换个名字接过来
  studentDrawer, studentDrawerName, studentRecords: studentTalks, openStudent
} = useGroupDrill(store, {
  source: () => filteredTalks.value,
  groupSort: (a, b) => a.className.localeCompare(b.className),
  studentExtra: (_desc, name) => {
    const q = ui.searchQuery.trim()
    return { hit: !!q && (name.includes(q) || pinyinMatch(q, name)) }
  },
  studentSort: (a, b) => (b.hit ? 1 : 0) - (a.hit ? 1 : 0) || b.count - a.count,
  classStudentsSource: 'group',
  recordsAscending: false
})
function tlType(talk) {
  if (isFollowUpOverdue(talk)) return 'danger'
  if (talk.followUp && !talk.followUpDone) return 'warning'
  return 'primary'
}

// 回访逾期判断
function isFollowUpOverdue(talk) {
  if (!talk.followUp || talk.followUpDone || !talk.followUpDate) return false
  return talk.followUpDate < toDateStr()
}

function followUpOverdueDays(talk) {
  if (!talk.followUpDate) return 0
  return Math.floor((Date.now() - new Date(talk.followUpDate).getTime()) / 86400000)
}

function markFollowUpDone(talk) {
  talk.followUpDone = true
  talk.followUpDoneDate = toDateStr()
  store.markDirty('talks')
  ElMessage.success('已标记回访完成')
}

// P15：谈话记录导出（CSV）
function onExportTalks () {
  const headers = ['日期', '学生', '班级', '方式', '主题', '内容', '研判', '措施', '需回访', '回访日期', '回访完成']
  const rows = store.talks.map(t => {
    const s = store.studentByName(t.studentName)
    return [
      t.date || '', t.studentName || '', s?.class || '', t.way || '', t.topic || '',
      t.content || '', t.assessment || '', t.measures || '',
      t.followUp ? '是' : '否', t.followUpDate || '', t.followUpDone ? '已完成' : '未完成'
    ]
  })
  exportCSV('谈心谈话', headers, rows)
  ElMessage.success('谈话记录已导出')
}

function openAdd() {
  editingId.value = null
  Object.assign(formData, {
    date: today(), studentName: '', way: '面谈', topic: '',
    content: '', assessment: '', measures: '', followUp: false, followUpDate: ''
  })
  editorRef.value?.open()
}

// 预填学生新增谈话
function openAddFor(name) {
  editingId.value = null
  Object.assign(formData, {
    date: today(), studentName: name, way: '面谈', topic: '',
    content: '', assessment: '', measures: '', followUp: false, followUpDate: ''
  })
  editorRef.value?.open()
}

function openEdit(talk) {
  editingId.value = talk.id
  Object.assign(formData, {
    date: talk.date, studentName: talk.studentName, way: talk.way,
    topic: talk.topic, content: talk.content, assessment: talk.assessment,
    measures: talk.measures, followUp: talk.followUp, followUpDate: talk.followUpDate
  })
  editorRef.value?.open()
}

// ---- P11 批量登记 ----
const batchStudents = computed(() => store.students.map(s => ({ id: s.id, name: s.name, class: s.class || '', gender: s.gender || '' })))

const batchFields = [
  { key: 'date', label: '日期', type: 'date' },
  { key: 'way', label: '方式', type: 'select', options: TALK_WAYS },
  { key: 'topic', label: '主题', type: 'input', placeholder: '谈话主题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '谈话内容（批量共用）' },
  { key: 'assessment', label: '研判', type: 'textarea', rows: 2, placeholder: '研判分析（批量共用）' },
  { key: 'measures', label: '措施', type: 'textarea', rows: 2, placeholder: '后续措施（批量共用）' }
]

function onBatchSubmit ({ names, values }) {
  for (const name of names) {
    store.talks.push(normalizeTalk({ ...values, studentName: name, id: uid('talk') }))
  }
  // 批量登记记一条**汇总**日志，不是每人一条：一个班 40 人就是 40 条日志，
  // 日志页立刻被同一件事刷满，真正要看的那条反而找不着。条数写在 count 里。
  logChangeTo(store, {
    collection: 'talks', action: '添加', before: null,
    after: { ...values, studentName: names.join('、') }, count: names.length
  })
  store.markDirty('talks')
  ElMessage.success(`已为 ${names.length} 名学生登记谈话`)
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.talks.findIndex(t => t.id === editingId.value)
    if (idx >= 0) {
      const prev = { ...store.talks[idx] }
      Object.assign(store.talks[idx], data, { updatedAt: new Date().toISOString() })
      logChangeTo(store, { collection: 'talks', action: '编辑', before: prev, after: { ...store.talks[idx] } })
    }
    ElMessage.success('谈话记录已更新')
  } else {
    const created = normalizeTalk({ ...data, id: uid('talk') })
    store.talks.push(created)
    logChangeTo(store, { collection: 'talks', action: '添加', after: created })
    ElMessage.success('谈话记录已添加')
  }
  store.markDirty('talks')
}

// 草稿 footer 的取消/保存走 EditorModal 暴露的关闭与提交
function closeEditor() { editorRef.value?.close() }
function submitEditor() { editorRef.value?.submit?.() }

async function confirmDelete(talk) {
  try {
    await ElMessageBox.confirm('确定删除此谈话记录吗？', '确认删除', { type: 'warning' })
    const idx = store.talks.findIndex(t => t.id === talk.id)
    if (idx >= 0) {
      store.talks.splice(idx, 1)
      logChangeTo(store, { collection: 'talks', action: '删除', before: talk })
      store.markDirty('talks')
      ElMessage.success('已删除')
    }
  } catch (_) {}
}
</script>

<style scoped>
.talks-view { max-width: 1200px; margin: 0 auto; }

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */
.talk-stats {
  display: flex; gap: 24px; margin-bottom: 16px;
  padding: 12px 20px; background: var(--card, #fff);
  border: 1px solid var(--line); border-radius: var(--r-sm, 8px);
}
.talk-stat { display: flex; flex-direction: column; align-items: center; }
.talk-stat__value { font-size: 22px; font-weight: 700; color: var(--text-1); }
.talk-stat__label { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.text-warn { color: var(--warn-ink, #8a5d0a); }
.text-danger { color: var(--danger-ink, #b33431); }

/* 班级卡片 */
.talk-groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px; }
.talk-card { padding: 14px 16px; background: var(--card, #fff); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-lg, 12px); cursor: pointer; transition: all .15s; }
.talk-card:hover { transform: translateY(-2px); box-shadow: 0 6px 18px rgba(0,0,0,.07); border-color: var(--accent, #6B8AFF); }
.talk-card__head { display: flex; align-items: center; justify-content: space-between; }
.talk-card__name { font-size: 15px; font-weight: 700; color: var(--text-1); }
.talk-card__stats { display: flex; gap: 12px; margin-top: 10px; }
.talk-card__stat { font-size: 12px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 3px 10px; border-radius: 999px; }
.talk-card__last { margin-top: 10px; font-size: 12px; color: var(--text-mute); }

/* 班级抽屉学生列表 */
.talk-student-list { display: flex; flex-direction: column; gap: 6px; }
.talk-student { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: var(--r-sm, 8px); cursor: pointer; border: 1px solid transparent; }
.talk-student:hover { background: var(--card-2, #f6f5f2); }
.talk-student--hit { background: rgba(107,138,255,.1); border-color: var(--accent, #6B8AFF); }
.talk-student__info { flex: 1; min-width: 0; }
.talk-student__name { font-size: 14px; font-weight: 600; color: var(--text-1); }
.talk-student__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.talk-student__arrow { color: var(--text-mute); }

/* 学生抽屉头部 */
.talk-student-drawer-head { display: flex; align-items: center; gap: 12px; width: 100%; padding-right: 8px; }
.talk-student-drawer-head__info { flex: 1; min-width: 0; }
.talk-student-drawer-head__name { font-size: 16px; font-weight: 700; color: var(--text-1); }
.talk-student-drawer-head__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }

/* 谈话时间线 */
.talk-timeline { padding: 4px 2px; }
.tl-card { background: var(--card-2, #f8f7f5); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-sm, 10px); padding: 10px 12px; }
.tl-card--overdue { border-color: var(--danger-line, rgba(179,52,49,.35)); background: rgba(248,113,113,.03); }
.tl-card__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-card__topic { font-size: 13px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.tl-card__actions { display: flex; gap: 2px; }
.tl-card__content { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.tl-card__assessment { font-size: 12px; color: var(--text-mute); margin-top: 5px; line-height: 1.4; }
.tl-card__follow { font-size: 12px; color: var(--warn-ink, #8a5d0a); margin-top: 5px; }
</style>
