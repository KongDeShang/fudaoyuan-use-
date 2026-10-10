/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="home-view">
    <!-- 顶部精简栏：问候 + 日期 + 演示数据（不再堆大数字） -->
    <div class="home-top">
      <div class="home-top__text">
        <h1 class="home-title">{{ greeting }}，教育工作台</h1>
        <p class="home-date">{{ todayDateStr }}</p>
      </div>
      <div class="home-top__actions">
        <el-button size="small" round @click="generateDemo">
          <el-icon><MagicStick /></el-icon> 生成示例数据
        </el-button>
        <el-button v-if="demoActive" size="small" round plain @click="clearDemo">
          <el-icon><Delete /></el-icon> 清除示例数据
        </el-button>
      </div>
    </div>

    <!-- 演示数据常驻标识：提醒"屏幕上的数字里有一部分是编的"。 -->
    <el-alert
      v-if="demoActive"
      class="demo-banner"
      type="warning"
      :closable="false"
      show-icon
      title="当前包含示例数据"
    >
      <span class="demo-banner__text">
        生成示例数据时写入的记录都带 <code>source: demo</code> 标记，它们会和你的真实记录混在一起统计。
        清理只删除这些示例记录，你自己录入的不受影响。
      </span>
      <el-button link type="primary" size="small" @click="clearDemo">立即清除示例数据</el-button>
    </el-alert>

    <!-- 首次使用引导：还没有学生档案时的上手入口。 -->
    <div v-if="store.students.length === 0" class="onboard-banner">
      <div class="onboard-text">
        <div class="onboard-title">还没有学生档案，三步把名单搬进来 👋</div>
        <div class="onboard-desc">
          先把学校与班级填好，下载模板照着填，再一次性导入 —— 几百人也不用一条一条敲。
        </div>
      </div>
      <div class="onboard-actions">
        <el-button @click="$router.push('/settings')">
          <el-icon><Setting /></el-icon> ① 填学校与班级
        </el-button>
        <el-button @click="downloadStudentTemplate">
          <el-icon><Download /></el-icon> ② 下载模板
        </el-button>
        <el-button type="primary" @click="openImportGuide">
          <el-icon><Upload /></el-icon> ③ 导入名单
        </el-button>
      </div>
    </div>

    <!-- AI 助手：首页主视觉，凸显这是一个 AI 项目。 -->
    <section class="ai-hero">
      <div class="ai-hero__head">
        <div class="ai-hero__badge">
          <el-icon><MagicStick /></el-icon>
          <span>AI 助手</span>
        </div>
        <span class="ai-hero__sub">直接问：学生信息、统计数据、工作建议 —— 全程本机计算，数据不出电脑</span>
      </div>
      <div class="ai-hero__panel">
        <AiChatPanel />
      </div>
    </section>

    <!-- 今日概览：精简工作模块（简约，不堆大数字） -->
    <section class="overview">
      <el-row :gutter="16">
        <el-col :xs="24" :sm="24" :md="16">
          <!-- 今日待办 -->
          <el-card class="overview-card" shadow="never">
            <template #header>
              <div class="card-header">
                <div class="card-header__left">
                  <span class="card-title">今日待办</span>
                  <span class="card-subtitle">{{ todayDateStr }}</span>
                </div>
                <div class="card-header__right">
                  <el-tag v-if="overdueCount > 0" type="danger" size="small" effect="dark">逾期 {{ overdueCount }}</el-tag>
                  <el-tag v-else type="success" size="small" effect="plain">无逾期</el-tag>
                  <el-tag type="info" size="small" effect="plain">待处理 {{ todayTasks.length }}</el-tag>
                  <el-button link size="small" @click="$router.push('/tasks')">查看全部</el-button>
                </div>
              </div>
            </template>
            <div v-if="todayTasks.length" class="task-list">
              <div
                v-for="task in todayTasks.slice(0, 5)"
                :key="task.id"
                class="task-item"
                :class="{ 'task-item--done': task.status === 'done', 'task-item--overdue': isTaskOverdue(task) }"
              >
                <el-checkbox
                  :model-value="task.status === 'done'"
                  :aria-label="task.title"
                  @change="toggleTask(task)"
                />
                <div class="task-info">
                  <div class="task-title">{{ task.title }}</div>
                  <div class="task-meta">
                    <StatusBadge
                      :label="prioLabel(task.priority)"
                      :variant="prioVariant(task.priority)"
                      size="small"
                    />
                    <span v-if="task.dueDate" class="task-date" :class="{ 'text-danger': isTaskOverdue(task) }">
                      {{ task.dueDate }}<template v-if="isTaskOverdue(task)">（逾期 {{ overdueDays(task) }} 天）</template>
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <EmptyState v-else icon="CircleCheck" title="今天没有到期事项，状态不错" description="">
              <el-button type="primary" size="small" @click="$router.push('/tasks')">
                <el-icon><Plus /></el-icon> 新建任务
              </el-button>
            </EmptyState>
          </el-card>

          <!-- AI 预警（精简：只留列表，去掉 14 日趋势图） -->
          <el-card v-if="alerts.length" class="overview-card alert-card" shadow="never">
            <template #header>
              <div class="card-header">
                <div class="card-header__left">
                  <span class="card-title">AI 预警</span>
                  <span class="card-subtitle">高 {{ criticalCount }} · 中 {{ warningCount }} · 共 {{ alerts.length }}</span>
                </div>
                <el-button link size="small" @click="$router.push('/warnhelp')">查看全部</el-button>
              </div>
            </template>
            <div class="alert-list">
              <div
                v-for="alert in displayedAlerts"
                :key="alert.id"
                class="alert-item"
                :class="`alert-item--${alert.severity}`"
              >
                <div class="alert-icon">
                  <el-icon v-if="alert.severity === 'critical'" color="var(--danger)"><Warning /></el-icon>
                  <el-icon v-else-if="alert.severity === 'warning'" color="var(--warn)"><Warning /></el-icon>
                  <el-icon v-else color="var(--info)"><InfoFilled /></el-icon>
                </div>
                <div class="alert-content">
                  <div class="alert-title">{{ alert.message }}</div>
                  <div v-if="alert.suggestion" class="alert-suggestion">{{ alert.suggestion }}</div>
                </div>
              </div>
            </div>
            <div class="alert-footer">
              <span class="tiny">规则引擎自动扫描（{{ ruleCount }} 类规则命中），仅供参考，请以辅导员实际了解为准。</span>
            </div>
          </el-card>
        </el-col>

        <el-col :xs="24" :sm="24" :md="8">
          <!-- 我的班级（精简成入口 chips） -->
          <el-card v-if="myClasses.length" class="overview-card" shadow="never">
            <template #header>
              <div class="card-header">
                <div class="card-header__left">
                  <span class="card-title">我的班级</span>
                  <span class="card-subtitle">{{ myClasses.length }} 个班</span>
                </div>
                <el-button link type="primary" size="small" @click="$router.push('/students')">去学生 ▸</el-button>
              </div>
            </template>
            <div class="class-chips">
              <button v-for="c in myClasses" :key="c.className" class="class-chip" @click="openClass(c.className)">
                <span class="class-chip__name">{{ c.className }}</span>
                <span class="class-chip__count">{{ c.total }}</span>
              </button>
            </div>
          </el-card>

          <!-- 快速记录 -->
          <el-card class="overview-card" shadow="never">
            <template #header>
              <span class="card-title">快速记录</span>
            </template>
            <div class="quick-grid">
              <el-button class="quick-btn" @click="$router.push('/tasks')">
                <el-icon><List /></el-icon> 新建任务
              </el-button>
              <el-button class="quick-btn" @click="$router.push('/talks')">
                <el-icon><ChatDotRound /></el-icon> 记一次谈话
              </el-button>
              <el-button class="quick-btn" @click="$router.push('/students')">
                <el-icon><User /></el-icon> 新增学生
              </el-button>
              <el-button class="quick-btn" @click="workSummaryVisible = true">
                <el-icon><Document /></el-icon> 生成工作总结
              </el-button>
            </div>
          </el-card>
        </el-col>
      </el-row>
    </section>

    <!-- 工作总结生成面板（1.3）：必须待在这个 .home-view **里面** ——
         路由视图须保持单根（tests/singleRootViews.test.js），它自己 teleport 到 body。 -->
    <WorkSummaryPanel v-model="workSummaryVisible" />
  </div>
