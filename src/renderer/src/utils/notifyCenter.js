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

function load () {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr : []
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

/** 新增一条通知；同签名（sig）只更新时间戳，返回是否为新条目 */
export function push ({ type = 'info', title, body = '', route = '', sig = '' }) {
  const at = new Date().toISOString()
  const found = sig ? notifications.find(n => n.sig === sig) : null
  if (found) {
    found.at = at
    save()
    return false
  }
  notifications.unshift({ id: `n${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, type, title, body, route, at, unread: true, sig })
  if (notifications.length > CAP) notifications = notifications.slice(0, CAP)
  save()
  return true
}

export function ackAll () {
  notifications.forEach(n => { n.unread = false })
  save()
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
  const ids = notifications.filter(n => n.unread).map(n => n.id)
  ackAll()
  return ids
}

export function ackOne (id) {
  const n = notifications.find(x => x.id === id)
  if (n) { n.unread = false; save() }
}

export function listNotifications () {
  return [...notifications].sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

export function unreadCount () {
  return notifications.filter(n => n.unread).length
}

/**
 * 全量扫描本机数据，把当前该提醒的事生成/更新通知。
 * 幂等：相同结果不重复提示。返回本次**新增**的通知列表（供桌面通知用）。
 */
export function scanNotifications (store) {
  if (!store) return []
  const fresh = []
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
      const isNew = push({
        type: 'alert',
        title,
        body,
        route: '/',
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
      const kinds = [...studentIssues.map(i => i.label), ...orphanIssues.map(i => i.label)]
      const title = `数据体检发现 ${totalIssues} 类缺口`
      const body = kinds.slice(0, 4).join('、') + (kinds.length > 4 ? ` 等 ${kinds.length} 类` : '')
      const isNew = push({
        type: 'health',
        title,
        body,
        route: '/health',
        sig: `health:${totalIssues}:${kinds.join(',')}`
      })
      if (isNew) fresh.push({ title, body })
    }
  } catch (_) { /* 同上 */ }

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
