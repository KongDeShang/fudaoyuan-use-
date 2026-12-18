/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="visible"
    width="min(580px, calc(100vw - 32px))"
    :show-close="false"
    class="command-palette"
    :modal="true"
    append-to-body
    @closed="$emit('closed')"
  >
    <div class="cmd__box">
      <div class="cmd__search">
        <el-icon class="cmd__search-icon"><Search /></el-icon>
        <el-input
          ref="inputRef"
          v-model="query"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls="command-palette-listbox"
          :aria-activedescendant="activeOptionId"
          placeholder="搜索页面 / 班级 / 学生 / 谈话 / 任务 / 科目 / 政策，或输入操作命令…"
          clearable
          @input="resetIndex"
          @keydown="onInputKeydown"
        />
      </div>

      <div id="command-palette-listbox" role="listbox" class="cmd__body">
        <template v-if="!query">
          <div v-for="g in zeroGroups" :key="g.label" class="cmd__group">
            <div class="cmd__group-label" role="presentation">{{ g.label }}</div>
            <div
              v-for="item in g.items"
              :key="g.label + item.label"
              class="cmd__item"
              role="option"
              :id="optionId(item._idx)"
              :class="{ 'is-active': activeIndex === item._idx }"
              :aria-selected="activeIndex === item._idx"
              @mousedown.prevent="runItem(item)"
            >
              <el-icon class="cmd__item-icon"><component :is="item.icon" /></el-icon>
              <span class="cmd__item-label">
                <template v-for="(part, k) in highlightParts(item.label)" :key="k">
                  <mark v-if="part.hit" class="cmd__hit">{{ part.text }}</mark>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
              <span class="cmd__item-hint">{{ item.hint }}</span>
            </div>
          </div>
          <div class="cmd__empty cmd__hint">输入关键词搜索，或选一条操作；↑ ↓ 选择，回车执行，Esc 关闭</div>
        </template>

        <template v-else>
          <template v-if="groups.length">
            <div v-for="g in groups" :key="g.label" class="cmd__group">
              <div class="cmd__group-label" role="presentation">{{ g.label }}</div>
              <div
                v-for="(item, j) in g.items"
                :key="g.label + j"
                class="cmd__item"
                role="option"
                :id="optionId(item._idx)"
                :class="{ 'is-active': activeIndex === item._idx }"
                :aria-selected="activeIndex === item._idx"
                @mousedown.prevent="runItem(item)"
              >
                <el-icon class="cmd__item-icon"><component :is="item.icon" /></el-icon>
                <span class="cmd__item-label">
                  <template v-for="(part, k) in highlightParts(item.label)" :key="k">
                    <mark v-if="part.hit" class="cmd__hit">{{ part.text }}</mark>
                    <template v-else>{{ part.text }}</template>
                  </template>
                </span>
                <span class="cmd__item-hint">
                  <template v-for="(part, k) in highlightParts(item.hint)" :key="k">
                    <mark v-if="part.hit" class="cmd__hit">{{ part.text }}</mark>
                    <template v-else>{{ part.text }}</template>
                  </template>
                </span>
              </div>
            </div>
            <div v-if="contentLimitReached" class="cmd__empty cmd__hint">内容结果最多显示 {{ CONTENT_RESULT_LIMIT }} 条，可继续缩小关键词</div>
          </template>

          <div v-if="!groups.length" class="cmd__empty">
            <p class="cmd__empty-title">没有匹配结果</p>
            <p class="cmd__hint">试试学生姓名、班级、拼音、科目或政策标题</p>
            <div class="cmd__empty-actions">
              <el-button size="small" @click="quickAction('新建任务')">新建任务</el-button>
              <el-button size="small" @click="quickAction('记一次谈话')">记一次谈话</el-button>
            </div>
          </div>
        </template>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
