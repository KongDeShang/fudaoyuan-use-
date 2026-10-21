/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 工作任务统计。
 *
 * 抽出来的理由和 `graduateStats.js`、`scoreStats.js` 一样：**同一件事写了好几遍**。
 * "这条任务逾期了吗" 在这批之前有三个实现：
 *
 *   utils/useDashboard.js:68   isTaskOverdue(task)  → 字符串比大小   （首页在用）
 *   views/Tasks.vue:500        isTaskOverdue(t)     → 字符串比大小   （任务页在用，注释说自己抄的就是首页那份）
 *   utils/ai/answerBuilders.js buildTasks   t.status !== 'done' && isOverdue(t.dueDate)
 *                                                   → **Date 比大小**（AI 在用）
 *
 * 前两个是刻意的重复（Tasks.vue 那段注释写清了为什么不复用 useDashboard 的），
 * 第三个不是 —— 它是照着页面"抄"的，抄的时候把比较方式换掉了。
 *
 * ── 两种比较什么时候会给出不同答案 ────────────────────────────────
 * 截止日全是零填充的 `YYYY-MM-DD` 时，两者结果永远一致。会分叉的是三种输入：
 *
 *   '2026/10/5'                 字符串：'/' > '-'，永远"不逾期"；Date：能解析，逾期
 *   '2026-10-2'（月日不补零）    字符串：'2' > '0'，判成不逾期；Date：逾期
 *   '2026-10-02T16:00:00.000Z'  字符串：按前 10 字符当 10-02，逾期；
 *                               Date：UTC 16 点 = 本地次日 0 点，不算逾期
 *
 * 这些输入从哪来：界面上的日期选择器写死 `value-format="YYYY-MM-DD"`（EditorModal），
 * 演示数据也是补零的，**但导入不是** —— `utils/normalize/task.js` 把 `dueDate`
 * 原样透传，Excel 里写 `2026/10/5` 就原样进来。所以这不是理论分叉。
 *
 * ── 取哪一边 ──────────────────────────────────────────────────
 * 取**页面那一份，原样**：字符串比大小。理由有二。
 * 一，三处里两处已经是它，改成它是把多数派写下来，不是发明新规则。
 * 二，Tasks.vue 那段注释给的理由成立：`new Date('2026-10-02')` 按 **UTC** 解析，
 * 在东八区是当天 08:00、在西五区是**前一天 19:00** —— 同一个截止日在不同时区
 * 会判成不同的天。只比 `YYYY-MM-DD` 字符串没有这个问题。
 *
 * ⚠️ 上面第一种输入（斜杠日期）在字符串比较下**永远判成不逾期**，这是个已知的
 * 坏行为，属于导入数据的格式问题，**不是本次重构该顺手改的口径**。
 * 已经记在问题清单里，等裁决；在它被裁决之前，页面和 AI 至少是**一致地错**。
 * （一致地错 > 各自对一半：后者会让用户看到"顶部写着逾期 11 条、
 *   AI 说有 4 条、列表里一条都不标"，无从判断该信谁。）
 */
import { today } from './dates'

/** 已完成的任务不参与逾期判断，即使截止日已经过了 */
export const TASK_DONE = 'done'

/**
 * 状态值 → 中文名。
 *
 * 记录里存的是 `todo / doing / done`，**页面上一律显示中文**（Tasks.vue:481 的
 * 表单选项就是这三条）。少了这张表，AI 按状态分组时会直接报出 `doing：1 项`
 * —— 用户在任何界面上都没见过这个词，会以为系统里多了一种状态。
 *
 * 放在这里而不是 answerShape.js：这是**栏目的枚举**，和逾期判定同属"任务这个
 * 栏目长什么样"的一件事，改一处就该改一处。⚠️ 将来新增状态时 Tasks.vue 的选项表
 * 与本表要一起加（两张表目前没有强制绑定，已记在问题清单的「栏目页字段枚举统一」）。
 */
export const TASK_STATUS_LABELS = { todo: '待办', doing: '进行中', done: '已完成' }

/**
 * 这条任务逾期了吗（未完成 + 截止日已过）。
 *
 * ⚠️ 收的是**整个 task 对象**。`utils/dates.js` 里另有一个 `isOverdue(date)`，
 * 收的是一个日期字符串，两个函数同名反契约 —— 传错了不报错，只是恒为 false：
 * 本页历史上有过"顶部写着逾期 11 条、列表里一条都不标"，就是这么来的
 * （`new Date({...})` → Invalid Date → 比较恒假）。所以这个名字永远带 Task。
 */
/** @param {any} task
 * @param {any} [todayStr] */
