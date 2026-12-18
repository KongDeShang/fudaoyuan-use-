/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="home-view">
    <StudentHome v-if="isStudent" />
    <template v-else>
    <section class="home-brief">
      <div class="home-brief__head">
        <span class="home-brief__date">{{ todayDateStr }}</span>
        <h1 class="home-brief__greeting">{{ greeting }}，{{ store.settings?.userName || '今天也辛苦了' }}</h1>
      </div>
      <p class="home-brief__quote">
        {{ dailyQuote.text }}<span class="home-brief__by">— {{ dailyQuote.by }}</span>
      </p>
    </section>

    <SetupProgress
      v-if="setupVisible"
      :steps="setupSteps"
      :title="singleClass ? '把本班工作台继续搭完' : '把工作台继续搭完'"
      @go="navigate"
    />

    <section v-if="store.students.length === 0" class="home-onboarding">
      <div class="home-onboarding__main">
        <p class="home-eyebrow">开始使用</p>
        <h2>{{ singleClass ? '先把本班的工作台搭起来' : '先把你的工作台搭起来' }}</h2>
        <p class="home-onboarding__desc">
          {{ singleClass
            ? '从本班学生名单开始，成绩、考勤、谈话和班级记录会围绕同一批学生自动组织起来。'
            : '从学生名单开始，成绩、考勤、谈话和班级记录会围绕同一批学生自动组织起来。' }}
        </p>
        <ol class="home-onboarding__steps" aria-label="首次使用步骤">
          <li v-for="(step, index) in onboardingSteps" :key="step">
            <span>{{ String(index + 1).padStart(2, '0') }}</span>{{ step }}
          </li>
        </ol>
        <div class="home-onboarding__actions">
          <el-button type="primary" @click="openImportGuide">
            <el-icon><Upload /></el-icon>
            {{ singleClass ? '导入本班学生名单' : '导入学生名单' }}
          </el-button>
          <div class="home-onboarding__demo">
            <el-button :loading="demoBusy" @click="startDemo">生成演示数据</el-button>
            <span v-if="singleClass" class="home-onboarding__demo-hint">仅本机体验，不参与班内同步</span>
          </div>
          <button v-if="!singleClass" class="home-text-action" type="button" @click="router.push({ path: '/settings', query: { tab: 'profile', section: 'sec-profile' } })">
            先设置学校与班级
          </button>
          <button v-else class="home-text-action" type="button" @click="router.push({ path: '/settings', query: { tab: 'profile' } })">
            先核对本班信息与班级职务
          </button>
        </div>
      </div>
      <aside class="home-onboarding__preview" aria-label="完成后可以使用的内容">
        <p class="home-onboarding__preview-title">完成后你会看到</p>
        <div v-for="item in onboardingBenefits" :key="item.title" class="home-benefit">
          <span class="home-benefit__icon">
            <el-icon><component :is="item.icon" /></el-icon>
          </span>
          <span>
            <strong>{{ item.title }}</strong>
            <small>{{ item.desc }}</small>
          </span>
        </div>
      </aside>
    </section>

    <!-- 演示管理卡：两端同口径——首次空态可见；导入真实数据后隐藏；仍包含演示数据时保持可见。 -->
    <DemoWorkspaceCard
      v-if="demoActive"
      :single-class="singleClass"
      :class-name="workspaceName"
    />

    <AiPromptBar v-if="aiChatOk && store.students.length" />

    <section v-if="visibleKpiItems.length" class="ws-cards" aria-label="工作台关键状态">
      <button
        v-for="item in visibleKpiItems"
        :key="item.label"
        class="ws-cap u-lift"
        type="button"
        @click="navigate(item.to)"
      >
        <span class="ws-cap__icon" :style="{ color: item.color, backgroundColor: item.bg }">
          <el-icon><component :is="item.icon" /></el-icon>
        </span>
        <span class="ws-cap__body">
          <span class="ws-cap__label">{{ item.label }}</span>
          <span class="ws-cap__value tnum">{{ item.value }}</span>
          <span class="ws-cap__sub">{{ kpiSub(item) }}</span>
        </span>
      </button>
    </section>

    <!-- T-9：备份健康提醒——失败或超过 30 天没备份，首页给一行可点提示。 -->
    <button v-if="backupNotice" type="button" class="ws-backup-note" @click="navigate('/settings?tab=data')">
      <el-icon aria-hidden="true"><WarningFilled /></el-icon>
      <span>{{ backupNotice }}</span>
    </button>

    <section v-if="hasDashboardData" class="home-grid">
      <article class="home-panel home-panel--tasks">
        <header class="panel-head">
          <div>
            <h2>今日待办<template v-if="doneTodayCount"> · 已完成 {{ doneTodayCount }}/{{ doneTodayCount + todayTasks.length }}</template></h2>
            <p>{{ todoText }}</p>
          </div>
          <el-button size="small" text @click="navigate('/tasks')">查看全部</el-button>
        </header>

        <div v-if="todayTasks.length" class="task-list">
          <label v-for="task in todayTasks.slice(0, 5)" :key="task.id || task.title" class="task-row">
            <el-checkbox
              :model-value="task.status === 'done'"
              @change="() => toggleTask(task)"
            />
            <span class="task-row__main">
              <span class="task-row__title">{{ task.title || '未命名任务' }}</span>
              <span class="task-row__meta">
                <span :class="['task-row__due', taskTone(task)]">{{ taskDueText(task) }}</span>
                <span v-if="task.prio">{{ prioLabel(task.prio) }}</span>
              </span>
            </span>
          </label>
        </div>
        <div v-else class="empty-note">
          <el-icon><Finished /></el-icon>
          <span>今天没有待办，可以补一条谈话或整理一下数据。</span>
          <button type="button" class="empty-note__action" @click="navigate('/tasks')">去新建待办</button>
        </div>
      </article>

      <article class="home-panel home-panel--alerts">
        <header class="panel-head">
          <div>
            <h2>预警</h2>
            <p>{{ alertText }}</p>
          </div>
          <el-button size="small" text @click="navigate('/warnhelp')">去处理</el-button>
        </header>

        <div v-if="riskAlerts.length" class="alert-list">
          <button
            v-for="alert in riskAlerts.slice(0, 5)"
            :key="alert.id"
            class="alert-row"
            type="button"
            @click="openStudent(alert.studentId)"
          >
            <span :class="['alert-row__mark', `is-${alert.severity}`]">{{ severityLabel(alert.severity) }}</span>
            <span class="alert-row__body">
              <span class="alert-row__message">{{ alert.message }}</span>
              <span class="alert-row__suggestion">{{ alert.suggestion }}</span>
            </span>
          </button>
        </div>
        <div v-else class="empty-note">
          <el-icon><CircleCheck /></el-icon>
          <span>暂无风险预警。</span>
          <button type="button" class="empty-note__action" @click="navigate('/students')">去学生档案</button>
        </div>

        <div v-if="gapAlerts.length" class="gap-line">
          <el-icon><InfoFilled /></el-icon>
          数据缺口 {{ gapAlerts.length }} 条，建议从谈话、考勤或档案补齐。
        </div>
      </article>

      <article v-if="weeklySuggestions.length" class="home-panel home-panel--week">
        <header class="panel-head">
          <div>
            <h2>本周该做什么</h2>
            <p>按预警自动归成待办，先处理后补录</p>
          </div>
        </header>
        <div class="week-list">
          <button
            v-for="item in weeklySuggestions"
            :key="item.key"
            type="button"
            class="week-row"
            @click="navigate(item.route)"
          >
            <span :class="['week-row__mark', item.gap ? 'is-gap' : `is-${item.severity}`]" />
            <span class="week-row__main">
              <span class="week-row__title">{{ item.title }}</span>
              <span v-if="item.students.length" class="week-row__names">{{ item.students.join('、') }}{{ item.count > item.students.length ? ` 等 ${item.count} 人` : '' }}</span>
            </span>
            <span class="week-row__count">{{ item.count }} 人</span>
          </button>
        </div>
      </article>

      <article class="home-panel home-panel--talks">
        <header class="panel-head">
          <div>
            <h2>最近谈话</h2>
            <p>{{ recentTalks.length ? `最近 ${recentTalks.length} 条记录` : '还没有谈话记录' }}</p>
          </div>
          <el-button size="small" text @click="navigate('/talks')">去记录</el-button>
        </header>

        <div v-if="recentTalks.length" class="talk-list">
          <button
            v-for="talk in recentTalks"
            :key="talk.id || `${talk.studentName}-${talk.date}`"
            class="talk-row"
            type="button"
            @click="navigate('/talks')"
          >
            <span class="talk-row__name">{{ talk.studentName || '未关联学生' }}</span>
            <span class="talk-row__topic">{{ talk.topic || talk.content || '谈话记录' }}</span>
            <span class="talk-row__date">{{ talk.date || '未填日期' }}</span>
          </button>
        </div>
        <div v-else class="empty-note">
          <el-icon><ChatDotRound /></el-icon>
          <span>记录一次谈话后，这里会自动显示最近动态。</span>
          <button type="button" class="empty-note__action" @click="navigate('/talks')">记一次谈话</button>
        </div>
      </article>

      <!-- 班委端只有当前班：不展示跨班「我的班级」卡片与「全部班级」入口 -->
      <article v-if="showClassSummary" class="home-panel home-panel--classes">
        <header class="panel-head">
          <div>
            <h2>我的班级</h2>
            <p>{{ classText }}</p>
          </div>
          <el-button size="small" text @click="navigate('/students')">全部班级</el-button>
        </header>

        <div v-if="myClasses.length" class="home-class-list">
          <button
            v-for="(item, index) in myClasses.slice(0, 4)"
            :key="item.className"
            class="home-class-item"
            :class="`is-tone-${(index % 4) + 1}`"
            type="button"
            @click="focusClass(item.className)"
          >
            <span class="home-class-item__dot" />
            <span class="home-class-item__name">{{ item.className }}</span>
            <span class="home-class-item__count">{{ item.total }} 人</span>
          </button>
        </div>
        <div v-else class="empty-note">
          <el-icon><User /></el-icon>
          <span>在设置或学生档案里登记班级后，这里会出现常用入口。</span>
          <button type="button" class="empty-note__action" @click="navigate('/settings?tab=profile')">去设置班级</button>
        </div>
      </article>
    </section>

    <section v-if="store.students.length" class="quick-actions" aria-label="快捷操作">
      <button class="quick-action quick-action--primary" type="button" @click="navigate('/talks')">
        <el-icon><ChatDotRound /></el-icon>
        <span>记谈话</span>
      </button>
      <button class="quick-action" type="button" @click="navigate('/attendance')">
        <el-icon><Calendar /></el-icon>
        <span>登记考勤</span>
      </button>
      <button class="quick-action" type="button" @click="navigate('/tasks')">
        <el-icon><List /></el-icon>
        <span>建任务</span>
      </button>
      <button class="quick-action" type="button" @click="workSummaryVisible = true">
        <el-icon><Document /></el-icon>
        <span>工作总结</span>
      </button>
      <!-- 「最后一厘米」3.1：产品里最短的谈话录入路径是 AI 确认卡（一句话成卡），
           以前从首页根本看不见。这里只把它标出来，点击直达 AI 抽屉并预填话术模板。 -->
      <button
        type="button"
        class="quick-actions__hint"
        @click="askAiToRecordTalk"
      >也可以直接在 AI 助手说一句话记录</button>
    </section>

    <WorkSummaryPanel v-model="workSummaryVisible" />
    </template>
  </div>