/**
 * 全局命令面板（Ctrl+K）—— P3 升级：操作命令 + 全局内容搜索。
 *
 * 原来只搜页面和学生；现在还能：
 *   · 操作命令（新建任务 / 记谈话 / 生成示例数据 / 清除示例数据 / 导出备份 / 打开 AI）
 *   · 内容搜索（谈话记录内容、任务标题、成绩科目、政策文件标题）
 * 零输入状态直接给出常用操作；输入后按「操作 → 页面 → 学生 → 内容」分组展示，
 * activeIndex 跨组移动，回车执行。
 */
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { canAccessDomain, viewerRole, COLLECTION_TO_MODULE } from '../features/accessControl'
import { getMenus } from '../domains/registry'
import { useFeature, visibleByTier } from '../features/useFeature'
import { flattenMenusByNavigationPreference, navigationRecentRoutes } from '../utils/navigationPrefs'
import { pinyinMatch } from '../utils/pinyin'
import { exportArchiveFlow } from '../utils/backupFlow'
import { clearDemoWorkspace, generateDemoWorkspace } from '../utils/demoWorkspaceFlow'
import { useWorkspaceContext } from '../utils/workspaceContext'

const props = defineProps({
  visible: { type: Boolean, default: true }
})
const emit = defineEmits(['update:visible', 'open-student', 'help', 'closed'])

const router = useRouter()
const store = useAppStore()
const { setClassName: setWorkspaceClass } = useWorkspaceContext()

// App 只在需要显示面板时才挂载组件；visible 提升为 v-model，让外壳能响应 Ctrl+K 关闭。
const visible = computed({
  get: () => props.visible,
  set: (v) => emit('update:visible', v)
})
const query = ref('')
const activeIndex = ref(0)
const inputRef = ref(null)
const demoBusy = ref(false)
const COMMAND_RECENT_KEY = 'commandRecentLabels'
const COMMAND_RECENT_LIMIT = 5
const RECENT_PAGE_LIMIT = 5
const CONTENT_RESULT_LIMIT = 18
const CONTENT_SOURCE_LIMIT = 3

// ===== 操作命令（零输入也可用） =====
// S1-1：写入口（批量导入/生成演示/清除演示/导出备份）只对辅导端与班干部开放，
// 普通学生（student）与未登录（anonymous）一律不显示——菜单层已挡，命令面板不能
// 成为绕过入口。读入口（记谈话等）按模块访问矩阵过滤。
const BASE_COMMAND_ITEMS = [
  { label: '新建任务', hint: '打开工作任务', icon: 'Plus', module: 'tasks', action: () => router.push('/tasks') },
  { label: '记一次谈话', hint: '打开谈心谈话', icon: 'ChatDotRound', module: 'talks', action: () => router.push('/talks') },
  { label: '批量导入', hint: '学生 / 成绩 / 日常记录', icon: 'Upload', module: 'import-center', action: () => router.push('/import-center') },
  { label: '生成演示数据', hint: '400 名学生 · 10 个班', icon: 'MagicStick', counselorOnly: true, action: genDemo },
  { label: '清除演示数据', hint: '只删除演示数据', icon: 'Delete', counselorOnly: true, action: clearDemo },
  { label: '导出备份', hint: '全部数据到本地文件', icon: 'Download', counselorOnly: true, action: doExport },
  { label: '打开 AI 助手', hint: '智能问答 / 查询 / 写入', icon: 'ChatLineSquare', module: 'ai', action: () => router.push('/ai') },
  { label: '快捷键帮助', hint: '全局快捷键一览', icon: 'HelpFilled', action: () => emit('help') }
]
const { ok: aiChatOk } = useFeature('ai.chat')
/** 命令面板可见的命令：按角色 + 模块访问矩阵过滤（S1-1）。 */
function commandVisible(item) {
  // 辅导端专用写入口：仅 counselor 可见。
  if (item.counselorOnly) return viewerRole() === 'counselor'
  // 无模块声明（如「快捷键帮助」）对所有人可见。
  if (!item.module) return true
  if (!canAccessDomain(item.module)) return false
  // 打开 AI 助手额外受档位开关控制。
  if (item.module === 'ai') return aiChatOk.value
  return true
}
const commandItems = computed(() => BASE_COMMAND_ITEMS.filter(commandVisible))

function recentCommandLabels() {
  const raw = store.settings?.[COMMAND_RECENT_KEY]
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const out = []
  for (const v of raw) {
    const label = String(v || '').trim()
    if (!label || seen.has(label)) continue
    if (!commandItems.value.some(item => item.label === label)) continue
    seen.add(label)
    out.push(label)
  }
  return out
}

