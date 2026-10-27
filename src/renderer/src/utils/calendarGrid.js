/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 月视图日历格子的排布。
 *
 * ── 为什么从 Tasks.vue 挪出来 ────────────────────────────────────
 * 原来这 35 行写在组件的 computed 里，于是"日历上到底画了什么"只能靠肉眼看
 * 界面来验。搬出来之后它是一串**纯函数**：给一组日程 + 一组备忘录 + 今天，
 * 返回每个格子里该显示什么 —— 这正是那四个 bug 里最难发现的一个的所在
 * （备忘录只在截止日那天露一次面，见 `utils/taskStats.js` 的 memoOnDay）。
 *
 * 近期视角（当天 + 未来 7 天）由右侧议程（utils/taskAgenda.js）承担，
 * 日历只负责"这个月大概长什么样"，所以不再保留周视图。
 */
import { today } from './dates'
import { nodeWithinRange } from './scheduleNode'
import { memoOnDay } from './taskStats'

/** 星期表头（周一起） */
export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']

/** 一格最多画几条，超出的折成「+N」。 */
export const MONTH_CELL_LIMIT = 2

/** 「2026年 10月」——月视图的标题
 * @param {any} year
 * @param {any} monthIndex
 */
export function monthTitle(year, monthIndex) {
  return `${year}年 ${monthIndex + 1}月`
}

/** 「10月5日」——标题与提示语里用的短写法
 * @param {any} dateStr
 */
export function dayText(dateStr) {
  if (!dateStr) return ''
  return `${Number(dateStr.slice(5, 7))}月${Number(dateStr.slice(8, 10))}日`
}

/** 这一天里的事件：日程在前、备忘录在后（日程是"天"级的，备忘录是"这一格的事"）
 * @param {any} dateStr
 * @param {any[]} nodes
 * @param {any[]} tasks
 * @param {any} todayStr
 */
function eventsOn(dateStr, nodes, tasks, todayStr) {
  const scheduleEvents = nodes
    .filter(n => n && nodeWithinRange(n, dateStr))
    .map(n => ({ ...n, kind: 'schedule', key: n.id }))
  const memoEvents = tasks
    .filter(t => memoOnDay(t, dateStr, todayStr))
    .map(t => ({
      kind: 'memo',
      key: `memo_${t.id}`,
      title: t.title,
      priority: t.priority,
      done: t.status === 'done',
      dueDate: t.dueDate
    }))
  return [...scheduleEvents, ...memoEvents]
}

/** 一个真格子（属于本月的 42 格中的一格）
 * @param {any} dateStr
 * @param {any} todayStr
 * @param {any[]} nodes
 * @param {any[]} tasks
 * @param {any} limit
 */
function realCell(dateStr, todayStr, nodes, tasks, limit) {
  const date = new Date(`${dateStr}T00:00:00`)
  const events = eventsOn(dateStr, nodes, tasks, todayStr)
  return {
    key: dateStr,
    day: date.getDate(),
    isCurrentMonth: true,
    isToday: dateStr === todayStr,
    isWeekend: date.getDay() === 0 || date.getDay() === 6,
    dateStr,
    // `events` 是完整清单（当日详情、测试用它）；画在格子上的是前 limit 条，
    // 其余的折成 hiddenCount 由界面显示「+N」。两者永远同源，不会各画一份。
    events,
    visibleEvents: events.slice(0, limit),
    hiddenCount: Math.max(0, events.length - limit)
  }
}

/**
 * 月视图的 42 格。
 *
 * 前后补白的那几格是**空的**（`isCurrentMonth: false`、`dateStr: ''`、
 * `events: []`）—— 不是"上下个月的灰格子"，点不动、也不画事件。月历在这里
 * 只是"这个月大概长什么样"，补白格再画事件只会让已经够密的格子更密。
 * @param {any} year
 * @param {any} monthIndex
 * @param {{nodes?: any[], tasks?: any[], todayStr?: string}} [opts]
 */
export function monthCells(year, monthIndex, { nodes = [], tasks = [], todayStr = today() } = {}) {
  const cells = []
  const firstDay = new Date(year, monthIndex, 1)
  const lastDay = new Date(year, monthIndex + 1, 0)
  const startWeekday = (firstDay.getDay() + 6) % 7 // 周一=0

  const prevMonthLast = new Date(year, monthIndex, 0)
  for (let i = startWeekday - 1; i >= 0; i--) {
    const d = prevMonthLast.getDate() - i
    cells.push({ key: `p${d}`, day: d, isCurrentMonth: false, isToday: false, isWeekend: false, dateStr: '', events: [], visibleEvents: [], hiddenCount: 0 })
  }
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    cells.push(realCell(dateStr, todayStr, nodes, tasks, MONTH_CELL_LIMIT))
  }
  const remaining = 42 - cells.length
  for (let d = 1; d <= remaining; d++) {
    cells.push({ key: `n${d}`, day: d, isCurrentMonth: false, isToday: false, isWeekend: false, dateStr: '', events: [], visibleEvents: [], hiddenCount: 0 })
  }
  return cells
}
