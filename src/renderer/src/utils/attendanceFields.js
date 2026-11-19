/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 考勤记录的字段读取 —— 全项目**唯一**一处。
 *
 * 为什么需要这个文件
 * ─────────────────
 * 考勤记录存在两套字段名，而且**写入方只写其中一套**：
 *
 *   ① 现在这套（demo.js 三处生成器、Attendance.vue 的 useCrud 默认值 /
 *      onBulkSubmit / openTimeLeave、记录编辑器 recordEditorFields.js 都写它）：
 *        type          '请假' | '缺勤' | '迟到'
 *        startDate / endDate      日期区间，跨天请假时两者不同
 *        startPeriod / endPeriod  节次区间
 *        course / reason / className / dayOfWeek
 *
 *   ② 旧的一套（辅导员平台搬过来的历史记录，本次修复前**没有任何写入方**）：
 *        status   '到校' | '迟到' | '请假' | '缺勤'   ← 注意有「到校」
 *        date     单日
 *        period   单节
 *        notes    说明
 *
 * Attendance.vue 一直靠 `r.type || r.status`、`r.startDate || r.date` 这种
 * 就地写法的兼容层同时认两套。问题是这份兼容层**只写在页面里**，别的读取方
 * 各写各的，于是必然漂：
 *
 *   · `alertRules.js` 读 `a.date` / `a.status` —— 两套都不认，读的是空气：
 *     「连续缺勤」「本月出勤率」两条规则恒不触发，`buildContext` 里
 *     喂给「最近活动记录」的考勤日期全是 undefined（被 `.filter(Boolean)` 丢掉）。
 *   · `StudentProfileDrawer.vue` 读 `a.status === '缺勤'` —— 学生档案的
 *     「缺勤次数」恒为 0。
 *   · `utils/normalize/attendance.js` 只认①、且往②的方向规范化，零调用方
 *     （连同它的导出一起删了，见本次提交说明）。
 *
 * 所以这里把「一条考勤记录的某个语义字段到底读哪几个键」收成一处。
 * 各页面继续用这些函数，就不会再出现"某个页面认得、另一个页面不认得"。
 *
 * 关于缺省的取舍（**刻意如此，不是漏写**）
 * ──────────────────────────────────────
 * 这几个函数返回 `''` 而不是猜一个默认值。理由：
 *   · 猜默认值会把"这条记录根本没填"和"填了空"混成一种，规则引擎那边
 *     就没法区分"没有考勤记录"（出勤率应为 -1）和"考勤记录说他在校"；
 *   · 只有**展示**需要兜底（页面上总得显示点什么），而展示兜底是各页面
 *     自己的文案选择 —— 比如 Attendance.vue 列表里没写类型就显示「请假」。
 *     所以那边保留 `attType(r) || '请假'`，兜底留在页面，语义留在本文件。
 */
import { ATTENDANCE_TYPES } from './constants/status'

/**
 * 考勤类型枚举。**值的出处是 constants/status.js 的 ATTENDANCE_TYPES** ——
 * 这里只保留 `ATT_TYPES` 这个名字（Attendance.vue 与 AI 写工具的词表都按它引用），
 * 不再自己写一份字面量：同一份列表在同一棵目录里存两遍，改一处忘一处，
 * 就是本文件开头写的那种"某个页面认得、另一个不认得"。
 */
export const ATT_TYPES = ATTENDANCE_TYPES

/**
 * 类型：新记录读 `type`，旧记录读 `status`。
 *
 * 旧 schema 还有一个 '到校'，那是个**只有旧数据才可能有**的值：现在的写入方
 * 只登记异常（"默认全员正常上课，只生成异常记录"），不写正课记录。
 * 所以 '到校' 不会出现在新数据里，这里也不需要特殊处理 —— 它既不是
 * '缺勤' 也不是 '请假'/'迟到'，天然落进"其他"。
 */
export function attType(/** @type {any} */ r) {
  if (!r) return ''
  return r.type || r.status || ''
}

/** 起始日期：新记录 `startDate`，旧记录 `date` */
export function attStartDate(/** @type {any} */ r) {
  if (!r) return ''
  return r.startDate || r.date || ''
}

/**
 * 结束日期：新记录 `endDate`；只写了开始日期（单日）时退回它；
 * 旧记录退回 `date`。跨天请假的区间靠它闭合。
 */
export function attEndDate(/** @type {any} */ r) {
  if (!r) return ''
  return r.endDate || r.startDate || r.date || ''
}

/** 起始节次：新记录 `startPeriod`，旧记录 `period`。返回数字或 null */
export function attStartPeriod(/** @type {any} */ r) {
  if (!r) return null
  const v = r.startPeriod ?? r.period
  return v == null || v === '' ? null : Number(v)
}