function rememberCommand(item) {
  if (!item?.label || !item.action) return
  const current = recentCommandLabels()
  const next = [item.label, ...current.filter(x => x !== item.label)].slice(0, COMMAND_RECENT_LIMIT)
  if (next.length === current.length && next.every((x, i) => x === current[i])) return
  store.settings = { ...(store.settings || {}), [COMMAND_RECENT_KEY]: next }
  store.markDirty('settings')
}

async function genDemo() {
  if (demoBusy.value) return
  demoBusy.value = true
  try {
    const result = await generateDemoWorkspace(store)
    if (result?.ok) close()
  } finally {
    demoBusy.value = false
  }
}

async function clearDemo() {
  if (demoBusy.value) return
  demoBusy.value = true
  try {
    const result = await clearDemoWorkspace(store)
    if (result?.ok) close()
  } finally {
    demoBusy.value = false
  }
}

async function doExport() {
  close()
  await exportArchiveFlow(store)
}

// ===== 页面 =====
const allPages = computed(() => {
  const out = []
  const groups = getMenus({ allow: visibleByTier, access: canAccessDomain })
  for (const item of flattenMenusByNavigationPreference(groups, store.settings)) {
    out.push({ ...item })
  }
  return out
})

const recentPages = computed(() => {
  const byPath = new Map(allPages.value.map(item => [item.path, item]))
  return navigationRecentRoutes(store.settings)
    .map(path => byPath.get(path))
    .filter(Boolean)
    .slice(0, RECENT_PAGE_LIMIT)
})

const recentCommands = computed(() => {
  const byLabel = new Map(commandItems.value.map(item => [item.label, item]))
  return recentCommandLabels().map(label => byLabel.get(label)).filter(Boolean)
})

const zeroGroups = computed(() => {
  const out = []
  let idx = 0
  const push = (label, items) => {
    if (!items.length) return
    out.push({
      label,
      items: items.map(item => ({ ...item, _idx: idx++, type: item.path ? 'page' : item.type }))
    })
  }
  push('最近访问', recentPages.value.map(item => ({
    ...item,
    hint: '页面',
    icon: item.icon || 'Grid'
  })))
  push('最近操作', recentCommands.value)
  const recentCommandSet = new Set(recentCommands.value.map(item => item.label))
  push('常用操作', commandItems.value.filter(item => !recentCommandSet.has(item.label)))
  return out
})

const zeroItems = computed(() => zeroGroups.value.flatMap(g => g.items))

function valueText(value) {
  if (value == null) return ''
  if (Array.isArray(value)) return value.map(valueText).filter(Boolean).join(' ')
  if (typeof value === 'object') return Object.values(value).map(valueText).filter(Boolean).join(' ')
  return String(value)
}

function recordText(record, fields) {
  return fields.map(field => valueText(record?.[field])).filter(Boolean).join(' ')
}

function firstText(record, fields) {
  for (const field of fields) {
    const text = valueText(record?.[field]).trim()
    if (text) return text
  }
  return ''
}

