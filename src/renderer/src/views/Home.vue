/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="home-view">
    <section class="home-brief">
      <div class="home-brief__date">
        <span class="home-brief__day">{{ dateParts.day }}</span>
        <span class="home-brief__meta">{{ dateParts.meta }}</span>
      </div>
      <div class="home-brief__main">
        <p class="home-brief__greeting">{{ greeting }}，{{ store.settings?.userName || '今天也辛苦了' }}</p>
        <p class="home-brief__quote">{{ dailyQuote.text }}</p>
        <p class="home-brief__by">{{ dailyQuote.by }}</p>
      </div>
      <div class="home-brief__actions">
        <el-button v-if="!store.students.length" size="small" :loading="demoBusy" @click="generateDemo">
          <el-icon><MagicStick /></el-icon>
          生成演示数据
        </el-button>
        <el-button v-if="demoActive" size="small" plain :loading="demoBusy" @click="clearDemo">
          <el-icon><Delete /></el-icon>
          清除演示数据
        </el-button>
      </div>
    </section>

    <el-alert
      v-if="demoActive"
      class="demo-banner"
      type="warning"
      :closable="false"
      show-icon
      title="当前包含演示数据"
    >
      <span class="demo-banner__text">
        演示记录会参与统计；清理只删除带 <code>source: demo</code> 标记的记录，你自己录入的数据不受影响。
      </span>
      <el-button link type="primary" size="small" :loading="demoBusy" @click="clearDemo">立即清除演示数据</el-button>
    </el-alert>

    <section v-if="store.students.length === 0" class="onboard-banner">
      <div class="onboard-text">
        <div class="onboard-title">还没有学生档案，先把名单搬进来</div>
        <div class="onboard-desc">填好学校与班级，下载模板，导入名单后工作台会自动亮起。</div>
      </div>
      <div class="onboard-actions">
        <el-button @click="$router.push('/settings')">
          <el-icon><Setting /></el-icon>
          ① 填学校与班级
        </el-button>
        <el-button @click="downloadStudentTemplate">
          <el-icon><Download /></el-icon>
          ② 下载模板
        </el-button>
        <el-button type="primary" @click="openImportGuide">
          <el-icon><Upload /></el-icon>
          ③ 导入名单
        </el-button>
      </div>
    </section>

    <AiPromptBar />

    <section class="ws-cards" aria-label="工作台关键状态">
      <button
        v-for="item in kpiItems"
        :key="item.label"
        class="ws-cap"
        type="button"
        @click="navigate(item.to)"
      >
        <span class="ws-cap__icon" :style="{ color: item.color, backgroundColor: item.bg }">
          <el-icon><component :is="item.icon" /></el-icon>
        </span>
        <span class="ws-cap__body">
          <span class="ws-cap__label">{{ item.label }}</span>
          <span class="ws-cap__value">{{ item.value }}</span>
          <span class="ws-cap__sub">{{ kpiSub(item) }}</span>
        </span>
      </button>
    </section>

    <section class="home-grid">
      <article class="home-panel home-panel--tasks">
        <header class="panel-head">
          <div>
            <h2>今日待办</h2>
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
        </div>

        <div v-if="gapAlerts.length" class="gap-line">
          <el-icon><InfoFilled /></el-icon>
          数据缺口 {{ gapAlerts.length }} 条，建议从谈话、考勤或档案补齐。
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
        </div>
      </article>

      <article class="home-panel home-panel--classes">
        <header class="panel-head">
          <div>
            <h2>我的班级</h2>
            <p>{{ classText }}</p>
          </div>
          <el-button size="small" text @click="navigate('/students')">学生档案</el-button>
        </header>

        <div v-if="myClasses.length" class="class-list">
          <button
            v-for="item in myClasses.slice(0, 8)"
            :key="item.className"
            class="class-pill"
            type="button"
            @click="focusClass(item.className)"
          >
            <span>{{ item.className }}</span>
            <strong>{{ item.total }}</strong>
          </button>
        </div>
        <div v-else class="empty-note">
          <el-icon><User /></el-icon>
          <span>在设置或学生档案里登记班级后，这里会出现常用入口。</span>
        </div>
      </article>
    </section>

    <section class="quick-actions" aria-label="快捷操作">
      <button class="quick-action" type="button" @click="navigate('/talks')">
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
    </section>

    <WorkSummaryPanel v-model="workSummaryVisible" />
  </div>
</template>

<script setup>
/**
 * 工作台 —— L 批重写。
 *
 * 首页只保留每天真正会扫一眼的东西：问候、AI 横条、五张关键状态、
 * 今日待办、预警、最近谈话、班级入口和快捷操作。大屏图表与内嵌会话列表已撤出：
 * AI 对话走 /ai 与全局抽屉，图表口径留在各业务页，不再占用首屏。
 */
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { hasDemoData } from '../utils/demoState'
import { useDashboard } from '../utils/useDashboard'
import { quoteOf } from '../utils/quotes'
import { tickDependency } from '../utils/nowTick'
import { managedClasses } from '../utils/classList'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import WorkSummaryPanel from '../components/work/WorkSummaryPanel.vue'
import AiPromptBar from '../components/home/AiPromptBar.vue'

const store = useAppStore()
const router = useRouter()
const workSummaryVisible = ref(false)

const demoActive = computed(() => hasDemoData(store))
const demoBusy = ref(false)
const myClasses = computed(() => managedClasses(store).map(c => ({ className: c.className, total: c.total })))

