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
      <div class="welcome-actions">
        <el-button size="small" round @click="generateDemo">
          <el-icon><MagicStick /></el-icon> 生成示例数据
        </el-button>
        <!-- 「清除示例数据」只在库里**真的有**示例数据时才出现。
             以前它常驻，点一下走的是整库清空（clearAll）——
             一个叫"清除示例数据"的按钮把全部数据抹掉，而用户可能已经录了好几天。 -->
        <el-button v-if="demoActive" size="small" round plain @click="clearDemo">
          <el-icon><Delete /></el-icon> 清除示例数据
        </el-button>
      </div>
    </div>

    <!-- 演示数据常驻标识：提醒"屏幕上的数字里有一部分是编的"。
         没有它的话，录完真数据之后隔几天再看首页，谁也分不清哪些是示例。 -->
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

    <!-- 首次使用引导：还没有学生档案时的上手入口。
         原先这里是两个按钮（"一键填充演示数据" / "去添加学生"），按"一个人"设计。
         带 10 个班的人是**一次搬 300 条**进来的，顺序也是固定的：先有班级、
         再按模板把表填了、最后一次性导入。所以改成这三步，演示数据那条路留在
         上面的欢迎卡里（不冲突），手动添加入口在学生名单页自己身上。 -->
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

    <!-- 我的班级：首页第一眼看到的应该是「我管的 10 个班」，不是 300 个学生。
         带 10 个班的人每天是"从班往下看"的，而首页此前一个班级维度都没有
         （905 行里全是学生总数、待办、预警这些与班无关的数）。
         卡片本身是共享组件（components/class/），这里只决定"点它去哪" ——
         去学生页并直接落到那个班（走 store.requestClassFocus 信号）。 -->
    <el-card v-if="myClasses.length" class="section-card class-section" shadow="hover">
      <template #header>
        <div class="card-header">
          <div class="card-header__left">
            <span class="card-title">🏫 我的班级</span>
            <span class="card-subtitle">{{ myClasses.length }} 个班 · {{ store.students.length }} 名学生</span>
          </div>
          <div class="card-header__right">
            <el-button link type="primary" size="small" @click="$router.push({ path: '/settings', query: { tab: 'profile' } })">
              管理班级 ▸
            </el-button>
          </div>
        </div>
      </template>
      <!-- 卡片上不给 badge：重点人数只由 chips 行说一次（组件内部的「关注 N」）。
           原先这里挂过一个「重点 N 人」的红胶囊，与那个 chip 是同一个数 ——
           一排十张卡看过去就是噪音；处分/成绩/预警那些页也都只用 chip 说这个数。 -->
      <ClassGrid>
        <ClassCard
          v-for="c in myClasses"
          :key="c.className"
          v-activate
          :name="c.className"
          :count="c.total"
          :male="c.male"
          :female="c.female"
          :focus="c.focus"
          :clue="c.clue"
          ok-text="一切正常"
          :head-teacher="c.headTeacher"
          :registered="c.registered"
          @click="openClass(c.className)"
        />
      </ClassGrid>
    </el-card>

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
              :class="{ 'task-item--done': task.status === 'done', 'task-item--overdue': isTaskOverdue(task) }"
            >
              <!-- 这个复选框没有文字标签，读屏只会念"复选框"，一串待办里分不出是哪一个
                   —— 名字取任务标题本身，勾没勾由复选框角色的 checked 状态播报 -->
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
                    {{ task.dueDate }}
                    <template v-if="isTaskOverdue(task)">（逾期 {{ overdueDays(task) }} 天）</template>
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
          <!-- P12：预警 14 日趋势 -->
          <div v-if="trend.length" class="alert-trend">
            <div class="alert-trend__title">近 {{ trend.length }} 日命中趋势</div>
            <div class="alert-trend__bars">
              <div
                v-for="t in trend"
                :key="t.date"
                class="alert-trend__col"
                :title="`${t.date}：${t.total} 条命中`"
              >
                <div
                  class="alert-trend__bar"
                  :class="{ 'is-today': t.isToday }"
                  :style="{ height: trendHeight(t.total) + '%' }"
                />
                <span class="alert-trend__day" :class="{ 'is-today': t.isToday }">{{ t.short }}</span>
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
            <el-button class="quick-btn" @click="$router.push({ path: '/settings', query: { tab: 'data' } })">
              <el-icon><Download /></el-icon> 数据与备份
            </el-button>
            <el-button class="quick-btn" @click="workSummaryVisible = true">
              <el-icon><Document /></el-icon> 生成工作总结
            </el-button>
          </div>
        </el-card>

        <!-- 工作流状态 -->
        <el-card class="section-card" shadow="hover">
          <template #header>
            <span class="card-title">📊 工作流状态</span>
          </template>
          <div class="workflow-grid">
            <div class="workflow-item" v-activate @click="$router.push({ path: '/settings', query: { tab: 'data' } })">
              <div class="workflow-value">{{ backupStatus }}</div>
              <div class="workflow-label">备份状态</div>
            </div>
            <div class="workflow-item" v-activate @click="$router.push('/students')">
              <div class="workflow-value">{{ recentImportCount }}</div>
              <div class="workflow-label">最近导入</div>
            </div>
            <div class="workflow-item" v-activate @click="$router.push('/focus')">
              <div class="workflow-value">{{ focusCount }}</div>
              <div class="workflow-label">重点学生</div>
            </div>
            <div class="workflow-item" v-activate @click="$router.push('/psych')">
              <div class="workflow-value">{{ crisisCount }}</div>
              <div class="workflow-label">心理危机</div>
            </div>
          </div>
        </el-card>

        <!-- 学生分布 -->
        <StudentDonut
          v-if="store.students.length"
          :students-count="store.students.length"
          :focus-count="focusCount"
          :crisis-count="crisisCount"
          :focus-only-count="focusOnlyCount"
          :normal-count="normalCount"
        />
      </el-col>
    </el-row>

    <!-- KPI 指标 -->
    <StatCards :items="kpiCards" cols="5" class="kpi-section" />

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
            <div class="talk-student">{{ store.studentLabel(talk.studentName) }}</div>
            <div class="talk-topic">{{ talk.topic || '未填写主题' }}</div>
          </div>
          <StatusBadge :label="talk.way || '面谈'" variant="default" size="small" />
          <div class="talk-date">{{ talk.date }}</div>
        </div>
      </div>
      <EmptyState v-else icon="ChatDotRound" title="暂无谈话记录" description="点击右上角按钮开始记录" />
    </el-card>

    <!-- 工作总结生成面板（1.3）。
         它必须待在上面这个 .home-view **里面** —— 模板里有两个顶层节点时，
         这个组件就成了"多根组件"，而 App.vue 的路由出口是
         `<transition name="page-fade" mode="out-in">`：Transition 只能驱动
         **单根**组件。多根时 Vue 只画一句 warning（"renders non-element root
         node that cannot be animated"），行为却是**离开动画永不结束** ——
         从首页切到任何一页、再切回来，内容区都只剩一个空占位注释，
         屏幕上就是"只有侧边栏、右边一片空白"（2026-10-06 用户报的）。
         （这段文字里不要写 HTML 注释的字面量 —— Vue 模板里它是嵌套注释，编译不过。）
         放里面不影响任何东西：它是 el-dialog，自己 teleport 到 body。
         tests/singleRootViews.test.js 守着所有路由视图都保持单根。 -->
    <WorkSummaryPanel v-model="workSummaryVisible" />
  </div>