const CONTENT_SEARCH_SOURCES = [
  { key: 'courses', group: '课程', to: '/scores?tab=course', icon: 'Reading', label: ['name', 'code'], hint: ['term', 'credit', 'assessmentMethod'] },
  { key: 'talks', group: '谈话记录', to: '/talks', icon: 'ChatDotRound', label: ['topic', 'studentName'], hint: ['content', 'assessment', 'date'] },
  { key: 'tasks', group: '工作任务', to: '/tasks', icon: 'Calendar', label: ['title', 'content'], hint: ['deadline', 'priority', 'status'] },
  { key: 'node', group: '日程安排', to: '/tasks', icon: 'Clock', label: ['title', 'content'], hint: ['startDate', 'endDate', 'type'] },
  { key: 'scores', group: '成绩记录', to: '/scores', icon: 'DataLine', label: ['subject', 'studentName', 'examName'], hint: ['score', 'className', 'term'] },
  { key: 'attendance', group: '考勤记录', to: '/attendance', icon: 'Calendar', label: ['studentName', 'course', 'type'], hint: ['date', 'reason', 'className'] },
  { key: 'dorm', group: '宿舍记录', to: '/dorm', icon: 'House', label: ['building', 'room', 'members'], hint: ['safety', 'honor'] },
  { key: 'leave', group: '假期动向', to: '/leave', icon: 'Suitcase', label: ['studentName', 'holiday', 'status'], hint: ['reason', 'stayReason', 'destination'] },
  { key: 'pcontact', group: '家校联系', to: '/pcontact', icon: 'Phone', label: ['studentName', 'parentName', 'topic'], hint: ['content', 'summary', 'date'] },
  { key: 'stay', group: '校外住宿', to: '/stay', icon: 'Location', label: ['studentName', 'address'], hint: ['reason', 'emergencyContact', 'notes'] },
  { key: 'discipline', group: '处分记录', to: '/discipline', icon: 'Warning', label: ['studentName', 'type'], hint: ['reason', 'desc', 'date'] },
  { key: 'warnhelp', group: '预警帮扶', to: '/warnhelp', icon: 'FirstAidKit', label: ['studentName', 'warnType', 'course'], hint: ['reason', 'measure', 'status'] },
  { key: 'finance', group: '奖助贷勤', to: '/finance', icon: 'Money', label: ['studentName', 'type', 'project'], hint: ['amount', 'term', 'status'] },
  { key: 'honor', group: '评优评奖', to: '/honor', icon: 'Medal', label: ['studentName', 'title', 'type'], hint: ['level', 'term', 'date'] },
  { key: 'comp', group: '科创竞赛', to: '/comp', icon: 'Trophy', label: ['studentName', 'compName', 'awardLevel'], hint: ['awardGrade', 'term', 'date'] },
  { key: 'comp_awards', group: '竞赛获奖', to: '/comp', icon: 'Trophy', label: ['studentName', 'compName', 'awardName'], hint: ['awardLevel', 'awardGrade', 'term'] },
  { key: 'comp_works', group: '成果作品', to: '/comp', icon: 'Document', label: ['studentName', 'title', 'type'], hint: ['level', 'term', 'date'] },
  { key: 'party', group: '党团发展', to: '/party', icon: 'Flag', label: ['studentName', 'type', 'stage'], hint: ['status', 'date', 'notes'] },
  { key: 'org', group: '班团组织', to: '/org', icon: 'OfficeBuilding', label: ['studentName', 'org', 'position'], hint: ['className', 'term', 'notes'] },
  { key: 'focus', group: '重点关注', to: '/focus', icon: 'Aim', label: ['studentName', 'category', 'level'], hint: ['reason', 'notes'] },
  { key: 'psych', group: '心理摸排', to: '/psych', icon: 'Sunrise', label: ['studentName', 'level', 'period'], hint: ['score', 'note', 'advice'] },
  { key: 'meeting', group: '主题班会', to: '/meeting', icon: 'ChatLineRound', label: ['theme', 'title', 'className'], hint: ['content', 'summary', 'host'] },
  { key: 'safety', group: '安全教育', to: '/safety', icon: 'Lock', label: ['studentName', 'type', 'title'], hint: ['content', 'risk', 'measure'] },
  { key: 'timetable', group: '课程表', to: '/timetable', icon: 'Tickets', label: ['courseName', 'className', 'teacher'], hint: ['place', 'weeks', 'term'] },
  { key: 'graduate', group: '毕业生就业', to: '/graduate', icon: 'Promotion', label: ['studentName', 'name', 'company'], hint: ['position', 'city', 'status'] },
  { key: 'alumni', group: '往届毕业生', to: '/alumni', icon: 'Avatar', label: ['studentName', 'name', 'company'], hint: ['grade', 'major', 'phone'] },
  { key: 'policy', group: '政策文件', to: '/policy', icon: 'Reading', label: ['title', 'category'], hint: ['summary', 'content'] },
  { key: 'feedItems', group: '采集条目', to: '/feeds', icon: 'Download', label: ['title', 'sourceName'], hint: ['date', 'url', 'status'] },
  { key: 'logs', group: '操作日志', to: '/logs', icon: 'Tickets', label: ['module', 'target', 'detail'], hint: ['action', 'actor', 'timestamp'] },
  // R2-8：评议批次与材料标题
  { key: 'reviewRounds', group: '评议批次', to: '/reviews', icon: 'Stamp', label: ['title', 'className'], hint: ['reviewDate', 'term', 'status'] },
  { key: 'workSummaries', group: '工作总结', to: '/docs', icon: 'Document', label: ['title', 'className'], hint: ['summary', 'period'] },
  { key: 'attachments', group: '附件材料', to: '/docs', icon: 'Folder', label: ['name'], hint: ['type', 'ownerType'] },
  { key: 'majorScores', group: '专业成绩', to: '/scores', icon: 'DataLine', label: ['studentName', 'subject', 'className'], hint: ['term', 'score', 'major'] }
]

