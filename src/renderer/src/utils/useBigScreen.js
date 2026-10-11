/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 数据大屏聚合（工作台概览态的图表数据源）。
 *
 * 与 useDashboard 的分工：useDashboard 给"状态词/数字"（三卡、今日待办等），
 * 本模块给"图表数据"（趋势/玫瑰/预警分布/闭环三环），全部由 store 现算、
 * 口径单测锁定。UI 只负责把这里的结果画出来。
 *
 * 图表口径约定：
 *   · 月份统一 `shiftMonth(offset)` 生成，`YYYY-MM` 前缀匹配记录日期；
 *   · 谈话/任务完成/出勤率的逐月计数与 useDashboard 的 monthTalkCount /
 *     monthTaskDone 口径一致（避免"大屏说 12 次、首页说 10 次"）；
 *   · 预警来源把 scanAlerts 的 9 个 category 归并为 6 个业务组，危险度
 *     用各组 critical 数标定（色阶交给 UI）。
 */
import { computed } from 'vue'
import { useDashboard } from './useDashboard'
import { scanAlerts } from './alertRules'
import { toMonthStr, shiftMonth } from './dates'
import { isPsychCrisis } from './psych'
import { taskOverview } from './taskStats'

/** 近半年（含本月）月份标签，如 ['26-05','26-06',…] */
function lastMonths(n = 6) {
  return Array.from({ length: n }, (_, i) => shiftMonth(i - (n - 1)))
}

/** 取一条考勤记录的日期（新字段 attStartDate，兼容旧 date） */
function attDate(a) {
  return String(a && (a.attStartDate || a.date) || '')
}

/** 预警来源归并组：9 个 category → 6 个业务组 */
const ALERT_GROUPS = [
  { name: '学业', cats: ['academic'] },
  { name: '心理', cats: ['psychology', 'family'] },
  { name: '谈话', cats: ['talk'] },
  { name: '考勤', cats: ['attendance'] },
  { name: '行为与安全', cats: ['activity', 'discipline', 'safety'] },
  { name: '就业与事务', cats: ['employment'] }
]

export function useBigScreen(store) {
  // 复用首页同一套统计口径（三卡的 crisis/focusOnly/normal 与大屏玫瑰图必须一致）
  const dash = useDashboard(store)

  /** 空库判定：图表区整体换成优雅空态 */
  const hasAnyData = computed(() =>
    (store.students && store.students.length > 0) ||
    (store.talks && store.talks.length > 0) ||
    (store.attendance && store.attendance.length > 0) ||
    (store.tasks && store.tasks.length > 0)
  )

  /**
   * 大图 · 近半年工作节奏趋势（面积图）
   * 三序列：谈心谈话人次 / 考勤记录条数 / 完成任务数
   */
  const trend = computed(() => {
    const months = lastMonths(6)
    const countBy = (list, dateOf) =>
      months.map(m => (list || []).filter(r => dateOf(r).startsWith(m)).length)
    return {
      months: months.map(m => `${Number(m.slice(5))}月`),
      talks: countBy(store.talks, t => String(t.date || '')),
      attendance: countBy(store.attendance, attDate),
      tasks: countBy(store.tasks, t =>
        t.status === 'done' ? String(t.completedAt || '') : '')
    }
  })

  /** 玫瑰图 · 关注群体构成（口径与 StudentDonut 相同，色值交给 UI 按危险度标） */
  const rose = computed(() => {
    const rows = [
      { name: '心理危机', value: dash.crisisCount.value },
      { name: '重点关注', value: dash.focusOnlyCount.value },
      { name: '其余在读', value: dash.normalCount.value }
    ]
    return rows.filter(r => r.value > 0)
  })
  /** 需关注总人数（玫瑰图中心）：focus ∪ crisis 去重，不重复计数 */
  const roseFocusTotal = computed(() => {
    const names = new Set()
    for (const f of store.focus || []) {
      if (!(f.level && f.level !== 'L0')) continue
      const n = f.studentName || f.student_name
      if (n && store.studentByName(n)) names.add(n)
    }
    for (const p of store.psych || []) {
      if (!isPsychCrisis(p)) continue
      const n = p.studentName || p.student_name
      if (n && store.studentByName(n)) names.add(n)
    }
    return names.size
  })

  /** 预警来源分布：6 组计数 + 各组 critical 数 */
  const alertDist = computed(() => {
    const alerts = scanAlerts(store)
    return ALERT_GROUPS.map(g => {
      const hit = alerts.filter(a => g.cats.includes(a.category))
      return {
        name: g.name,
        value: hit.length,
        critical: hit.filter(a => a.severity === 'critical').length
      }
    }).filter(g => g.value > 0)
  })
  const alertTotal = computed(() => scanAlerts(store).length)
  const alertCriticalTotal = computed(() =>
    scanAlerts(store).filter(a => a.severity === 'critical').length)

  /**
   * 本月闭环三环（0~100 的完成度图形，不是 KPI 数字墙）：
   *   1. 任务闭环 —— 已完成 / 全部任务
   *   2. 谈话覆盖 —— 本月谈过话的关注学生 / 需关注学生总数
   *   3. 出勤健康 —— 本月考勤记录中出勤占比
   */
  const closure = computed(() => {
    const thisMonth = toMonthStr()
    const ov = taskOverview(store.tasks || [])
    const totalTasks = ov.total || 0
    const doneTasks = ov.done || 0
    const taskPct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0

    // 需关注学生（口径与 useDashboard 的 focusNames 一致：仍在册 + 有 level）
    const watchNames = new Set()
    for (const f of store.focus || []) {
      if (!(f.level && f.level !== 'L0')) continue
      const n = f.studentName || f.student_name
      if (n && store.studentByName(n)) watchNames.add(n)
    }
    const monthTalkNames = new Set(
      (store.talks || [])
        .filter(t => String(t.date || '').startsWith(thisMonth))
        .map(t => t.studentName || '')
        .filter(Boolean)
    )
    const covered = [...watchNames].filter(n => monthTalkNames.has(n)).length
    const talkPct = watchNames.size ? Math.round((covered / watchNames.size) * 100) : 0

    const monthAtt = (store.attendance || []).filter(a => attDate(a).startsWith(thisMonth))
    const absents = monthAtt.filter(a => a.isAbsent === true).length
    const attPct = monthAtt.length
      ? Math.round(((monthAtt.length - absents) / monthAtt.length) * 100)
      : 0

    return [
      { key: 'task', label: '任务闭环', value: taskPct, text: `${doneTasks}/${totalTasks}` },
      { key: 'talk', label: '谈话覆盖', value: talkPct, text: `${covered}/${watchNames.size}` },
      { key: 'att', label: '出勤健康', value: attPct, text: `${monthAtt.length - absents}/${monthAtt.length}` }
    ]
  })

  return {
    hasAnyData,
    trend,
    rose,
    roseFocusTotal,
    alertDist,
    alertTotal,
    alertCriticalTotal,
    closure
  }
}
