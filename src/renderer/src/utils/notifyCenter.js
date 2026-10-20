/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 通知中心（P8）
 *
 * 本地纯算法的「铃铛」：应用内的重要变化不靠服务端推送，靠本机数据现算——
 *   · 预警规则命中（复用 scanAlerts，同一条规则同一批人数只提示一次，人数变化再提示）
 *   · 数据体检发现问题（复用 runDataHealth）
 *
 * 设计约束：
 *   · 通知持久化在 localStorage，重启不丢；上限 60 条，超出丢最旧的。
 *   · 同一条「签名」去重：数量不变只更新时间戳，不重复刷屏；数量变化视为新告警。
 *   · 桌面通知走 Notification API：Electron 环境默认可用；浏览器 dev 里若未授权
 *     静默跳过（不主动弹授权框，界面铃铛不受影响）。
 *   · 纯本地，不上传任何数据。
 */

import { scanAlerts } from './alertRules'
import { runDataHealth } from './ai/dataHealth'

const KEY = 'wb:notifications'
const CAP = 60

let notifications = load()

/**
 * v2.8 数据模型：`readAt` 与 `resolvedAt` 分开。
 *   · readAt    = 用户看见过（可批量清零角标）
 *   · resolvedAt= 这条提醒对应的来源确实处理/解除了
 *
 * 旧版只有 `unread` 布尔值：打开面板一次全部置 false，于是"已读"被误当成
 * "已处理"，预警明明还在也被当成处理完。迁移时把旧的 false 映射成已读，
 * resolvedAt 留空 —— **已读不等于已处理**。
 */
function normalizeItem (raw) {
  const n = (raw && typeof raw === 'object') ? raw : {}
  const at = n.at || new Date().toISOString()
  const legacyRead = n.unread === false
  return {
    id: n.id || `n${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: n.type || 'info',
    title: String(n.title || ''),
    body: String(n.body || ''),
    route: String(n.route || ''),
    at,
    readAt: n.readAt || (legacyRead ? at : null),
    resolvedAt: n.resolvedAt || null,
    sourceKey: String(n.sourceKey || n.sig || n.id || ''),
    sig: String(n.sig || '')
  }
}

function load () {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.map(normalizeItem) : []
  } catch (_) {
    return []
  }
}

function save () {
  try {
    localStorage.setItem(KEY, JSON.stringify(notifications.slice(0, CAP)))
  } catch (_) { /* 存储满或不可用时不阻塞主流程 */ }
  emit()
}

/**
 * 变更订阅。
 *
 * `notifications` 是模块级普通数组，Vue 看不到它的改动 —— 顶栏铃铛如果只在自己
 * 的 computed 里调 listNotifications()，这个 computed 就**没有任何响应式依赖**，
 * 永远不重算：启动时扫出来的几条能显示，之后 4 秒节流重扫新命中的预警
 * 一条都不会冒出来，直到用户点了"全部已读"把它手动刷新一次。
 *
 * 所以这里做一层最薄的发布订阅（不引 vue，util 层保持可在 node 测试里直接跑），
 * 由 UI 订阅并把它转成自己的响应式信号。
 */
const listeners = new Set()
export function onNotifyChange (fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
function emit () {
  for (const fn of listeners) {
    try { fn() } catch (_) { /* 单个订阅者出错不影响其他 */ }
  }
}

/**
 * 新增或更新一条通知。
 *
 * 同一 `sourceKey`（例如同一条预警规则）只保留一条：命中人数/名单变化时更新内容
 * 并重新变回未读；内容没变就只更新时间。返回"是否新增或内容发生变化"
 * （桌面通知据此决定要不要再弹）。
 */
export function push ({ type = 'info', title, body = '', route = '', sig = '', sourceKey = '' }) {
  const at = new Date().toISOString()
  const key = String(sourceKey || sig || '')
  const found = key
    ? notifications.find(n => n.sourceKey === key || (sig && n.sig === sig))
    : null
  if (found) {
    const changed = String(found.sig || '') !== String(sig || '')
      || found.title !== title
      || found.body !== body
    found.sig = String(sig || found.sig || '')
    found.title = title
    found.body = body
    found.route = route || found.route
    found.type = type || found.type
    found.sourceKey = key || found.sourceKey
    if (changed) {
      found.at = at
      found.readAt = null
      found.resolvedAt = null
    } else if (!found.resolvedAt) {
      found.at = at
    }
    save()
    return changed
  }
  notifications.unshift(normalizeItem({
    id: `n${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type, title, body, route, at, sig, sourceKey: key
  }))
  if (notifications.length > CAP) notifications = notifications.slice(0, CAP)
  save()
  return true
}