// ===== 内容搜索（谈话 / 任务 / 考勤 / 宿舍 / 心理 / 政策等） =====
// S1-1：内容检索按「集合 → 模块」换算后走访问矩阵过滤，student / 无对应职务的
// 班干部看不到本不该看到的模块摘要（谈话、成绩、心理、家庭困难、家长联系等）。
const contentResults = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  const out = []
  for (const source of CONTENT_SEARCH_SOURCES) {
    const moduleId = COLLECTION_TO_MODULE[source.key] || source.key
    if (!canAccessDomain(moduleId)) continue
    const records = Array.isArray(store[source.key]) ? store[source.key] : []
    let sourceCount = 0
    for (const record of records) {
      const hay = recordText(record, [...source.label, ...source.hint])
      if (!hay.toLowerCase().includes(q)) continue
      const label = firstText(record, source.label) || source.group
      const hint = firstText(record, source.hint) || source.group
      out.push({
        type: 'content',
        sourceKey: source.key,
        id: record.id || '',
        module: record.module || 'honor',
        group: source.group,
        label,
        hint: [source.group, String(hint).slice(0, 32)].filter(Boolean).join(' · '),
        to: source.to,
        icon: source.icon
      })
      sourceCount++
      if (out.length >= CONTENT_RESULT_LIMIT) return out
      if (sourceCount >= CONTENT_SOURCE_LIMIT) break
    }
  }
  return out
})
const contentLimitReached = computed(() => contentResults.value.length >= CONTENT_RESULT_LIMIT)

const pageResults = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  return allPages.value.filter(item =>
    item.label.toLowerCase().includes(q) ||
    pinyinMatch(q, item.label)
  )
})

// S1-1：学生检索——学生档案是「仅导员」模块，student / 无对应职务的班干部
// 不应通过命令面板反查到学生姓名与学号。counselor 与有权看档案的角色才产生结果。
const studentResults = computed(() => {
  if (!canAccessDomain('students')) return []
  const q = query.value.trim()
  if (!q) return []
  return (store.students || []).filter(s =>
    (s.name || '').includes(q) ||
    (s.studentNo || '').toLowerCase().includes(q.toLowerCase()) ||
    pinyinMatch(q, s.name || '')
  ).slice(0, 12)
})

const classResults = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  return (store.classList || []).filter(name =>
    String(name).toLowerCase().includes(q) || pinyinMatch(q, String(name))
  ).slice(0, 8)
})

const actionResults = computed(() => {
  // S1-1：快捷动作（给 xx 新增谈话 / 看考勤 / 新建待办 / 看某班学生言）都是
  // 业务读写入口，student / anonymous 不应看到「点了却进不去」的假入口。
  if (!canAccessDomain('students')) return []
  const out = []
  for (const s of studentResults.value.slice(0, 2)) {
    const hint = [s.studentNo, s.class].filter(Boolean).join(' · ') || s.id
    out.push({
      type: 'action', label: `给 ${s.name} 新增谈话`, hint,
      icon: 'ChatDotRound', action: () => openStudentTalk(s)
    })
    out.push({
      type: 'action', label: `看 ${s.name} 的考勤`, hint,
      icon: 'Calendar', action: () => openStudentAttendance(s)
    })
    out.push({
      type: 'action', label: `给 ${s.name} 新建待办`, hint,
      icon: 'Plus', action: () => openStudentTask(s)
    })
  }
  for (const c of classResults.value.slice(0, 2)) {
    out.push({
      type: 'action', label: `看 ${c} 的考勤`, hint: '班级',
      icon: 'Calendar', action: () => openClassAttendance(c)
    })
    out.push({
      type: 'action', label: `看 ${c} 的学生`, hint: '班级',
      icon: 'User', action: () => openClassStudents(c)
    })
    out.push({
      type: 'action', label: `看 ${c} 的谈话`, hint: '班级',
      icon: 'ChatDotRound', action: () => openClassTalks(c)
    })
  }
  return out.slice(0, 10)
})