</template>

<script setup>
/**
 * 工作台 —— L 批重写。
 *
 * 首页只保留每天真正会扫一眼的东西：问候、AI 横条、四张关键状态、
 * 今日待办、预警、最近谈话、班级入口和快捷操作。大屏图表与内嵌会话列表已撤出：
 * AI 对话走 /ai 与全局抽屉，图表口径留在各业务页，不再占用首屏。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { useFeature } from '../features/useFeature'
import { useDashboard } from '../utils/useDashboard'
import { useWorkspaceContext } from '../utils/workspaceContext'
import { isAbsent, attStartDate } from '../utils/attendanceFields'
import { toDateStr } from '../utils/dates'
import { quoteOf } from '../utils/quotes'
import { tickDependency } from '../utils/nowTick'
import { managedClasses } from '../utils/classList'
import WorkSummaryPanel from '../components/work/WorkSummaryPanel.vue'
import StudentHome from '../components/home/StudentHome.vue'
import { viewerRole } from '../features/accessControl'
import AiPromptBar from '../components/home/AiPromptBar.vue'
import DemoWorkspaceCard from '../components/home/DemoWorkspaceCard.vue'
import SetupProgress from '../components/home/SetupProgress.vue'
import { backupStateOf } from '../utils/backup'
import { generateDemoWorkspace } from '../utils/demoWorkspaceFlow'
import { buildHomeSetupSteps, shouldShowHomeSetup } from '../utils/homeSetup'
import { hasDemoData } from '../utils/demoState'
import { requestAiDock } from '../utils/ai/dockBus'

const store = useAppStore()
// 普通学生（学号进入）只看到学生首页：仅浏览公开信息 + 本人综测材料可写
const isStudent = computed(() => viewerRole() === 'student')
// 单班能力：班委端只展示当前班工作台，隐藏跨班卡片与多班统计（R8）。
const { singleClass, showClassSummary } = useWorkspaceContext()
const workspaceName = computed(() => (store.settings?.cadreWorkspace?.name || ''))
const { ok: aiChatOk } = useFeature('ai.chat')
const router = useRouter()
const workSummaryVisible = ref(false)
const demoBusy = ref(false)
const onboardingBenefits = [
  { icon: 'Calendar', title: '今日行动', desc: '待办、预警和数据缺口集中在一处' },
  { icon: 'UserFilled', title: '班级概览', desc: '人数、重点关注和最近动态一眼可见' },
  { icon: 'ChatDotRound', title: '学生画像', desc: '档案、谈话与记录自动归到同一名学生' },
  { icon: 'MagicStick', title: 'AI 助手', desc: '直接问班级、成绩、考勤和待办情况' }
]
const hasDashboardData = computed(() =>
  store.students.length > 0 ||
  todayTasks.value.length > 0 ||
  recentTalks.value.length > 0 ||
  riskAlerts.value.length > 0 ||
  myClasses.value.length > 0
)

const myClasses = computed(() => managedClasses(store))

const {
  todayDateStr,
  greeting,
  kpiItems,
  riskAlerts,
  gapAlerts,
  weeklySuggestions,
  overdueCount,
  todayTasks,
  doneTodayCount,
  recentTalks,
  prioLabel,
  toggleTask,
  isTaskOverdue,
  overdueDays
} = useDashboard(store)

const dailyQuote = computed(() => {
  tickDependency()
  return quoteOf()
})

/** 本周一～周日（本地时区），「本周考勤」卡片只数这一段 */
function currentWeekRange() {
  const now = new Date()
  const offset = (now.getDay() + 6) % 7 // 周一=0
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)
  return { from: toDateStr(monday), to: toDateStr(sunday) }
}

