/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * P12 预警趋势追踪
 *
 * 每天对「当前命中预警」拍一次快照（rules × 人次），存 localStorage。
 * · 同一天重复扫描只覆盖当天快照，不累计
 * · 最多保留 90 天
 * · 首页预警区渲染 14 日迷你趋势条；也可供「预警规则面板」复用
 */
import { scanAlerts } from './alertRules'

const KEY = 'wb:alertTrend'

function load () {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch (_) {
    return []
  }
}

/** @param {any} list */
function save (list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch (_) { /* 空间不足等：忽略 */ }
}

/** 拍当天快照（幂等：同天覆盖）。返回当天快照。 */
/** @param {any} store */
export function snapshotAlertTrend (store) {
  const today = new Date().toISOString().slice(0, 10)
  /** @type {{date:string, total:number, byRule:Record<string, number>}} */
  const entry = { date: today, total: 0, byRule: {} }
  try {
    const alerts = scanAlerts(store, { settings: store.settings || {} })
    for (const a of /** @type {Array<any>} */ (alerts)) {
      entry.byRule[a.ruleId] = (entry.byRule[a.ruleId] || 0) + 1
    }
    entry.total = alerts.length
  } catch (_) { /* 扫描失败不阻塞 */ }

  const list = load()
  const last = list[list.length - 1]
  if (last && last.date === today) list[list.length - 1] = entry
  else list.push(entry)
  if (list.length > 90) list.splice(0, list.length - 90)
  save(list)
  return entry
}

/** 最近 n 天趋势（不足 n 天返回全部）。 */
export function alertTrend (days = 14) {
  return load().slice(-days)
}
