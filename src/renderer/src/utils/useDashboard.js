/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 首页仪表盘的全部派生数据。
 *
 * 为什么单独抽出来：这一页的模板是一张张卡片，真正复杂的是"从 store 里算出
 * 各种统计"——逾期判断、KPI 环比、6 个月趋势、三条数据洞察。以前这些混在
 * Home.vue 的 300 行 script 里，页面组件没法单独测。抽成 composable 后，
 * 给定一个 store 就能逐项断言每个数字（见 tests/useDashboard.test.js）。
 *
 * 全部是 computed，store 变了自己会重算，不需要调用方 watch。
 */
import { computed, ref } from 'vue'
import { backupStateOf } from '../utils/backup'
import { getRuleCount } from '../utils/alertRules'
import { PRIO_MAP } from '../utils/constants/status'
import { toDateStr, toMonthStr, shiftMonth, relativeTime } from '../utils/dates'
import { tickDependency } from './nowTick'
import { isPsychCrisis } from '../utils/psych'
import { isTaskOverdue, taskOverview, overdueDays, TASK_DONE } from '../utils/taskStats'
import { getMutationService } from '../stores/mutation'
import { buildWeeklySuggestions } from './weeklySuggestions'
import { getAlerts } from './alertContext'

/** @param {any} store */
export function useDashboard(store) {
  const mutation = getMutationService(store)
  // ===== 时间 =====
  const greeting = computed(() => {
    tickDependency() // 时间推进时重算（判定仍走实时时间）
    const h = new Date().getHours()
    if (h < 6) return '凌晨好'
    if (h < 12) return '上午好'
    if (h < 14) return '中午好'
    if (h < 18) return '下午好'
    return '晚上好'
  })

  const todayDateStr = computed(() => {
    tickDependency()
    const d = new Date()
    const weekdays = ['日', '一', '二', '三', '四', '五', '六']
    return `${d.getMonth() + 1}月${d.getDate()}日 · 周${weekdays[d.getDay()]}`
  })

  // ===== 预警（规则引擎）=====
  // nowMinute 依赖（J3）：跨天时「已 N 天无记录」这类结论跟着新的一天走。
  // bucket 把"风险"与"数据缺口"分开——缺口（如"还没有任何记录"）不进风险计数。
  const alerts = computed(() => {
    tickDependency()
    return getAlerts(store)
  })
  const riskAlerts = computed(() => alerts.value.filter((/** @type {any} */ a) => a.bucket !== 'gap'))
  const gapAlerts = computed(() => alerts.value.filter((/** @type {any} */ a) => a.bucket === 'gap'))
  const weeklySuggestions = computed(() => buildWeeklySuggestions(alerts.value))
  const ruleCount = getRuleCount()
  const criticalCount = computed(() => alerts.value.filter((/** @type {any} */ a) => a.severity === 'critical').length)
  const warningCount = computed(() => alerts.value.filter((/** @type {any} */ a) => a.severity === 'warning').length)
  const showAllAlerts = ref(false)
  const displayedAlerts = computed(() => (showAllAlerts.value ? alerts.value : alerts.value.slice(0, 5)))

  // ===== 今日待办 =====
  // 逾期判定统一来自 utils/taskStats.js（首页高亮、任务页统计、AI 答句共一份）。
  // 下面的排序只是"用它来定先后"，不再自己比一次日期 —— 比较逻辑写两遍的话，
  // 哪天判定改了，排序和高亮就会各按各的来（同一行标着红却排在没标红的后面）。
  // todayRef 依赖（J3）：跨天后"逾期"要按新的一天重判（isTaskOverdue 默认读系统当天，
  // 这里显式传入 tick 的日期，跨天刷新才有响应依赖）。
  const todayTasks = computed(() => {
    tickDependency()
    return store.tasks
      .filter((/** @type {any} */ t) => t.status !== TASK_DONE)
      .sort((/** @type {any} */ a, /** @type {any} */ b) => {
        const aOver = isTaskOverdue(a)
        const bOver = isTaskOverdue(b)
        if (aOver && !bOver) return -1
        if (!aOver && bOver) return 1
        // 再按截止日期
        return String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))
      })
      .slice(0, 8)
  })

  const overdueCount = computed(() => {
    tickDependency()
    return taskOverview(store.tasks).overdue
  })

  /**
   * 今天已经勾掉的待办数（「最后一厘米」批次 3.2 的计数反馈）。
   *
   * 首页勾选后条目会离开 todayTasks（它排除已完成），用户只看到"一条消失了"；
   * 标题里给出「已完成 2/5」才是确认反馈。口径：completedAt 等于今天；
   * 取消勾选时 toggleTask 会把 completedAt 清空，计数会减回去。
   */
  const doneTodayCount = computed(() => {
    tickDependency()
    const today = toDateStr()
    return store.tasks.filter((/** @type {any} */ t) =>
      t.status === TASK_DONE && String(t.completedAt || '') === today
    ).length
  })

  // ===== 人员口径 =====
  // 这四个数字是「人」，不是「记录条数」——两个人可能各留两条关注记录，
  // 按记录数算既是错的，也会让 `students.length - focusCount` 变成负数
  // （旧代码用 Math.max(0, …) 把负数盖住了，于是"其余在读"看着永远不为负，
  //  实际口径已经崩了）。所以按姓名去重。
  //
  // 还要"这个人还在不在名录里"：删学生走 detachStudent({ cascade: false })，
  // 它只清 studentId、**保留 studentName**，所以孤儿记录只能靠姓名回查。
  // studentByName 同时查在读与往届 —— 毕业生不会因为毕业掉出统计，
  // 只有真的被删掉的学生才会。
  const activeNames = (/** @type {any} */ list, /** @type {any} */ keep) => {
    const names = new Set()
    for (const r of list) {
      if (!keep(r)) continue
      const name = r.studentName || r.student_name
      if (name && store.studentByName(name)) names.add(name)
    }
    return names
  }
  const focusNames = computed(() => activeNames(store.focus, (/** @type {any} */ f) => f.level && f.level !== 'L0'))
  // 心理危机必须走共用口径：现行写入方（表单 + 示例数据）写的都是
  // riskLevel（高危/中危/低危/正常），level:'危机' 那套只会随导入的旧备份
  // 回来。原先这里判 `p.level === '危机'`，对用户自己录入的记录**恒为 0**。
  // 详见 utils/psych.js。
  const crisisNames = computed(() => activeNames(store.psych, isPsychCrisis))
  const focusCount = computed(() => focusNames.value.size)
  const crisisCount = computed(() => crisisNames.value.size)
  // 三块饼图相加要等于学生总数：心理危机与重点关注必须互斥（同一个学生两个
  // 名单都在时只算危机那一块），「其余在读」用并集算，这样不用 Math.max 兜底。
  const focusOnlyCount = computed(
    () => [...focusNames.value].filter(n => !crisisNames.value.has(n)).length
  )
  const normalCount = computed(() => {
    const marked = new Set([...focusNames.value, ...crisisNames.value])
    return store.students.filter((/** @type {any} */ s) => !marked.has(s.name)).length
  })

  // ===== 月度统计 =====
  // 一律用 toMonthStr，不用 toISOString().slice(0,7)：后者是 UTC，
  // 东八区每月 1 号 00:00–08:00 会算成上个月。
  const monthTalkCount = computed(() => {
    tickDependency()
    const thisMonth = toMonthStr()
    return store.talks.filter((/** @type {any} */ t) => (t.date || '').startsWith(thisMonth)).length
  })

  const lastMonthTalkCount = computed(() => {
    tickDependency()
    const lastMonth = shiftMonth(-1)
    return store.talks.filter((/** @type {any} */ t) => (t.date || '').startsWith(lastMonth)).length
  })

  const monthTaskDone = computed(() => {
    tickDependency()
    const thisMonth = toMonthStr()
    return store.tasks.filter((/** @type {any} */ t) => t.status === 'done' && (t.completedAt || '').startsWith(thisMonth)).length
  })

  const lastMonthTaskDone = computed(() => {
    tickDependency()
    const lastMonth = shiftMonth(-1)
    return store.tasks.filter((/** @type {any} */ t) => t.status === 'done' && (t.completedAt || '').startsWith(lastMonth)).length
  })

  /**
   * @param {any} current
   * @param {any} last
   */
  function deltaPercent(current, last) {
    if (last === 0) return current > 0 ? 100 : 0
    return Math.round(((current - last) / last) * 100)
  }

  // ===== KPI 卡片 =====
  //
  // `to` 是这张卡点下去该去哪一页，由 Home.vue 接上 router —— 这里只声明去向、
  // 不 import router：本模块是纯计算（tests/useDashboard.test.js 直接喂 store 断言），
  // 掺进路由依赖就没法单测了。
  //
  // 这五项原先各挂着一个 `onClick: () => {}`（空函数）：指针光标、hover 抬升、
  // "可点"的样式都在，点下去**什么都不会发生**。现在要么真的能去，要么不给 `to`
  // （不给 `to` 时 StatCards 连"可点"的样式都不会加）。
  const kpiItems = computed(() => [
    {
      label: '逾期未办',
      value: overdueCount.value,
      icon: 'Warning',
      color: overdueCount.value > 0 ? 'var(--danger-ink)' : 'var(--text-3)',
      bg: overdueCount.value > 0 ? 'var(--danger-soft)' : 'var(--card-2)',
      trend: undefined,
      to: '/tasks'
    },
    {
      label: '在办任务',
      value: store.tasks.filter((/** @type {any} */ t) => t.status !== 'done').length,
      icon: 'List',
      color: 'var(--accent-ink)',
      bg: 'var(--accent-soft)',
      trend: deltaPercent(monthTaskDone.value, lastMonthTaskDone.value),
      to: '/tasks'
    },
    {
      label: '重点学生',
      value: focusCount.value,
      icon: 'User',
      color: 'var(--text-2)',
      bg: 'var(--card-2)',
      trend: undefined,
      to: '/focus'
    },
    {
      label: '心理危机',
      value: crisisCount.value,
      icon: 'Warning',
      color: crisisCount.value > 0 ? 'var(--danger-ink)' : 'var(--text-3)',
      bg: crisisCount.value > 0 ? 'var(--danger-soft)' : 'var(--card-2)',
      trend: undefined,
      to: '/psych'
    }
  ])

  // ===== 工作流状态 =====
  // 这两个以前读的是 settings.backup_schedule / settings.importHistory，
  // 前者全项目没有一处写过、后者同样，于是「备份状态」永远显示写死的「手动」、
  // 「最近导入」永远是 0。现在改读 backupFlow 里真实记录的时间戳。
  const backupStatus = computed(() => {
    // 判定统一走 backupStateOf（首页卡片与设置页状态行必须是同一个结论，
    // 否则会出现"首页说失败、设置页说正常"这种自相矛盾的界面）。
    // 失败时间晚于最后一次成功 = 手上这份备份不是最新的，卡片就不能只说"3天前"。
    const s = backupStateOf(store.settings)
    if (s.failing) return '失败'
    return s.everSucceeded ? relativeTime(s.lastBackupAt) : '从未'
  })

  const recentImportCount = computed(() => {
    const history = store.settings?.importHistory
    if (!Array.isArray(history) || !history.length) return '从未'
    return relativeTime(history[0].at)
  })

  // ===== 6 个月趋势 =====
  const trendChartData = computed(() => {
    const months = []
    const talksData = []
    const tasksData = []
    tickDependency()
    const d = new Date()
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(d.getFullYear(), d.getMonth() - i, 1)
      months.push(`${dt.getMonth() + 1}月`)
      const key = toMonthStr(dt)
      talksData.push(store.talks.filter((/** @type {any} */ t) => (t.date || '').startsWith(key)).length)
      tasksData.push(store.tasks.filter((/** @type {any} */ t) => t.status === 'done' && (t.completedAt || '').startsWith(key)).length)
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
    tickDependency()
    const openTasks = store.tasks.filter((/** @type {any} */ t) => t.status !== 'done')
    const today = toDateStr()
    const overdue = openTasks.filter((/** @type {any} */ t) => t.dueDate && t.dueDate < today).length
    const overdueRate = openTasks.length ? Math.round((overdue / openTasks.length) * 100) : 0

    const thisMonth = toMonthStr()
    const monthTalkStudents = new Set(
      store.talks.filter((/** @type {any} */ t) => (t.date || '').startsWith(thisMonth)).map((/** @type {any} */ t) => t.studentName)
    ).size
    // 谈话对象可能不在花名册上（转专业、新生未建档——录入时学生姓名允许手输），
    // 于是分子会大于分母，算出「覆盖率 150%」这种数。占比类指标一律封顶到 100%，
    // 并把「有人不在花名册」当作一条可执行的提示，而不是显示一个荒谬的百分比。
    const offRoster = monthTalkStudents > store.students.length
    const coverage = store.students.length
      ? Math.min(100, Math.round((monthTalkStudents / store.students.length) * 100))
      : 0
    const focusRate = store.students.length
      ? Math.min(100, Math.round((focusCount.value / store.students.length) * 100))
      : 0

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
        note: offRoster
          ? '有谈话对象不在花名册，建议补建档'
          : coverage < 50
            ? '多数学生本月未谈，可排期'
            : '覆盖较广',
        level: offRoster || coverage < 50 ? 'warn' : 'ok'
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
  const recentTalks = computed(() =>
    [...store.talks].sort((/** @type {any} */ a, /** @type {any} */ b) => String(b.date).localeCompare(String(a.date))).slice(0, 5)
  )

  // ===== 优先级展示 =====
  /** @param {any} p */
  function prioLabel(p) {
    return PRIO_MAP[p]?.n || p || '常规'
  }

  /** @param {any} p */
  function prioVariant(p) {
    if (p === 'P0') return 'danger'
    if (p === 'P1') return 'warning'
    return 'default'
  }

  /** 勾选/取消今日待办。写回 completedAt 并落盘。 */
  /** @param {any} task */
  function toggleTask(task) {
    const status = task.status === 'done' ? 'todo' : 'done'
    mutation.updateRecord({
      collection: 'tasks',
      id: task.id,
      patch: { status, completedAt: status === 'done' ? toDateStr() : '' },
      expectedRevision: task.revision,
      reason: 'dashboard:toggle-task'
    })
  }

  return {
    greeting,
    todayDateStr,
    alerts,
    riskAlerts,
    gapAlerts,
    weeklySuggestions,
    ruleCount,
    criticalCount,
    warningCount,
    showAllAlerts,
    displayedAlerts,
    todayTasks,
    doneTodayCount,
    isTaskOverdue,
    overdueCount,
    overdueDays,
    focusCount,
    crisisCount,
    focusOnlyCount,
    normalCount,
    monthTalkCount,
    lastMonthTalkCount,
    kpiItems,
    backupStatus,
    recentImportCount,
    trendChartData,
    insights,
    recentTalks,
    prioLabel,
    prioVariant,
    toggleTask
  }
}