/**
 * 班委端单班工作台的四张关键状态（R8）：人数、本周考勤、待办、待谈话。
 * 全部只读当前班自己的数据，不出现「逾期未办 / 重点学生 / 心理危机」这类
 * 跨班汇总口径；即使数值是 0 也常驻，让工作台结构稳定。
 */
const cadreKpiItems = computed(() => {
  tickDependency()
  const week = currentWeekRange()
  const absentThisWeek = (store.attendance || []).filter(a => {
    const d = attStartDate(a)
    return d >= week.from && d <= week.to && isAbsent(a)
  }).length
  const openTasks = (store.tasks || []).filter(t => t && t.status !== 'done').length
  const pendingTalks = (store.talks || []).filter(t => t && t.followUp && !t.followUpDone).length
  return [
    {
      label: '人数',
      value: store.students.length,
      icon: 'User',
      color: 'var(--accent-ink)',
      bg: 'var(--accent-soft)',
      sub: '当前班级在册学生',
      to: '/students'
    },
    {
      label: '本周考勤',
      value: absentThisWeek,
      icon: 'Calendar',
      color: absentThisWeek > 0 ? 'var(--warn-ink)' : 'var(--text-3)',
      bg: absentThisWeek > 0 ? 'var(--warn-soft)' : 'var(--card-2)',
      sub: '本周缺勤人次',
      to: '/attendance'
    },
    {
      label: '待办',
      value: openTasks,
      icon: 'List',
      color: 'var(--info-ink)',
      bg: 'var(--info-soft)',
      sub: '未完成任务',
      to: '/tasks'
    },
    {
      label: '待谈话',
      value: pendingTalks,
      icon: 'ChatDotRound',
      color: pendingTalks > 0 ? 'var(--warn-ink)' : 'var(--text-3)',
      bg: pendingTalks > 0 ? 'var(--warn-soft)' : 'var(--card-2)',
      sub: '待回访谈话',
      to: '/talks'
    }
  ]
})