</template>

<script setup>
/**
 * 首页 —— AI 主视觉的简约数据大屏。
 *
 * 本轮重构（1.4）：
 *   · 移除：学生分布环形图、工作趋势折线、数据洞察、顶部 KPI 大数字、预警 14 日趋势
 *   · 主视觉：把 AI 助手对话（AiChatPanel）提到首页正中，凸显"这是 AI 项目"
 *   · 下方只留精简工作模块：我的班级 / 今日待办 / AI 预警 / 快速记录
 * 所有统计口径仍在 composables/useDashboard.js（可单测），本组件只负责摆卡片。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { generateDemoData, clearDemoData, hasDemoData } from '../utils/demo'
import { useDashboard } from '../utils/useDashboard'
import { managedClasses } from '../utils/classList'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import WorkSummaryPanel from '../components/work/WorkSummaryPanel.vue'
import AiChatPanel from '../components/ai/AiChatPanel.vue'

const store = useAppStore()
const router = useRouter()
const workSummaryVisible = ref(false)

/** 库里还有示例数据 → 显示常驻标识与「清除示例数据」入口（见 utils/demo.js 的标记约定） */
const demoActive = computed(() => hasDemoData(store))

/**
 * 我的班级（精简成入口 chips）：设置里登记的 ∪ 学生表里出现过的（见 utils/classList.js）。
 */