function openStudentTalk(student) {
  if (student.class) setWorkspaceClass(student.class)
  router.push({ path: '/talks', query: { student: student.name, add: '1' } })
  close()
}

function openStudentAttendance(student) {
  if (student.class) setWorkspaceClass(student.class)
  router.push({ path: '/attendance', query: { student: student.name } })
  close()
}

function openStudentTask(student) {
  if (student.class) setWorkspaceClass(student.class)
  router.push({ path: '/tasks', query: { student: student.name, add: '1' } })
  close()
}

function openClassStudents(className) {
  setWorkspaceClass(className)
  router.push({ path: '/students', query: { class: className } })
  close()
}

function openClassAttendance(className) {
  setWorkspaceClass(className)
  router.push('/attendance')
  close()
}

function openClassTalks(className) {
  setWorkspaceClass(className)
  router.push('/talks')
  close()
}

const commandResults = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  return commandItems.value.filter(item =>
    item.label.toLowerCase().includes(q) ||
    item.hint.toLowerCase().includes(q) ||
    pinyinMatch(q, item.label)
  )
})

function highlightParts(value) {
  const text = String(value || '')
  const q = query.value.trim()
  if (!text || !q) return [{ text, hit: false }]
  const at = text.toLowerCase().indexOf(q.toLowerCase())
  if (at < 0) return [{ text, hit: false }]
  return [
    { text: text.slice(0, at), hit: false },
    { text: text.slice(at, at + q.length), hit: true },
    { text: text.slice(at + q.length), hit: false }
  ].filter(part => part.text)
}

// 统一结果流：按「操作 → 页面 → 班级 → 学生 → 快捷动作 → 内容」分组，activeIndex 全局
const flatResults = computed(() => [
  ...commandResults.value.map(x => ({ ...x, _idx: -1 })),
  ...pageResults.value.map(x => ({ ...x, _idx: -1, type: 'page', icon: x.icon || 'Grid' })),
  ...classResults.value.map(x => ({ ...x, _idx: -1, type: 'class', icon: 'OfficeBuilding' })),
  ...studentResults.value.map(x => ({ ...x, _idx: -1, type: 'student', icon: 'User' })),
  ...actionResults.value.map(x => ({ ...x, _idx: -1 })),
  ...contentResults.value.map(x => ({ ...x, _idx: -1 }))
])
// 键盘导航的目标集合：空查询时模板渲染的是 zeroGroups（最近访问 / 最近操作 / 常用操作），
// 键盘也必须走同一份扁平顺序 —— 否则高亮、上下键和回车会各认各的列表。
const selectable = computed(() =>
  query.value.trim() ? flatResults.value : zeroItems.value
)
const totalCount = computed(() => selectable.value.length)
function optionId(idx) {
  return `cmd-option-${idx}`
}
/** 当前高亮结果的 activedescendant id；没有结果时不指向任何一项 */
const activeOptionId = computed(() => (totalCount.value ? optionId(activeIndex.value) : ''))

const groups = computed(() => {
  const out = []
  let idx = 0
  const push = (label, items) => {
    if (!items.length) return
    const list = items.map(it => ({ ...it, _idx: idx++ }))
    out.push({ label, items: list })
  }
  if (commandResults.value.length) push('操作命令', commandResults.value)
  if (pageResults.value.length) push('页面', pageResults.value)
  if (classResults.value.length) {
    push('班级', classResults.value.map(name => ({
      type: 'class', label: name, hint: '打开这个班的学生', icon: 'OfficeBuilding'
    })))
  }
  if (studentResults.value.length) {
    push('学生档案', studentResults.value.map(s => ({
      type: 'student', id: s.id, label: s.name || '未命名',
      hint: [s.studentNo, s.class].filter(Boolean).join(' · ') || s.id,
      icon: 'User'
    })))
  }
  if (actionResults.value.length) push('快捷操作', actionResults.value)
  if (contentResults.value.length) push('内容', contentResults.value)
  return out
})