const visibleKpiItems = computed(() => {
  // U-8：两端统一常驻四卡——0 值也显示，给次级动作；不再只展示非零项。
  if (singleClass) return cadreKpiItems.value
  return kpiItems.value
})

// T-9：备份健康提醒——失败告警，或超过 30 天没备份给温和提醒。
const backupNotice = computed(() => {
  const backup = backupStateOf(store.settings)
  if (backup.failing) return '最近一次备份失败了，点击去设置检查备份'
  if (backup.lastBackupAt) {
    const days = Math.floor((Date.now() - new Date(backup.lastBackupAt).getTime()) / 86400000)
    if (days >= 30) return `已经 ${days} 天没有备份，建议尽快备份一次`
  }
  return ''
})

/** 继续搭建：只从真实数据推导；演示工作区不催「补真实资料」。 */
const setupSteps = computed(() => buildHomeSetupSteps(store, { singleClass }))
const setupVisible = computed(() => !hasDemoData(store) && shouldShowHomeSetup(store, { singleClass }))
const demoActive = computed(() => hasDemoData(store))

/** 首次使用：两个版本各自的三步，避免班委端出现「补充成绩」这种不适用的引导。 */
const onboardingSteps = computed(() => (
  singleClass
    ? ['核对本班信息与班级职务', '导入本班学生名单', '录一次考勤或记一次谈话']
    : ['导入学生名单', '补充成绩与课表', '日常记录随时补']
))

