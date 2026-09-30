<template>
  <div class="home-view">
    <!-- 欢迎卡片 -->
    <div class="welcome-card">
      <div class="welcome-content">
        <h1 class="welcome-title">{{ greeting }}，欢迎使用教育工作台</h1>
        <p class="welcome-desc">融合辅导员、班主任工作精华的全功能平台 · 数据仅存本机 · 离线可用</p>
      </div>
      <div class="welcome-stats">
        <div class="welcome-stat">
          <div class="welcome-stat__value">{{ store.students.length }}</div>
          <div class="welcome-stat__label">学生总数</div>
        </div>
        <div class="welcome-stat">
          <div class="welcome-stat__value">{{ store.tasks.filter(t => t.status !== 'done').length }}</div>
          <div class="welcome-stat__label">待办任务</div>
        </div>
        <div class="welcome-stat">
          <div class="welcome-stat__value">{{ monthTalkCount }}</div>
          <div class="welcome-stat__label">本月谈话</div>
        </div>
      </div>
    </div>

    <!-- 今日待办 + 预警提醒 -->
    <el-row :gutter="16" class="top-row">
      <el-col :span="16">
        <!-- 今日待办 -->
        <el-card class="section-card" shadow="hover">
          <template #header>
            <div class="card-header">
              <div class="card-header__left">
                <span class="card-title">📋 今天要处理</span>
                <span class="card-subtitle">{{ todayDateStr }}</span>
              </div>
              <div class="card-header__right">
                <el-tag v-if="overdueCount > 0" type="danger" size="small" effect="dark">
                  逾期 {{ overdueCount }}
                </el-tag>
                <el-tag v-else type="success" size="small" effect="plain">
                  无逾期
                </el-tag>
                <el-tag type="info" size="small" effect="plain">
                  待处理 {{ todayTasks.length }}
                </el-tag>
              </div>
            </div>
          </template>
          <div v-if="todayTasks.length" class="task-list">
            <div
              v-for="task in todayTasks"
              :key="task.id"
              class="task-item"
              :class="{ 'task-item--done': task.status === 'done', 'task-item--overdue': isOverdue(task) }"
            >
              <el-checkbox
                :model-value="task.status === 'done'"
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
                  <span v-if="task.dueDate" class="task-date" :class="{ 'text-danger': isOverdue(task) }">
                    {{ task.dueDate }}
                    <template v-if="isOverdue(task)">（逾期 {{ overdueDays(task) }} 天）</template>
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

        <!-- AI 预警 -->
        <el-card v-if="alerts.length" class="section-card alert-card" shadow="hover">
          <template #header>
            <div class="card-header">
              <div class="card-header__left">
                <span class="card-title">🔔 AI 预警（规则引擎）</span>
                <span class="card-subtitle">高 {{ criticalCount }} · 中 {{ warningCount }} · 共 {{ alerts.length }}</span>
              </div>
              <el-button link size="small" @click="showAllAlerts = !showAllAlerts">
                {{ showAllAlerts ? '收起' : '查看全部' }}
              </el-button>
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

      <el-col :span="8">
        <!-- 快速记录 -->
        <el-card class="section-card" shadow="hover">
          <template #header>
            <span class="card-title">⚡ 快速记录</span>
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
            <el-button class="quick-btn" @click="$router.push('/backup')">
              <el-icon><Download /></el-icon> 生成工作小结
            </el-button>
          </div>
        </el-card>

        <!-- 工作流状态 -->
        <el-card class="section-card" shadow="hover">
          <template #header>
            <span class="card-title">📊 工作流状态</span>
          </template>
          <div class="workflow-grid">
            <div class="workflow-item" @click="$router.push('/backup')">
              <div class="workflow-value">{{ backupStatus }}</div>
              <div class="workflow-label">备份状态</div>
            </div>
            <div class="workflow-item" @click="$router.push('/students')">
              <div class="workflow-value">{{ recentImportCount }}</div>
              <div class="workflow-label">最近导入</div>
            </div>
            <div class="workflow-item" @click="$router.push('/focus')">
              <div class="workflow-value">{{ focusCount }}</div>
              <div class="workflow-label">重点学生</div>
            </div>
            <div class="workflow-item" @click="$router.push('/psych')">
              <div class="workflow-value">{{ crisisCount }}</div>
              <div class="workflow-label">心理危机</div>
            </div>
          </div>
        </el-card>

        <!-- 学生分布 -->
        <el-card v-if="store.students.length" class="section-card" shadow="hover">
          <template #header>
            <span class="card-title">👥 学生分布</span>
          </template>
          <div class="donut-container">
            <div ref="donutRef" class="donut-chart" />
            <div class="donut-center">
              <div class="donut-value">{{ focusCount + crisisCount }}</div>
              <div class="donut-label">需关注</div>
            </div>
          </div>
          <div class="donut-legend">
            <div class="legend-item">
              <span class="legend-dot" style="background: #F87171" />
              <span>心理危机未解除 {{ crisisCount }}</span>
            </div>
            <div class="legend-item">
              <span class="legend-dot" style="background: #FBBF24" />
              <span>重点关注 {{ focusOnlyCount }}</span>
            </div>
            <div class="legend-item">
              <span class="legend-dot" style="background: #6B8AFF" />
              <span>其余在读 {{ normalCount }}</span>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- KPI 指标 -->
    <StatCards :items="kpiItems" cols="5" class="kpi-section" />

    <!-- 趋势图 + 数据洞察 -->
    <el-row :gutter="16" class="bottom-row">
      <el-col :span="12">
        <el-card class="section-card" shadow="hover">
          <template #header>
            <div class="card-header">
              <span class="card-title">📈 工作趋势</span>
              <span class="card-subtitle">近 6 个月</span>
            </div>
          </template>
          <TrendChart :data="trendChartData" :height="240" />
          <div class="trend-legend">
            <span><i style="background: #6B8AFF" /> 谈话次数</span>
            <span><i style="background: #FBBF24" /> 任务完成</span>
          </div>
        </el-card>
      </el-col>

      <el-col :span="12">
        <el-card class="section-card" shadow="hover">
          <template #header>
            <div class="card-header">
              <span class="card-title">💡 数据洞察</span>
              <span class="card-subtitle">基于本机记录自动计算</span>
            </div>
          </template>
          <div class="insights-grid">
            <div v-for="insight in insights" :key="insight.label" class="insight-card" :class="`insight-card--${insight.level}`">
              <div class="insight-label">{{ insight.label }}</div>
              <div class="insight-value">{{ insight.value }}</div>
              <div class="insight-desc">{{ insight.desc }}</div>
              <div class="insight-note">{{ insight.note }}</div>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 最近谈话 -->
    <el-card class="section-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span class="card-title">💬 最近谈话</span>
          <el-button link size="small" @click="$router.push('/talks')">查看全部</el-button>
        </div>
      </template>
      <div v-if="recentTalks.length" class="talk-list">
        <div v-for="talk in recentTalks" :key="talk.id" class="talk-item">
          <AvatarChip :name="talk.studentName" size="small" :show-info="false" />
          <div class="talk-info">
            <div class="talk-student">{{ talk.studentName }}</div>
            <div class="talk-topic">{{ talk.topic || '未填写主题' }}</div>
          </div>
          <StatusBadge :label="talk.method || '面谈'" variant="default" size="small" />
          <div class="talk-date">{{ talk.date }}</div>
        </div>
      </div>
      <EmptyState v-else icon="ChatDotRound" title="暂无谈话记录" description="点击右上角按钮开始记录" />
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch, shallowRef, nextTick } from 'vue'
import { useAppStore } from '../stores/appStore'
import StatCards from '../components/data-display/StatCards.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import AvatarChip from '../components/input/AvatarChip.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import TrendChart from '../components/data-display/TrendChart.vue'
import { scanAlerts, getRuleCount } from '../utils/alertRules'
import { PRIO_MAP } from '../utils/constants/status'