const {
  greeting,
  kpiItems,
  riskAlerts,
  gapAlerts,
  overdueCount,
  todayTasks,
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

const dateParts = computed(() => {
  tickDependency()
  const d = new Date()
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  return {
    day: String(d.getDate()).padStart(2, '0'),
    meta: `${d.getFullYear()}年${d.getMonth() + 1}月 · 星期${weekdays[d.getDay()]}`
  }
})

const todoText = computed(() => {
  if (!todayTasks.value.length) return '今日无待办'
  return overdueCount.value > 0
    ? `${overdueCount.value} 项逾期需处理`
    : `${todayTasks.value.length} 项 · 无逾期`
})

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

function downloadStudentTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.students)) ElMessage.success('模板已下载，照表头填好后再回来导入')
}

function openImportGuide() {
  router.push({ path: '/students', query: { import: '1' } })
}

async function generateDemo() {
  try {
    await ElMessageBox.confirm(
      '将清空现有数据并生成 240 名学生、8 个班级的演示数据，确定继续吗？',
      '生成演示数据',
      { type: 'warning', confirmButtonText: '确定生成', cancelButtonText: '取消' }
    )
  } catch (_) {
    // 用户取消：不是错误，不提示
    return
  }
  demoBusy.value = true
  try {
    await nextTick() // 先让 busy 文案画出来，再执行同步重计算
    const { generateDemoData } = await import('../utils/demo')
    const result = generateDemoData(store, { studentCount: 240 })
    const v = result.validation || {}
    const stats = v.stats || {}
    const base = `已生成 ${result.students} 名学生（8 个班级）、${result.scores} 条成绩`
    if (v.problems && v.problems.length) {
      ElMessage.warning(`${base}；自检发现 ${v.problems.length} 处异常，详见控制台`)
    } else {
      ElMessage.success(`${base} · 宿舍满员率 ${stats.dormFullRate ?? '-'}% · 混宿 ${stats.mixedDorms ?? 0} 间 · 多轮考试科目 ${stats.multiExamSubjects ?? 0} 门`)
    }
  } catch (e) {
    ElMessage.error(`生成演示数据失败：${(e && e.message) || e}`)
    console.warn('[示例数据] 生成失败：', e)
  } finally {
    demoBusy.value = false
  }
}

async function clearDemo() {
  try {
    await ElMessageBox.confirm(
      '将删除所有标记为「演示」的记录（学生档案及其关联记录），你自己录入的数据不会受影响。确定继续吗？',
      '清除演示数据',
      { type: 'warning', confirmButtonText: '确定清除', cancelButtonText: '取消' }
    )
  } catch (_) {
    // 用户取消：不是错误，不提示
    return
  }
  demoBusy.value = true
  try {
    await nextTick()
    const { clearDemoData } = await import('../utils/demo')
    const { total } = clearDemoData(store)
    if (!total) {
      ElMessage.info('没有找到演示数据（可能已经清理过了）')
      return
    }
    ElMessage.success(`已清除 ${total} 条演示记录`)
  } catch (e) {
    ElMessage.error(`清除演示数据失败：${(e && e.message) || e}`)
    console.warn('[示例数据] 清除失败：', e)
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
  max-width: 1400px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.home-brief {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  padding: 16px 18px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-xs);
}

.home-brief__date {
  width: 76px;
  min-height: 76px;
  display: grid;
  place-items: center;
  align-content: center;
  border-radius: var(--r-md);
  background: var(--accent-soft);
  color: var(--accent-ink);
  border: 1px solid var(--accent-line);
}

.home-brief__day {
  font-size: 30px;
  font-weight: 800;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.home-brief__meta {
  margin-top: 6px;
  font-size: 11px;
  color: var(--text-3);
  white-space: nowrap;
}

.home-brief__main {
  min-width: 0;
}

.home-brief__greeting {
  margin: 0 0 6px;
  font-size: 17px;
  font-weight: 700;
  color: var(--text-1);
}

.home-brief__quote {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--text-2);
}

.home-brief__by {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--text-3);
}

.home-brief__actions,
.onboard-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.demo-banner__text {
  margin-right: 8px;
}

.onboard-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 14px 18px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-line);
  border-radius: var(--r-md);
}

.onboard-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-1);
}

.onboard-desc {
  margin-top: 4px;
  font-size: 13px;
  color: var(--text-3);
}

.ws-cards {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
}

.ws-cap {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 96px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
  text-align: left;
  cursor: pointer;
  box-shadow: var(--sh-xs);
  transition: border-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease), transform var(--dur-fast) var(--ease);
}

.ws-cap:hover {
  border-color: var(--accent-line);
  box-shadow: var(--sh);
  transform: translateY(-1px);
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
  font-size: 24px;
  font-weight: 800;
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
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 14px;
}

.home-panel {
  min-width: 0;
  padding: 16px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-xs);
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
  font-size: 16px;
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

.talk-row {
  display: grid;
  grid-template-columns: minmax(4em, auto) minmax(0, 1fr) auto;
}

.talk-row__name {
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.class-list {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.class-pill {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: var(--card-2);
  color: var(--text-1);
  cursor: pointer;
}

.class-pill span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.class-pill strong {
  font-variant-numeric: tabular-nums;
}

.empty-note {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 72px;
  padding: 14px;
  color: var(--text-3);
  background: var(--card-2);
  border: 1px dashed var(--line);
  border-radius: var(--r-sm);
  font-size: 13px;
}

.quick-actions {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.quick-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 48px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
  color: var(--text-2);
  font-weight: 700;
  cursor: pointer;
}

@media (max-width: 1200px) {
  .ws-cards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .home-brief,
  .home-grid {
    grid-template-columns: 1fr;
  }

  .home-brief__actions {
    justify-content: flex-start;
  }

  .ws-cards,
  .quick-actions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .ws-cards,
  .quick-actions,
  .class-list {
    grid-template-columns: 1fr;
  }
}
</style>