watch(visible, (v) => {
  if (v) { query.value = ''; activeIndex.value = 0; nextTick(() => inputRef.value?.focus()) }
})

// 键盘上下移动时把当前项滚进可视区：高亮到列表外时用户看不到选中了哪一项
watch(activeIndex, (idx) => {
  nextTick(() => document.getElementById(optionId(idx))?.scrollIntoView({ block: 'nearest' }))
})

function resetIndex() { activeIndex.value = 0 }
function move(dir) {
  if (!totalCount.value) return
  activeIndex.value = (activeIndex.value + dir + totalCount.value) % totalCount.value
}
function activate() {
  if (!totalCount.value) return
  runItem(selectable.value[activeIndex.value])
}
/** 输入框按键：中文输入法组合中的回车/方向键交给输入法，不当作面板操作 */
function onInputKeydown(e) {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
  else if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
  else if (e.key === 'Enter') { e.preventDefault(); activate() }
  else if (e.key === 'Escape') { e.preventDefault(); close() }
}
function runItem(item) {
  if (item.type === 'student') {
    emit('open-student', item.id)
    close()
    return
  }
  if (item.type === 'class') {
    openClassStudents(item.label)
    return
  }
  if (item.type === 'content') {
    // 谈话页已有关键词筛选，直接带过去；其余源保持跳栏目，不假装打开详情
    const to = item.sourceKey === 'courses'
      ? `/scores?tab=course&course=${encodeURIComponent(item.id || '')}`
      : item.sourceKey === 'talks'
      ? '/talks?q=' + encodeURIComponent(item.label)
      : item.sourceKey === 'reviewRounds'
      ? router.resolve({ name: 'ReviewRound', params: { module: item.module || 'honor', id: item.id } }).fullPath
      : item.to
    router.push(to)
    close()
    return
  }
  if (item.action) { runCommand(item); return }
  router.push(item.path || item.to)
  close()
}
function runCommand(item) {
  if (item.action) {
    if (item.type !== 'action') rememberCommand(item)
    item.action()
    return
  }
  router.push(item.path || item.to)
  close()
}
/** 无结果时给两个高频动作出口（复用同一份命令定义） */
function quickAction(label) {
  const item = commandItems.value.find(i => i.label === label)
  if (item) runCommand(item)
}
function close() { visible.value = false }

// Ctrl+K 的 window 监听已上移到 App.vue：这个组件现在按需挂载，若仍自己监听，
// 首次挂载瞬间会与外壳各处理一次同一次按键，反而把刚打开的面板又关掉。
defineExpose({ open: () => { visible.value = true } })
</script>

<style scoped>
.cmd__box { padding: 4px 0; }
.cmd__search { display: flex; align-items: center; gap: 8px; padding: 0 2px; }
.cmd__search-icon { font-size: 16px; color: var(--text-3); }
.cmd__search :deep(.el-input__wrapper) { box-shadow: none !important; }
.cmd__body { margin-top: 8px; max-height: 430px; overflow-y: auto; }
.cmd__group { margin-bottom: 8px; }
.cmd__group-label {
  font-size: 12px; color: var(--text-3);
  padding: 4px 8px;
}
.cmd__item {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 10px; border-radius: 8px;
  cursor: pointer;
}
.cmd__item.is-active { background: var(--accent-soft, rgba(107,138,255,0.12)); }
.cmd__item-icon { color: var(--text-3); font-size: 16px; }
.cmd__item-label { flex: 1; font-size: 14px; color: var(--text-1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cmd__item-hint { font-size: 12px; color: var(--text-3); max-width: 220px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cmd__hit { background: var(--accent-soft, rgba(107,138,255,0.14)); color: var(--accent, #3B5BDB); border-radius: 3px; padding: 0 1px; }
.cmd__empty { padding: 16px; text-align: center; font-size: 13px; color: var(--text-3); }
.cmd__hint { color: var(--text-mute); }
.cmd__empty-title { margin: 0 0 4px; }
.cmd__empty-actions { margin-top: 12px; display: flex; justify-content: center; gap: 8px; }
</style>