/** 全部标记为已读；不改变 resolvedAt。返回本次从"未读"变成"已读"的条数。 */
export function markAllRead () {
  const at = new Date().toISOString()
  let count = 0
  notifications.forEach(n => {
    if (!n.readAt && !n.resolvedAt) { n.readAt = at; count += 1 }
  })
  if (count) save()
  return count
}

/** 单条已读；不会把它当成已处理。 */
export function markRead (id) {
  const n = notifications.find(x => x.id === id)
  if (!n || n.readAt) return false
  n.readAt = new Date().toISOString()
  save()
  return true
}

/** 标记某条提醒已处理/已解除。已读和已处理同时成立，但不互相替代。 */
export function markResolved (id) {
  const n = notifications.find(x => x.id === id)
  if (!n || n.resolvedAt) return false
  const at = new Date().toISOString()
  n.readAt = n.readAt || at
  n.resolvedAt = at
  save()
  return true
}

/**
 * 「打开通知面板」：清角标，但把**清之前**还标着未读的 id 交回去。
 *
 * 面板一打开就 ackAll（P2：看过就不该再催），可这样列表首次渲染时所有条目
 * 都已 unread=false，粗体/蓝点/未读圆点一个都不会出现 —— 用户根本看不出
 * 「这三条是刚冒出来的、那两条是老消息」（审查 D1）。光靠 unread 这一位
 * 表达不了"角标清零了、但本轮打开期间仍要标出哪几条是新的"。
 *
 * 所以由调用方拿返回的 id 自己在本次打开期间继续高亮；下次打开时它们
 * 已经不在表里，自然恢复正常显示（那时确实不再是新消息了）。
 */
export function markAllSeen () {
  const ids = notifications.filter(n => !n.readAt && !n.resolvedAt).map(n => n.id)
  markAllRead()
  return ids
}

/** 兼容旧调用：ackAll / ackOne 就是"已读"，不是"已处理"。 */
export const ackAll = markAllRead
export const ackOne = markRead

/** 清空所有已读（包含已处理）的通知，返回删除条数。 */
export function clearRead () {
  const before = notifications.length
  notifications = notifications.filter(n => !n.readAt && !n.resolvedAt)
  const removed = before - notifications.length
  if (removed) save()
  return removed
}

/**
 * 通知列表。默认返回全部（含已处理），便于回看；界面可以：
 *   · onlyUnread: 只看未读
 *   · includeResolved=false: 隐藏已处理
 */