const todoText = computed(() => {
  const done = doneTodayCount.value
  const total = done + todayTasks.value.length
  if (!total) return '今日无待办'
  // 勾完最后一件事后不显示“0 项”，给一句收尾（「最后一厘米」3.2）。
  if (!todayTasks.value.length) return '今天的事都办完了'
  const base = overdueCount.value > 0
    ? `${overdueCount.value} 项逾期需处理`
    : `${todayTasks.value.length} 项 · 无逾期`
  return done > 0 ? `已完成 ${done}/${total} · ${base}` : base
})

/**
 * 「最后一厘米」3.1：首页「记谈话」的最短路径提示。
 * 不加新逻辑，只把既有能力（AI 确认卡）标到用户看得见的地方——预填模板，
 * 用户接着补学生名/时长即可，最终仍走既有「AI 写提案 → 确认 → mutation」流程。
 */
function askAiToRecordTalk() {
  requestAiDock('记一次谈话：<学生姓名>，<时长>分钟，主题是……')
}

const alertText = computed(() => {
  const risk = riskAlerts.value
  const gap = gapAlerts.value.length
  if (!risk.length && !gap) return '暂无预警'
  const critical = risk.filter(a => a.severity === 'critical').length
  const parts = []
  if (risk.length) parts.push(`风险 ${risk.length}${critical > 0 ? ` · 高 ${critical}` : ''}`)
  if (gap) parts.push(`缺口 ${gap}`)
  return parts.join(' · ')
})

const classText = computed(() =>
  myClasses.value.length
    ? `${myClasses.value.length} 个班 · ${store.students.length} 名学生`
    : '尚未登记班级'
)

function navigate(path) {
  if (!path) return
  router.push(path)
}

function kpiSub(item) {
  if (item.sub) return item.sub
  if (typeof item.trend !== 'number') return item.to ? '点击查看明细' : '当前状态'
  if (item.trend === 0) return '与上月持平'
  return item.trend > 0 ? `较上月 +${item.trend}%` : `较上月 ${item.trend}%`
}

function taskTone(task) {
  return isTaskOverdue(task) ? 'is-danger' : task.dueDate ? 'is-normal' : 'is-muted'
}

function taskDueText(task) {
  if (isTaskOverdue(task)) return `逾期 ${overdueDays(task)} 天`
  if (task.dueDate) return `截止 ${task.dueDate}`
  return '未设截止'
}

function severityLabel(severity) {
  if (severity === 'critical') return '高'
  if (severity === 'warning') return '中'
  return '提示'
}

function openStudent(id) {
  if (id) store.openGlobalProfile(id)
}

function focusClass(className) {
  store.classFocus = { className, at: Date.now() }
  navigate('/students')
}

function openImportGuide() {
  router.push('/import-center')
}