</template>

<script setup>
/**
 * 首页仪表盘。本组件只负责"摆卡片"：
 * 所有统计口径在 composables/useDashboard.js（可单测），
 * 环形图的 echarts 生命周期在 components/home/StudentDonut.vue。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { generateDemoData, clearDemoData, hasDemoData } from '../utils/demo'
import StatCards from '../components/data-display/StatCards.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import AvatarChip from '../components/input/AvatarChip.vue'
import { alertTrend } from '../utils/alertTrend'
import EmptyState from '../components/feedback/EmptyState.vue'
import TrendChart from '../components/data-display/TrendChart.vue'
import StudentDonut from '../components/home/StudentDonut.vue'
import WorkSummaryPanel from '../components/work/WorkSummaryPanel.vue'
import { useDashboard } from '../utils/useDashboard'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import { managedClasses, warnClue, classInfoOf } from '../utils/classList'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'

const store = useAppStore()
const workSummaryVisible = ref(false)

/** 库里还有示例数据 → 显示常驻标识与「清除示例数据」入口（见 utils/demo.js 的标记约定） */
const demoActive = computed(() => hasDemoData(store))

/**
 * 我的班级：设置里登记的 ∪ 学生表里出现过的（见 utils/classList.js）。
 *
 * 用差集而不是"从学生分组"：**刚在设置里建好、还没导名单的班**也要出现
 * （显示 0 人），否则辅导员建完班回到首页会以为没保存。
 * 空库时整块不渲染 —— 上面那条「还没有学生档案」的引导才是那时的入口。
 */
const myClasses = computed(() => managedClasses(store).map(c => ({
  ...c,
  clue: warnClue(store, c.className),
  headTeacher: classInfoOf(store, c.className).headTeacher || ''
})))

/** 点班级卡片 → 去学生页并直接落到这个班（Students.vue 消费 classFocus 信号） */
function openClass(className) {
  store.requestClassFocus(className)
  router.push('/students')
}

/**
 * 空库引导第 ② 步：把学生名单模板存到下载目录。
 *
 * 与学生名单页那个对话框里的「下载导入模板」调的是同一个函数 —— 两处文案可以
 * 不同，模板必须只有一份（表头变了这儿不改，用户填完就导不进来）。
 */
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

