/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班级画像（P3-3）：班级级趋势与风险汇总。数字全部来自 buildContext / rankAlerts，
 * 不另算一套 —— 与预警面板、画像页、首页统计同源，避免「这边说 3 人、那边说 5 人」。
 */

import { getAlertContexts } from './alertContext'
import { rankAlerts } from '../ai-core/alertRules'

/**
 * @param {any} store
 * @returns {Array<{
 *   className:string, studentCount:number, alertCount:number, criticalCount:number,
 *   warningCount:number, totalAbsentDays:number, avgGpa:number|null, focusL1Count:number
 * }>}
 */
export function buildClassProfiles(store) {
  const contexts = getAlertContexts(store)
  const { byStudent } = rankAlerts(store)

  const classes = new Map()
  for (const ctx of contexts) {
    const className = String(ctx.class || '未分班')
    if (!classes.has(className)) {
      classes.set(className, {
        className,
        studentCount: 0,
        alertCount: 0,
        criticalCount: 0,
        warningCount: 0,
        totalAbsentDays: 0,
        gpaSum: 0,
        gpaCount: 0,
        focusL1Count: 0,
        alertStudentIds: new Set()
      })
    }
    const c = classes.get(className)
    c.studentCount += 1
    if (Number(ctx.monthAbsentDays) > 0) c.totalAbsentDays += Number(ctx.monthAbsentDays)
    if (ctx.gpa != null) { c.gpaSum += Number(ctx.gpa); c.gpaCount += 1 }
    if (ctx.focusLevel === 'L1') c.focusL1Count += 1
  }

  for (const [studentId, entry] of byStudent) {
    const ctx = contexts.find((/** @type {any} */ x) => x.id === studentId)
    const className = ctx ? String(ctx.class || '未分班') : '未分班'
    const c = classes.get(className)
    if (!c) continue
    c.alertCount += entry.hits.length
    c.alertStudentIds.add(studentId)
    for (const hit of entry.hits) {
      if (hit.severity === 'critical') c.criticalCount += 1
      if (hit.severity === 'warning') c.warningCount += 1
    }
  }

  return [...classes.values()]
    .map((/** @type {any} */ c) => ({
      className: c.className,
      studentCount: c.studentCount,
      alertCount: c.alertCount,
      criticalCount: c.criticalCount,
      warningCount: c.warningCount,
      totalAbsentDays: c.totalAbsentDays,
      avgGpa: c.gpaCount ? Math.round((c.gpaSum / c.gpaCount) * 100) / 100 : null,
      focusL1Count: c.focusL1Count,
      alertStudentCount: c.alertStudentIds.size
    }))
    .sort((a, b) => String(a.className).localeCompare(String(b.className), 'zh-Hans-CN'))
}