const myClasses = computed(() => managedClasses(store).map(c => ({ className: c.className, total: c.total })))

/** 点班级 chip → 去学生页并直接落到这个班（Students.vue 消费 classFocus 信号） */
function openClass(className) {
  store.requestClassFocus(className)
  router.push('/students')
}

/** 空库引导第 ② 步：把学生名单模板存到下载目录。 */
function downloadStudentTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.students)) ElMessage.success('模板已下载，照表头填好后再回来导入')
}

/** 空库引导第 ③ 步：去学生名单页并把导入对话框直接打开（那边消费 ?import=1） */
function openImportGuide() {
  router.push({ path: '/students', query: { import: '1' } })
}

async function generateDemo() {
  try {
    await ElMessageBox.confirm(
      '将清空现有数据并生成 240 名学生、8 个班级的演示数据，确定继续吗？',
      '生成示例数据',
      { type: 'warning', confirmButtonText: '确定生成', cancelButtonText: '取消' }
    )
    const result = generateDemoData(store, { studentCount: 240 })
    const v = result.validation || {}
    const stats = v.stats || {}
    const base = `已生成 ${result.students} 名学生（8 个班级）、${result.scores} 条成绩`
    if (v.problems && v.problems.length) {
      ElMessage.warning(`${base}；自检发现 ${v.problems.length} 处异常，详见控制台`)
    } else {
      ElMessage.success(`${base} · 宿舍满员率 ${stats.dormFullRate ?? '-'}% · 混宿 ${stats.mixedDorms ?? 0} 间 · 多轮考试科目 ${stats.multiExamSubjects ?? 0} 门`)
    }
  } catch (_) {}
}

async function clearDemo() {
  try {
    await ElMessageBox.confirm(
      '将删除所有标记为「示例」的记录（学生档案及其关联记录），你自己录入的数据不会受影响。确定继续吗？',
      '清除示例数据',
      { type: 'warning', confirmButtonText: '确定清除', cancelButtonText: '取消' }
    )
    const { total } = clearDemoData(store)
    if (!total) {
      ElMessage.info('没有找到示例数据（可能已经清理过了）')
      return
    }
    ElMessage.success(`已清除 ${total} 条示例记录`)
  } catch (_) {}
}

const {
  greeting,
  todayDateStr,
  alerts,
  ruleCount,
  criticalCount,
  warningCount,
  displayedAlerts,
  todayTasks,
  isTaskOverdue,
  overdueCount,
  overdueDays,
  prioLabel,
  prioVariant,
  toggleTask
} = useDashboard(store)

// App.vue 的外壳已经在 onMounted 里初始化过一次，这里必须带同样的守卫。
onMounted(() => {
  if (!store.dbReady) store.initStore()
})
</script>

<style scoped>
.home-view {
  max-width: 1400px;
  margin: 0 auto;
}

/* ===== 顶部精简栏 ===== */
.home-top {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 18px;
}
.home-title {
  font-size: 22px;
  font-weight: 700;
  margin: 0 0 4px;
  color: var(--text-1);
  letter-spacing: .5px;
}
.home-date {
  font-size: 13px;
  color: var(--text-3);
  margin: 0;
}
.home-top__actions {
  display: flex;
  gap: 8px;
}

.demo-banner { margin: 12px 0 0; }
.demo-banner__text { margin-right: 8px; }