const store = useAppStore()

const showAllAlerts = ref(false)
const donutRef = ref(null)
const donutChart = shallowRef(null)

// ===== 时间相关 =====
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '凌晨好'
  if (h < 12) return '上午好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const todayDateStr = computed(() => {
  const d = new Date()
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · 星期${weekdays[d.getDay()]}`
})

// ===== 预警 =====
const alerts = computed(() => scanAlerts(store))
const ruleCount = getRuleCount()
const criticalCount = computed(() => alerts.value.filter(a => a.severity === 'critical').length)
const warningCount = computed(() => alerts.value.filter(a => a.severity === 'warning').length)
const displayedAlerts = computed(() => showAllAlerts.value ? alerts.value : alerts.value.slice(0, 5))

// ===== 今日待办 =====
const todayTasks = computed(() => {
  const today = new Date().toISOString().slice(0, 10)
  return store.tasks
    .filter(t => t.status !== 'done')
    .sort((a, b) => {
      // 逾期的排前面
      const aOver = a.dueDate && a.dueDate < today
      const bOver = b.dueDate && b.dueDate < today
      if (aOver && !bOver) return -1
      if (!aOver && bOver) return 1
      // 按截止日期排序
      return String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))
    })
    .slice(0, 8)
})

const overdueCount = computed(() => {
  const today = new Date().toISOString().slice(0, 10)
  return store.tasks.filter(t => t.status !== 'done' && t.dueDate && t.dueDate < today).length
})

function isOverdue(task) {
  if (!task.dueDate || task.status === 'done') return false
  return task.dueDate < new Date().toISOString().slice(0, 10)
}

function overdueDays(task) {
  if (!task.dueDate) return 0
  const now = new Date()
  const due = new Date(task.dueDate)
  return Math.floor((now - due) / 86400000)
}

// ===== KPI 指标 =====
const monthTalkCount = computed(() => {
  const thisMonth = new Date().toISOString().slice(0, 7)
  return store.talks.filter(t => (t.date || '').startsWith(thisMonth)).length
})

const lastMonthTalkCount = computed(() => {
  const d = new Date()
  const lastMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1)
  const lm = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`
  return store.talks.filter(t => (t.date || '').startsWith(lm)).length
})