export function isTaskOverdue(task, todayStr) {
  if (!task) return false
  if (task.status === TASK_DONE) return false
  if (!task.dueDate) return false
  // 第二个参数是"注入的今天"（J3 跨天刷新用），只认字符串。
  // 非字符串（例如误把本函数直接当 Array.filter 回调，index 会落进这个参数位）
  // 一律退回实时今天 —— 宁可忽略误传，也不要让"很多天"的判定整片失真。
  const day = typeof todayStr === 'string' ? todayStr : today()
  return String(task.dueDate) < day
}

/** 逾期多少天（未完成且已过期时才有意义；页面只在逾期行上显示它） */
/** @param {any} task */
export function overdueDays(task) {
  if (!task || !task.dueDate) return 0
  return Math.floor((Date.now() - new Date(task.dueDate).getTime()) / 86400000)
}

/**
 * 「逾期」这个**筛选项**的键。
 *
 * ⚠️ 它不是一种状态值：记录里只有 `todo / doing / done`，`overdue` 是算出来的
 * 统计指标（未完成 + 截止日已过），**不能**写进记录、也不能当成第四种状态。
 * 它出现在这里，是因为任务页顶部四个统计卡是"点一下筛一类"：三个状态卡与
 * 逾期卡得共用同一个筛选变量。分成两个变量（filterStatus + filterOverdue）
 * 会立刻打架 —— 点了「逾期」再点「待办」，两个条件叠加，而界面上只有一个
 * 下拉能显示当前筛的是什么（见 Tasks.vue 里那段注释）。
 */
export const TASK_OVERDUE = 'overdue'

/**
 * 这条任务算不算命中了某个筛选项。`key` 为空 = 不筛（全部通过）。
 *
 * 逾期走 `isTaskOverdue`（与统计卡上的数字同源），状态直接比字段值 ——
 * 关键在于**两个数不能各自算**：卡片上写「逾期 3」、点进去只筛出 2 条，
 * 用户会先怀疑数据坏了，而不是怀疑这里。
 */
/** @param {any} task
 * @param {any} key */
export function matchesTaskFilter(task, key) {
  if (!key) return true
  if (!task) return false
  if (key === TASK_OVERDUE) return isTaskOverdue(task)
  return task.status === key
}

/**
 * 这条备忘录该不该出现在日历的**这一天**。
 *
 * 原先日历写的是 `t.dueDate === dateStr` —— 一条备忘录只在截止日那天露一次面，
 * 那天没翻开日历就再也见不到它（逾期之后反而不出现，而那正是最该被看见的时候）。
 *
 * 现在的口径：从**截止日**起一直挂到**今天**为止，做完就不挂。于是有三种格子：
 *   · 还没到截止日       → 不出现（等它到）
 *   · 截止日当天         → 出现
 *   · 截止日已过、未完成 → 一直出现到今天（连成一条"我还欠着"）
 * **不往将来铺**：`dueDate <= 当天` 字面上也包含将来的每一天，那样月底每个格子
 * 里都堆着月初那几条，日历就废了。将来的日子只在它自己的截止日上出现。
 *
 * @param {{dueDate?:string, status?:string}} task
 * @param {string} dateStr  格子是哪一天（YYYY-MM-DD）
 * @param {string} [todayStr] 今天（注入是为了能测，别在这里 new Date）
 */
export function memoOnDay(task, dateStr, todayStr = today()) {
  if (!task || !task.dueDate || !dateStr) return false
  if (task.status === TASK_DONE) return false
  const due = String(task.dueDate)
  const day = String(dateStr)
  if (due > day) return false    // 还没到
  if (due === day) return true   // 当天
  return day <= String(todayStr) // 逾期：挂到今天为止，不铺向将来
}

/**
 * 任务总览。`list` 传 store.tasks。
 *
 * `overdueHigh` 是逾期里 P0/P1 的条数 —— 目前只有 AI 的答句用它
 * （"已逾期 N 项，其中高优先级 M 项"）。放在这里是因为它和 overdue 必须
 * 出自同一次筛选，否则"其中"两个字就不成立了。
 */
/** @param {any} list */
export function taskOverview(list, todayStr = today()) {
  const rows = Array.isArray(list) ? list : []
  let todo = 0
  let doing = 0
  let done = 0
  let overdue = 0
  let overdueHigh = 0
  for (const t of rows) {
    if (!t) continue
    if (t.status === 'todo') todo++
    if (t.status === 'doing') doing++
    if (t.status === TASK_DONE) done++
    if (isTaskOverdue(t, todayStr)) {
      overdue++
      if (t.priority === 'P0' || t.priority === 'P1') overdueHigh++
    }
  }
  return { total: rows.length, todo, doing, done, overdue, overdueHigh }
}