export function listNotifications ({ onlyUnread = false, includeResolved = true } = {}) {
  return notifications
    .filter(n => includeResolved || !n.resolvedAt)
    .filter(n => !onlyUnread || (!n.readAt && !n.resolvedAt))
    .slice()
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

export function unreadCount () {
  return notifications.filter(n => !n.readAt && !n.resolvedAt).length
}

/** 待处理 = 还没解除/处理的提醒（已读也算待处理）。 */
export function pendingCount () {
  return notifications.filter(n => !n.resolvedAt).length
}

export function readCount () {
  return notifications.filter(n => !!n.readAt || !!n.resolvedAt).length
}

/**
 * 全量扫描本机数据，把当前该提醒的事生成/更新通知。
 * 幂等：相同结果不重复提示。返回本次**新增**的通知列表（供桌面通知用）。
 */
export function scanNotifications (store) {
  if (!store) return []
  const fresh = []
  const activeSources = new Set()
  const settings = store.settings || {}

  // 1) 预警规则命中
  try {
    const alerts = scanAlerts(store, { settings })
    const byRule = new Map()
    for (const a of alerts) {
      // 数据缺口（J3，bucket:'gap'）不进铃铛：导入一份新名单就会命中 N 条，
      // 那是"还没录数据"而不是"有事发生"。缺口统一归数据体检那条通知。
      if (a.bucket === 'gap') continue
      const list = byRule.get(a.ruleId) || []
      list.push(a)
      byRule.set(a.ruleId, list)
    }
    for (const [ruleId, hits] of byRule) {
      const names = hits.slice(0, 3).map(h => h.studentName).join('、')
      const more = hits.length > 3 ? ` 等 ${hits.length} 人` : ''
      const title = `预警：${ruleLabel(ruleId)}`
      const body = `${hits.length} 人命中 · ${names}${more}`
      const sourceKey = `alert:${ruleId}`
      activeSources.add(sourceKey)
      const isNew = push({
        type: 'alert',
        title,
        body,
        route: '/',
        sourceKey,
        sig: `alert:${ruleId}:${hits.length}:${hits.map(h => h.studentId).sort().join(',')}`
      })
      if (isNew) fresh.push({ title, body })
    }
  } catch (_) { /* 扫描失败不阻塞界面 */ }

  // 2) 数据体检
  try {
    const health = runDataHealth(store)
    const studentIssues = (health.studentIssues || []).filter(i => i.count > 0)
    const orphanIssues = health.orphanIssues || []
    const totalIssues = studentIssues.length + orphanIssues.length
    if (totalIssues) {
      activeSources.add('health')
      const kinds = [...studentIssues.map(i => i.label), ...orphanIssues.map(i => i.label)]
      const title = `数据体检发现 ${totalIssues} 类缺口`
      const body = kinds.slice(0, 4).join('、') + (kinds.length > 4 ? ` 等 ${kinds.length} 类` : '')
      const isNew = push({
        type: 'health',
        title,
        body,
        route: '/health',
        sourceKey: 'health',
        sig: `health:${totalIssues}:${kinds.join(',')}`
      })
      if (isNew) fresh.push({ title, body })
    }
  } catch (_) { /* 同上 */ }

  // 来源消失 = 预警解除/体检缺口补齐。只在**当前扫描确认没有这条来源**时自动解除，
  // 不因为通知被用户点开就当成处理完。
  const at = new Date().toISOString()
  let changed = false
  for (const n of notifications) {
    const tracked = n.sourceKey.startsWith('alert:') || n.sourceKey === 'health'
    if (tracked && !activeSources.has(n.sourceKey) && !n.resolvedAt) {
      n.resolvedAt = at
      n.readAt = n.readAt || at
      changed = true
    }
  }
  if (changed) save()

  return fresh
}

/** 桌面通知：Electron 下默认可用；浏览器 dev 未授权则静默 */
export function desktopNotify (title, body = '') {
  try {
    if (typeof Notification === 'undefined') return
    if (Notification.permission !== 'granted') return
    const n = new Notification(title, { body })
    setTimeout(() => { try { n.close() } catch (_) {} }, 8000)
  } catch (_) { /* 静默 */ }
}

// —— 内部小工具 ——

function ruleLabel (id) {
  const map = {
    'psych-l1': '一级心理关注', 'study-warning': '学业预警', 'gpa-low': '绩点过低',
    'score-failing': '不及格科目', 'no-talk-l1': '一级超期未谈', 'no-talk-l2': '二级超期未谈',
    'talk-follow-overdue': '谈话回访逾期', 'psych-keyword': '心理关键词',
    'family-keyword': '家庭危机关键词', 'attendance-absent': '连续缺勤',
    'attendance-low-rate': '出勤率偏低', 'discipline-active': '在处记录',
    'safety-unresolved': '安全事件未结', 'no-activity-60': '超 60 天无动态',
    'graduating-no-plan': '毕业班未登记就业'
  }
  return map[id] || id
}