/** 结束节次；缺省退回起始节次（单节课） */
export function attEndPeriod(/** @type {any} */ r) {
  if (!r) return null
  const v = r.endPeriod ?? r.startPeriod ?? r.period
  return v == null || v === '' ? null : Number(v)
}

/**
 * 这条考勤记录是否覆盖 (dateStr, period) 这个格子 —— **判定只有这一处**。
 *
 * 从 Attendance.vue 的 recordOf 里抽出来（评审 2.3）：那段原先在模板里逐格调用，
 * 每次对**全表** attendance 做 find，一屏 7×N 个格子就是数百次全表扫描。
 * 抽成纯函数之后，区间闭合与「缺省节次」这两个最容易写错的边界能被单测钉住。
 */
export function attCovers(/** @type {any} */ r, /** @type {any} */ dateStr, /** @type {any} */ period) {
  if (!r) return false
  return attStartDate(r) <= dateStr && dateStr <= attEndDate(r) &&
    (attStartPeriod(r) ?? -1) <= period && period <= (attEndPeriod(r) ?? 999)
}

/**
 * 预筛：这个学生的考勤记录。渲染路径上先筛一次、再在结果里 find，
 * 把每个格子的代价从「全表」降到「这个人的记录数」。
 * studentId 为空时返回空数组（没选中学生就没有格子记录可显示）。
 */
export function attRecordsOf(/** @type {any} */ records, /** @type {any} */ studentId) {
  if (!studentId) return []
  return (Array.isArray(records) ? records : []).filter(a => a && a.studentId === studentId)
}

/** 说明：新记录 `reason`，旧记录 `notes` */
export function attReason(/** @type {any} */ r) {
  if (!r) return ''
  return r.reason || r.notes || ''
}

/** 是否缺勤。**所有地方都该用这个**，别各写各的 `=== '缺勤'` */
export function isAbsent(/** @type {any} */ r) {
  return attType(r) === '缺勤'
}

/**
 * 本月缺勤**天数**（跨天请假/缺勤是一条记录带 startDate~endDate 区间，
 * 展开成逐日集合后去重；只数落在指定月份里的日期）。
 *
 * 这是「按天不按条」的唯一实现：风险雷达与预警上下文都用它，别再各自
 * 用 `filter(isAbsent).length` 数记录条数 —— 那会把跨 5 天的请假算成 1 次。
 *
 * @param {Array<any>} records
 * @param {string} monthPrefix 'YYYY-MM'
 * @returns {number}
 */
export function absentDaysInMonth(records, monthPrefix) {
  const prefix = String(monthPrefix || '')
  if (!/^\d{4}-\d{2}$/.test(prefix)) return 0
  const days = new Set()
  for (const r of Array.isArray(records) ? records : []) {
    if (!isAbsent(r)) continue
    const startStr = String(attStartDate(r) || '').slice(0, 10)
    const endStr = String(attEndDate(r) || startStr).slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr)) continue
    const start = new Date(`${startStr}T00:00:00Z`)
    let end = new Date(`${/^\d{4}-\d{2}-\d{2}$/.test(endStr) ? endStr : startStr}T00:00:00Z`)
    if (Number.isNaN(start.getTime())) continue
    if (Number.isNaN(end.getTime()) || end < start) end = new Date(start)
    // 一条异常记录不可能合法地跨好几年；封顶防止脏数据把循环拖爆。
    const cursor = new Date(start)
    let steps = 0
    while (cursor <= end && steps < 400) {
      const key = cursor.toISOString().slice(0, 10)
      if (key.slice(0, 7) === prefix) days.add(key)
      cursor.setUTCDate(cursor.getUTCDate() + 1)
      steps += 1
    }
  }
  return days.size
}

/**
 * 批量登记完成回显（「最后一厘米」批次 4.2）：按类型分桶。
 *
 * 为什么单独抽纯函数：批量条一次能登记多节，用户需要知道"这几节各是什么"，
 * 而不只是一句"成功了"。类型仍取自同一份字段口径（`type`，旧记录回退
 * `status`），不在这里另造第二套枚举。
 *
 * @param {Array<any>} rows 带 type/status 的记录
 * @returns {string} 如「请假 2、缺勤 1」；空数组返回空串
 */
export function bulkTypeSummary(rows) {
  const count = new Map()
  for (const r of Array.isArray(rows) ? rows : []) {
    const t = String(attType(r) || '考勤')
    count.set(t, (count.get(t) || 0) + 1)
  }
  return [...count.entries()].map(([t, n]) => `${t} ${n}`).join('、')
}