async function startDemo() {
  if (demoBusy.value) return
  demoBusy.value = true
  try {
    await generateDemoWorkspace(store, singleClass && workspaceName.value
      ? { studentCount: 40, classNames: [workspaceName.value] }
      : {})
  } finally {
    demoBusy.value = false
  }
}

onMounted(() => {
  if (!store.dbReady) store.initStore()
})
</script>

<style scoped>
.home-view {
  width: 100%;
  max-width: var(--content-max-wide);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.home-brief {
  padding: 4px 2px 2px;
}
.home-brief__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin-bottom: 6px;
}

.home-brief__date {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 2px 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
  background: var(--card-2);
  color: var(--text-3);
  font-size: 12.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.home-brief__greeting {
  margin: 0;
  font-size: clamp(24px, 2vw, 30px);
  font-weight: 650;
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: var(--text-1);
}

.home-brief__quote {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--text-3);
}

.home-brief__by {
  color: var(--text-mute);
  white-space: nowrap;
}

.home-onboarding {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(280px, .8fr);
  gap: 0;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 22px;
  box-shadow: var(--sh-sm);
  overflow: hidden;
}

.home-onboarding__main {
  padding: 34px 36px 32px;
}

.home-eyebrow {
  margin: 0 0 10px;
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .12em;
}

.home-onboarding__main h2 {
  margin: 0;
  color: var(--text-1);
  font-size: clamp(24px, 2vw, 30px);
  font-weight: 650;
  line-height: 1.28;
  letter-spacing: -0.02em;
}

.home-onboarding__desc {
  max-width: 620px;
  margin: 10px 0 0;
  color: var(--text-2);
  font-size: 14px;
  line-height: 1.7;
}

.home-onboarding__steps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  margin: 22px 0 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  color: var(--text-2);
}
.home-onboarding__steps li {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.home-onboarding__steps span {
  color: var(--accent-ink);
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.home-onboarding__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 26px;
}
.home-onboarding__demo { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.home-onboarding__demo-hint { color: var(--text-mute); font-size: var(--fs-2xs); line-height: 1.4; }
.home-text-action {
  padding: 4px 2px;
  border: 0;
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.home-text-action:hover { color: var(--accent-ink); text-decoration: underline; }

.home-onboarding__preview {
  padding: 30px 28px;
  background: var(--bg-sunken);
  border-left: 1px solid var(--line);
}
.home-onboarding__preview-title {
  margin: 0 0 18px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}
.home-benefit {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 0;
  border-top: 1px solid var(--line-2);
}
.home-benefit:first-of-type { border-top: 0; padding-top: 0; }
.home-benefit__icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  border-radius: 10px;
  background: var(--card);
  border: 1px solid var(--line);
  color: var(--accent-ink);
}
.home-benefit strong {
  display: block;
  color: var(--text-1);
  font-size: 13.5px;
  font-weight: 600;
}
.home-benefit small {
  display: block;
  margin-top: 3px;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.55;
}

.ws-cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.ws-backup-note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 8px 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  font-size: var(--fs-sm);
  cursor: pointer;
  text-align: left;
}
.ws-backup-note:hover { border-color: var(--accent-line); color: var(--text-1); }

.ws-cap {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 100px;
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
  text-align: left;
  cursor: pointer;
  box-shadow: none;
  transition: background var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease);
}

.ws-cap:hover {
  border-color: var(--accent-line);
  background: var(--card-2);
}

.ws-cap__icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--r-sm);
  font-size: 18px;
}

.ws-cap__body {
  min-width: 0;
  display: grid;
  gap: 3px;
}

.ws-cap__label {
  font-size: 12px;
  color: var(--text-3);
}

.ws-cap__value {
  font-size: 26px;
  font-weight: 700;
  color: var(--text-1);
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.ws-cap__sub {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.home-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.18fr) minmax(0, .82fr);
  gap: 16px;
}

.home-panel {
  min-width: 0;
  padding: 20px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: none;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.panel-head h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  color: var(--text-1);
}

.panel-head p {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--text-3);
}

.task-list,
.alert-list,
.talk-list,
.class-list {
  display: grid;
  gap: 8px;
}

.task-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 10px;
  border-radius: var(--r-sm);
  background: var(--card-2);
}

.task-row__main {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.task-row__title,
.alert-row__message,
.talk-row__topic {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-1);
}

.task-row__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-3);
}

.task-row__due.is-danger {
  color: var(--danger-ink);
}

.task-row__due.is-muted {
  color: var(--text-mute);
}