/**
 * 清除示例数据 —— **只删示例数据**。
 *
 * 旧实现是 `store.destroyStorage({ clearAll: true })`：一个叫"清除示例数据"的
 * 按钮把整个库清空。用户生成示例数据、用几天录了自己的记录，再点它，
 * 丢的是全部工作，而确认框写的还是"删除全部示例数据"。
 * 现在按 `source:'demo'` 标记逐条删（标记由 generateDemoData 打，
 * 见 utils/demo.js），用户自己的记录一条都不动。
 */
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
  showAllAlerts,
  displayedAlerts,
  todayTasks,
  isTaskOverdue,
  overdueCount,
  overdueDays,
  focusCount,
  crisisCount,
  focusOnlyCount,
  normalCount,
  monthTalkCount,
  kpiItems,
  backupStatus,
  recentImportCount,
  trendChartData,
  insights,
  recentTalks,
  prioLabel,
  prioVariant,
  toggleTask
} = useDashboard(store)

/**
 * KPI 卡片的点击去向。
 *
 * 去向写在 useDashboard 的每一项上（`to`，与 label 挨着，改文案时不会漏改去向），
 * 这里只把 router 接上去 —— 路由是视图层的事，不往纯计算模块里塞。
 * 没有 `to` 的项 onClick 为 undefined，StatCards 既不给可点样式、也不给键盘焦点。
 */
const router = useRouter()
const kpiCards = computed(() =>
  kpiItems.value.map(it => ({ ...it, onClick: it.to ? () => router.push(it.to) : undefined }))
)

// P12：预警趋势（14 日迷你柱）
const trend = computed(() => {
  const today = new Date().toISOString().slice(0, 10)
  return alertTrend(14).map(e => ({
    ...e,
    short: e.date.slice(5),
    isToday: e.date === today
  }))
})

function trendHeight (v) {
  const max = trend.value.reduce((a, x) => Math.max(a, x.total || 0), 0) || 1
  return Math.max(6, Math.min(100, ((v || 0) / max) * 100))
}

// App.vue 的外壳已经在 onMounted 里初始化过一次，这里必须带同样的守卫。
// 不带守卫时首页挂载会再发一次 initStore：两次并发读盘（IndexedDB + localStorage）
// 各拿到一份快照，谁后返回谁赢，可能把已经开始的编辑覆盖掉。
onMounted(() => {
  if (!store.dbReady) store.initStore()
})
</script>

<style scoped>
.demo-banner {
  margin: 12px 0 0;
}
.demo-banner__text {
  margin-right: 8px;
}
.alert-trend {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--line-2, #ececec);
}
.alert-trend__title {
  font-size: 12px;
  color: var(--text-2, #555);
  margin-bottom: 8px;
}
.alert-trend__bars {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 64px;
}
.alert-trend__col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  height: 100%;
  justify-content: flex-end;
}
.alert-trend__bar {
  width: 100%;
  max-width: 22px;
  border-radius: 4px 4px 2px 2px;
  background: linear-gradient(180deg, rgba(234, 102, 104, .55), rgba(234, 102, 104, .85));
  transition: height .3s ease;
}
.alert-trend__bar.is-today {
  background: linear-gradient(180deg, #ea6668, #c74445);
  box-shadow: 0 0 0 2px rgba(234, 102, 104, .2);
}
.alert-trend__day {
  font-size: 10px;
  color: var(--text-3, #8a8a8a);
}
.alert-trend__day.is-today {
  color: var(--danger, #ea6668);
  font-weight: 600;
}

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

.welcome-actions {
  display: flex;
  gap: 8px;
}

/* 首次使用引导 */
.onboard-banner {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  flex-wrap: wrap;
  padding: 14px 20px; margin-bottom: 16px;
  background: linear-gradient(135deg, var(--accent-soft, rgba(107,138,255,0.12)), rgba(34,211,238,0.08));
  border: 1px solid var(--accent-line);
  border-radius: var(--r-sm, 10px);
}
.onboard-title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.onboard-desc { font-size: 13px; color: var(--text-3); margin-top: 4px; }
/* 三步按钮：窄窗口下允许换行，别把最后一步挤出可视区 */
.onboard-actions { display: flex; gap: 8px; flex-wrap: wrap; }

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

/* ===== 我的班级 =====
   这一块在 .top-row 那两栏**之外**（整宽），所以自己带下边距 —— 上面
   那些卡片都由 el-row 的 :gutter 负责间距，不在这套里。 */
.class-section { margin-bottom: 16px; }
/* 卡片在栅格里的最小高度对齐：有的班有「关注 3」这条 chip、有的没有，
   不锁高度的话同一行两张卡片会差一行、下面一行的卡片跟着错位。 */
.class-section :deep(.class-card) { min-height: 108px; }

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

/* 环形图样式已随组件移到 components/home/StudentDonut.vue */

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