const monthTaskDone = computed(() => {
  const thisMonth = new Date().toISOString().slice(0, 7)
  return store.tasks.filter(t => t.status === 'done' && (t.completedAt || '').startsWith(thisMonth)).length
})

const lastMonthTaskDone = computed(() => {
  const d = new Date()
  const lastMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1)
  const lm = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`
  return store.tasks.filter(t => t.status === 'done' && (t.completedAt || '').startsWith(lm)).length
})

function deltaPercent(current, last) {
  if (last === 0) return current > 0 ? 100 : 0
  return Math.round(((current - last) / last) * 100)
}

const kpiItems = computed(() => [
  {
    label: '逾期未办',
    value: overdueCount.value,
    icon: 'Warning',
    color: overdueCount.value > 0 ? '#F87171' : '#34D399',
    bg: overdueCount.value > 0 ? 'rgba(248,113,113,0.1)' : 'rgba(52,211,153,0.1)',
    trend: undefined,
    onClick: () => {}
  },
  {
    label: '在办任务',
    value: store.tasks.filter(t => t.status !== 'done').length,
    icon: 'List',
    color: '#6B8AFF',
    bg: 'rgba(107,138,255,0.1)',
    trend: deltaPercent(monthTaskDone.value, lastMonthTaskDone.value),
    onClick: () => {}
  },
  {
    label: '重点学生',
    value: focusCount.value,
    icon: 'User',
    color: '#FBBF24',
    bg: 'rgba(251,191,36,0.1)',
    trend: undefined,
    onClick: () => {}
  },
  {
    label: '心理危机',
    value: crisisCount.value,
    icon: 'Warning',
    color: crisisCount.value > 0 ? '#F87171' : '#34D399',
    bg: crisisCount.value > 0 ? 'rgba(248,113,113,0.1)' : 'rgba(52,211,153,0.1)',
    trend: undefined,
    onClick: () => {}
  },
  {
    label: '本月谈话',
    value: monthTalkCount.value,
    icon: 'ChatDotRound',
    color: '#34D399',
    bg: 'rgba(52,211,153,0.1)',
    trend: deltaPercent(monthTalkCount.value, lastMonthTalkCount.value),
    onClick: () => {}
  }
])

// ===== 学生分布 =====
const focusCount = computed(() => store.focus.filter(f => f.level && f.level !== 'L0').length)
const crisisCount = computed(() => store.psych.filter(p => p.level === '危机' && !p.relieved).length)
const focusOnlyCount = computed(() => focusCount.value - crisisCount.value)
const normalCount = computed(() => Math.max(0, store.students.length - focusCount.value))

const backupStatus = computed(() => {
  return store.settings?.backup_schedule?.enabled ? '已启用' : '手动'
})
const recentImportCount = computed(() => {
  return (store.settings?.importHistory || []).length
})

// ===== 工作流状态 =====
// (backupStatus, recentImportCount, focusCount, crisisCount defined above)

// ===== 趋势图 =====
const trendChartData = computed(() => {
  const months = []
  const talksData = []
  const tasksData = []
  const d = new Date()
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(d.getFullYear(), d.getMonth() - i, 1)
    const label = `${dt.getMonth() + 1}月`
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
    months.push(label)
    talksData.push(store.talks.filter(t => (t.date || '').startsWith(key)).length)
    tasksData.push(store.tasks.filter(t => t.status === 'done' && (t.completedAt || '').startsWith(key)).length)
  }
  return {
    tooltip: { trigger: 'axis' },
    grid: { top: 10, right: 20, bottom: 30, left: 40 },
    xAxis: { type: 'category', data: months, axisLine: { lineStyle: { color: 'var(--line)' } }, axisLabel: { color: 'var(--text-3)' } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: 'var(--line-2)' } }, axisLabel: { color: 'var(--text-3)' } },
    series: [
      { name: '谈话', type: 'line', data: talksData, smooth: true, symbol: 'circle', symbolSize: 6, lineStyle: { color: '#6B8AFF', width: 2 }, itemStyle: { color: '#6B8AFF' }, areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(107,138,255,0.15)' }, { offset: 1, color: 'rgba(107,138,255,0)' }] } } },
      { name: '任务完成', type: 'line', data: tasksData, smooth: true, symbol: 'circle', symbolSize: 6, lineStyle: { color: '#FBBF24', width: 2 }, itemStyle: { color: '#FBBF24' }, areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(251,191,36,0.15)' }, { offset: 1, color: 'rgba(251,191,36,0)' }] } } }
    ]
  }
})

// ===== 数据洞察 =====
const insights = computed(() => {
  const openTasks = store.tasks.filter(t => t.status !== 'done')
  const today = new Date().toISOString().slice(0, 10)
  const overdue = openTasks.filter(t => t.dueDate && t.dueDate < today).length
  const overdueRate = openTasks.length ? Math.round(overdue / openTasks.length * 100) : 0

  const thisMonth = new Date().toISOString().slice(0, 7)
  const monthTalkStudents = new Set(store.talks.filter(t => (t.date || '').startsWith(thisMonth)).map(t => t.studentName)).size
  const coverage = store.students.length ? Math.round(monthTalkStudents / store.students.length * 100) : 0

  const focusRate = store.students.length ? Math.round(focusCount.value / store.students.length * 100) : 0

  return [
    {
      label: '任务逾期率',
      value: `${overdueRate}%`,
      desc: `${overdue} / ${openTasks.length} 条未完成`,
      note: overdueRate > 30 ? '逾期偏多，建议优先清理' : '逾期控制良好',
      level: overdueRate > 30 ? 'danger' : 'ok'
    },
    {
      label: '本月谈话覆盖率',
      value: `${coverage}%`,
      desc: `覆盖 ${monthTalkStudents} / ${store.students.length} 人`,
      note: coverage < 50 ? '多数学生本月未谈，可排期' : '覆盖较广',
      level: coverage < 50 ? 'warn' : 'ok'
    },
    {
      label: '重点关注占比',
      value: `${focusRate}%`,
      desc: `${focusCount.value} / ${store.students.length} 人`,
      note: focusRate > 20 ? '重点关注比例偏高' : '结构正常',
      level: focusRate > 20 ? 'warn' : 'ok'
    }
  ]
})

// ===== 最近谈话 =====
const recentTalks = computed(() => {
  return [...store.talks]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 5)
})

// ===== 辅助函数 =====
function prioLabel(p) { return PRIO_MAP[p]?.n || p || '常规' }
function prioVariant(p) {
  if (p === 'P0') return 'danger'
  if (p === 'P1') return 'warning'
  return 'default'
}

function toggleTask(task) {
  task.status = task.status === 'done' ? 'todo' : 'done'
  if (task.status === 'done') {
    task.completedAt = new Date().toISOString().slice(0, 10)
  } else {
    task.completedAt = ''
  }
  store.markDirty('tasks')
}

// ===== 环形图 =====
async function initDonut() {
  if (!donutRef.value || !store.students.length) return
  const echarts = await import('echarts')
  if (donutChart.value) donutChart.value.dispose()
  donutChart.value = echarts.init(donutRef.value)
  donutChart.value.setOption({
    series: [{
      type: 'pie',
      radius: ['60%', '85%'],
      center: ['50%', '50%'],
      label: { show: false },
      data: [
        { value: crisisCount.value, name: '心理危机', itemStyle: { color: '#F87171' } },
        { value: Math.max(0, focusOnlyCount.value), name: '重点关注', itemStyle: { color: '#FBBF24' } },
        { value: normalCount.value, name: '其余在读', itemStyle: { color: '#6B8AFF' } }
      ].filter(d => d.value > 0),
      emphasis: { scaleSize: 4 }
    }]
  })
}

onMounted(async () => {
  await store.initStore()
  await nextTick()
  initDonut()
})

watch(() => [store.students.length, store.focus.length, store.psych.length], () => {
  nextTick(initDonut)
})

// 窗口 resize
const handleResize = () => donutChart.value?.resize()
onMounted(() => { window.addEventListener('resize', handleResize) })
onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  donutChart.value?.dispose()
  donutChart.value = null
})
</script>

<style scoped>
.home-view {
  max-width: 1400px;
  margin: 0 auto;
}

/* ===== 欢迎卡片 ===== */
.welcome-card {
  background: linear-gradient(135deg, var(--accent, #6B8AFF), var(--signal, #22D3EE));
  border-radius: var(--r-lg, 18px);
  padding: 28px 32px;
  margin-bottom: 20px;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  animation: welcome-slide-in 0.5s var(--ease) both;
}

@keyframes welcome-slide-in {
  from { opacity: 0; transform: translateY(-12px); }
  to { opacity: 1; transform: translateY(0); }
}

.welcome-title {
  font-size: 22px;
  font-weight: 700;
  margin: 0 0 6px;
}

.welcome-desc {
  font-size: 14px;
  opacity: 0.9;
  margin: 0;
}

.welcome-stats {
  display: flex;
  gap: 24px;
}

.welcome-stat {
  text-align: center;
}

.welcome-stat__value {
  font-size: 28px;
  font-weight: 700;
  line-height: 1;
}

.welcome-stat__label {
  font-size: 12px;
  opacity: 0.85;
  margin-top: 4px;
}

/* ===== 卡片通用 ===== */
.section-card {
  margin-bottom: 16px;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.card-header__left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.card-header__right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.card-title {
  font-weight: 600;
  font-size: 15px;
}

.card-subtitle {
  font-size: 12px;
  color: var(--text-3);
}

/* ===== 任务列表 ===== */
.task-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.task-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--r-sm, 8px);
  background: var(--card-2, #fafafa);
  transition: background var(--dur-fast);
}

.task-item:hover {
  background: var(--accent-soft, rgba(107,138,255,0.05));
}

.task-item--done .task-title {
  text-decoration: line-through;
  color: var(--text-mute);
}

.task-item--overdue {
  border-left: 3px solid var(--danger, #F87171);
}

.task-title {
  font-size: 14px;
  color: var(--text-1);
}

.task-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.task-date {
  font-size: 12px;
  color: var(--text-3);
}

.text-danger {
  color: var(--danger, #F87171) !important;
  font-weight: 500;
}

/* ===== 预警列表 ===== */
.alert-card :deep(.el-card__header) {
  background: rgba(248,113,113,0.03);
}

.alert-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.alert-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--r-sm, 8px);
  font-size: 13px;
}

.alert-item--critical {
  background: rgba(248,113,113,0.06);
  border-left: 3px solid var(--danger, #F87171);
}

.alert-item--warning {
  background: rgba(251,191,36,0.06);
  border-left: 3px solid var(--warn, #FBBF24);
}

.alert-item--info {
  background: rgba(107,138,255,0.06);
  border-left: 3px solid var(--info, #6B8AFF);
}

.alert-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.alert-content {
  flex: 1;
}

.alert-title {
  color: var(--text-1);
  font-weight: 500;
}

.alert-suggestion {
  color: var(--text-3);
  font-size: 12px;
  margin-top: 2px;
}

.alert-footer {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--line-2);
}

.tiny {
  font-size: 11px;
  color: var(--text-mute);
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

/* ===== 工作流状态 ===== */
.workflow-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.workflow-item {
  text-align: center;
  padding: 12px 8px;
  border-radius: var(--r-sm, 8px);
  background: var(--card-2, #fafafa);
  cursor: pointer;
  transition: background var(--dur-fast);
}

.workflow-item:hover {
  background: var(--accent-soft, rgba(107,138,255,0.08));
}

.workflow-value {
  font-size: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.workflow-label {
  font-size: 12px;
  color: var(--text-3);
  margin-top: 2px;
}

/* ===== 环形图 ===== */
.donut-container {
  position: relative;
  width: 100%;
  height: 180px;
}

.donut-chart {
  width: 100%;
  height: 100%;
}

.donut-center {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
}

.donut-value {
  font-size: 24px;
  font-weight: 700;
  color: var(--text-1);
}

.donut-label {
  font-size: 12px;
  color: var(--text-3);
}

.donut-legend {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-2);
}

.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* ===== KPI 区域 ===== */
.kpi-section {
  margin-bottom: 16px;
}

/* ===== 趋势图 ===== */
.trend-legend {
  display: flex;
  gap: 20px;
  margin-top: 10px;
  font-size: 12px;
  color: var(--text-3);
}

.trend-legend i {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  margin-right: 4px;
  vertical-align: middle;
}

/* ===== 数据洞察 ===== */
.insights-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

@media (max-width: 1000px) {
  .insights-grid { grid-template-columns: repeat(2, 1fr); }
}

.insight-card {
  padding: 14px;
  border-radius: var(--r-sm, 8px);
  border: 1px solid var(--line);
}

.insight-card--ok {
  border-color: rgba(52,211,153,0.3);
  background: rgba(52,211,153,0.03);
}

.insight-card--warn {
  border-color: rgba(251,191,36,0.3);
  background: rgba(251,191,36,0.03);
}

.insight-card--danger {
  border-color: rgba(248,113,113,0.3);
  background: rgba(248,113,113,0.03);
}

.insight-label {
  font-size: 12px;
  color: var(--text-3);
}

.insight-value {
  font-size: 24px;
  font-weight: 700;
  color: var(--text-1);
  margin: 4px 0;
}

.insight-desc {
  font-size: 12px;
  color: var(--text-2);
}

.insight-note {
  font-size: 11px;
  color: var(--text-mute);
  margin-top: 4px;
}

/* ===== 谈话列表 ===== */
.talk-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.talk-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line-2, #f0f0f0);
  transition: background var(--dur-fast);
}
.talk-item:last-child { border-bottom: none; }
.talk-item:hover { background: var(--accent-soft, rgba(107,138,255,0.03)); border-radius: var(--r-xs); }

.talk-info { flex: 1; }
.talk-student { font-size: 14px; font-weight: 500; color: var(--text-1); }
.talk-topic { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.talk-date { font-size: 12px; color: var(--text-mute); }

/* ===== 响应式 ===== */

@media (max-width: 768px) {
  .top-row :deep(.el-col),
  .bottom-row :deep(.el-col) {
    width: 100% !important;
    max-width: 100% !important;
    flex: 0 0 100% !important;
  }

  .welcome-card {
    flex-direction: column;
    align-items: flex-start;
  }

  .welcome-stats {
    width: 100%;
    justify-content: space-around;
  }
}
</style>