.alert-row,
.talk-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: var(--card-2);
  cursor: pointer;
  text-align: left;
}

.alert-row:hover,
.talk-row:hover,
.class-pill:hover,
.quick-action:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.alert-row__mark {
  flex: none;
  min-width: 34px;
  height: 24px;
  display: inline-grid;
  place-items: center;
  border-radius: var(--r-pill);
  font-size: 12px;
  font-weight: 700;
  color: var(--info-ink);
  background: var(--info-soft);
}

.alert-row__mark.is-critical {
  color: var(--danger-ink);
  background: var(--danger-soft);
}

.alert-row__mark.is-warning {
  color: var(--warn-ink);
  background: var(--warn-soft);
}

.alert-row__body {
  min-width: 0;
  display: grid;
  gap: 2px;
}

.alert-row__suggestion,
.talk-row__date {
  font-size: 12px;
  color: var(--text-3);
}

.gap-line {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding: 9px 10px;
  border-radius: var(--r-sm);
  color: var(--info-ink);
  background: var(--info-soft);
  font-size: 12px;
}

.week-list { display: flex; flex-direction: column; gap: 8px; }
.week-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  text-align: left;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  cursor: pointer;
}
.week-row:hover { background: var(--card-2); }
.week-row__mark { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--info-ink); }
.week-row__mark.is-critical { background: var(--danger); }
.week-row__mark.is-warning { background: var(--warn); }
.week-row__mark.is-gap { background: var(--text-3); }
.week-row__main { min-width: 0; display: grid; gap: 2px; flex: 1; }
.week-row__title { font-size: 13px; color: var(--text-1); }
.week-row__names {
  font-size: 12px; color: var(--text-3);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.week-row__count { font-size: 12px; color: var(--text-2); flex: none; }

.talk-row {
  display: grid;
  grid-template-columns: minmax(4em, auto) minmax(0, 1fr) auto;
}

.talk-row__name {
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.home-class-list {
  display: grid;
  gap: 8px;
}
.home-class-item {
  --class-tone: var(--tone-blue);
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: var(--card-2);
  color: var(--text-2);
  text-align: left;
  cursor: pointer;
}
.home-class-item.is-tone-1 { --class-tone: var(--tone-blue); }
.home-class-item.is-tone-2 { --class-tone: var(--tone-teal); }
.home-class-item.is-tone-3 { --class-tone: var(--tone-sand); }
.home-class-item.is-tone-4 { --class-tone: var(--tone-lavender); }
.home-class-item:hover {
  border-color: var(--line);
  background: var(--card);
}
.home-class-item__dot {
  width: 8px;
  height: 8px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--class-tone);
}
.home-class-item__name {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-1);
}
.home-class-item__count {
  color: var(--text-3);
  font-size: 12px;
  white-space: nowrap;
}

.empty-note {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 72px;
  padding: 14px;
  color: var(--text-3);
  background: var(--card-2);
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  font-size: 13px;
}

.empty-note__action {
  margin-left: auto;
  flex: none;
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.empty-note__action:hover {
  text-decoration: underline;
}

.quick-actions {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.quick-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 50px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
  color: var(--text-2);
  font-weight: 600;
  cursor: pointer;
}

.quick-action--primary {
  border-color: var(--accent-line);
  background: var(--card-2);
  color: var(--accent-ink);
}

/* 「最后一厘米」3.1：最短路径提示（整行、轻量、不是第 5 个主按钮）。 */
.quick-actions__hint {
  grid-column: 1 / -1;
  justify-self: start;
  margin: 2px 2px 0;
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--text-3);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.quick-actions__hint:hover,
.quick-actions__hint:focus-visible {
  color: var(--accent);
  text-decoration: underline;
}

@media (max-width: 1200px) {
  .ws-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .home-onboarding {
    grid-template-columns: 1fr;
  }
  .home-onboarding__preview {
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}

@media (max-width: 900px) {
  .home-grid {
    grid-template-columns: 1fr;
  }

  .ws-cards,
  .quick-actions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .home-onboarding__main,
  .home-onboarding__preview {
    padding: 24px 20px;
  }
  .home-onboarding__actions,
  .home-onboarding__actions .el-button {
    width: 100%;
  }

  .ws-cards,
  .quick-actions {
    grid-template-columns: 1fr;
  }
}
</style>