/* 首次使用引导 */
.onboard-banner {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  flex-wrap: wrap;
  padding: 14px 20px; margin-bottom: 18px;
  background: linear-gradient(135deg, var(--accent-soft, rgba(107,138,255,0.12)), rgba(34,211,238,0.08));
  border: 1px solid var(--accent-line);
  border-radius: var(--r-sm, 10px);
}
.onboard-title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.onboard-desc { font-size: 13px; color: var(--text-3); margin-top: 4px; }
.onboard-actions { display: flex; gap: 8px; flex-wrap: wrap; }

/* ===== AI 助手主视觉 ===== */
.ai-hero {
  margin-bottom: 20px;
  padding: 18px 18px 16px;
  border-radius: var(--r-lg, 18px);
  border: 1px solid var(--line-2, #ececec);
  background: linear-gradient(160deg, rgba(107,138,255,0.06), rgba(34,211,238,0.04) 60%, rgba(255,255,255,0));
}
.ai-hero__head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.ai-hero__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--accent, #6B8AFF);
}
.ai-hero__sub {
  font-size: 13px;
  color: var(--text-3);
}
.ai-hero__panel {
  height: 520px;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  overflow: hidden;
  background: var(--card);
  box-shadow: 0 4px 24px rgba(31, 45, 99, 0.06);
}
.ai-hero__panel :deep(.ai-panel) {
  height: 100%;
}

/* ===== 今日概览：精简模块 ===== */
.overview {
  margin-bottom: 20px;
}
.overview-card {
  margin-bottom: 16px;
}
.overview-card :deep(.el-card__header) {
  padding: 12px 16px;
}
.overview-card :deep(.el-card__body) {
  padding: 12px 16px;
}
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.card-header__left {
  display: flex;
  align-items: center;
  gap: 10px;
}
.card-header__right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.card-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}
.card-subtitle {
  font-size: 12px;
  color: var(--text-3);
}

/* ===== 任务列表 ===== */
.task-list { display: flex; flex-direction: column; gap: 6px; }
.task-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 12px;
  border-radius: var(--r-sm, 8px);
  background: var(--card-2, #fafafa);
  transition: background var(--dur-fast);
}
.task-item:hover { background: var(--accent-soft, rgba(107,138,255,0.05)); }
.task-item--done .task-title { text-decoration: line-through; color: var(--text-mute); }
.task-item--overdue { border-left: 3px solid var(--danger, #F87171); }
.task-title { font-size: 14px; color: var(--text-1); }
.task-meta { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.task-date { font-size: 12px; color: var(--text-3); }
.text-danger { color: var(--danger, #F87171) !important; font-weight: 500; }

/* ===== 预警列表 ===== */
.alert-card :deep(.el-card__header) { background: rgba(248,113,113,0.03); }
.alert-list { display: flex; flex-direction: column; gap: 8px; }
.alert-item {
  display: flex; align-items: flex-start; gap: 10px;
  padding: 10px 12px; border-radius: var(--r-sm, 8px); font-size: 13px;
}
.alert-item--critical { background: rgba(248,113,113,0.06); border-left: 3px solid var(--danger, #F87171); }
.alert-item--warning { background: rgba(251,191,36,0.06); border-left: 3px solid var(--warn, #FBBF24); }
.alert-item--info { background: rgba(107,138,255,0.06); border-left: 3px solid var(--info, #6B8AFF); }
.alert-icon { flex-shrink: 0; margin-top: 2px; }
.alert-content { flex: 1; }
.alert-title { color: var(--text-1); font-weight: 500; }
.alert-suggestion { color: var(--text-3); font-size: 12px; margin-top: 2px; }
.alert-footer { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--line-2); }
.tiny { font-size: 11px; color: var(--text-mute); }

/* ===== 我的班级 chips ===== */
.class-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.class-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: var(--card);
  cursor: pointer;
  font-size: var(--fs-sm);
  color: var(--text-1);
  transition: all var(--dur-fast);
}
.class-chip:hover {
  border-color: var(--accent, #6B8AFF);
  color: var(--accent, #6B8AFF);
  background: var(--accent-soft, rgba(107,138,255,0.06));
}
.class-chip__count {
  font-size: 11px;
  color: var(--text-3);
  background: var(--card-2, #f2f3f5);
  border-radius: 999px;
  padding: 1px 6px;
}

/* ===== 快速记录 ===== */
.quick-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.quick-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 14px 8px;
  height: auto;
  border-radius: var(--r-sm, 8px);
  font-size: 13px;
}
</style>
