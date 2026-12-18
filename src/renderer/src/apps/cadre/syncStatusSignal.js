/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 班内同步状态信号（ADR-0015）。
 *
 * 这不只是“同步服务有没有在跑”，而是用户判断数据是否最新的唯一状态源：
 * - 上次何时与主节点成功同步；
 * - 主节点是否有新数据；
 * - 本机是否有修改等待主节点确认；
 * - 是否检测到其他成员正在同步、本机没有参与；
 * - 主节点是否离线。
 */

import { reactive } from 'vue'

const STORAGE_KEY = 'edu-workbench:cadre-sync-status:v2'

function storage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch (_) {
    return null
  }
}

function readPersisted() {
  try {
    const raw = storage()?.getItem(STORAGE_KEY)
    const value = raw ? JSON.parse(raw) : null
    return value && typeof value === 'object' ? value : {}
  } catch (_) {
    return {}
  }
}

const persisted = readPersisted()

export const syncSignal = reactive({
  /** 本机同步 HTTP 服务是否运行。 */
  running: false,
  /** 本轮是否正在拉取/推送。 */
  inFlight: false,
  /** 本机待主节点确认的操作数。 */
  pending: 0,
  /** 未裁定冲突数。 */
  conflicts: 0,
  /** 本机服务端口。 */
  port: 0,
  /** 是否已绑定真实班级。 */
  bound: false,
  /** 本机是否是主节点。 */
  isMonitor: false,
  /** 已发现的同班在线设备数。 */
  peerCount: 0,
  /** 已知主节点是否在线。 */
  monitorOnline: false,
  /** 主节点是否正在与其他设备同步。 */
  monitorBusy: false,
  /** 最近一次尝试同步时间。 */
  lastAttemptAt: '',
  /** 最近一次成功同步时间（持久化）。 */
  lastSuccessAt: String(persisted.lastSuccessAt || ''),
  /** 最近一次观察到的主节点正式水位时间（持久化）。 */
  monitorHeadAt: String(persisted.monitorHeadAt || ''),
  /** 最近一次观察到的主节点正式水位条数（持久化）。 */
  monitorHeadCount: Number(persisted.monitorHeadCount) || 0,
  /** 最近一次成功同步时看到的主节点水位条数（持久化，L-2：用计数而不是时间比较）。 */
  lastSuccessHeadCount: Number(persisted.lastSuccessHeadCount) || 0,
  /** 最近一次同步/连接错误。 */
  error: '',
  /** M-8：最近一次失败的错误码（DEVICE_REVOKED / SESSION_EXPIRED 等，稳定值供 UI 判断）。 */
  errorCode: '',
  /** M-8：已被移出班级 / 会话过期，需要重新加入主节点；状态页据此给出口。 */
  needsRejoin: false
})

function savePersisted() {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify({
      lastSuccessAt: syncSignal.lastSuccessAt,
      monitorHeadAt: syncSignal.monitorHeadAt,
      monitorHeadCount: syncSignal.monitorHeadCount,
      lastSuccessHeadCount: syncSignal.lastSuccessHeadCount
    }))
  } catch (_) {
    // 状态持久化失败不影响同步本身。
  }
}

/** @param {any} value */
function iso(value) {
  return value ? String(value) : ''
}

/** @param {any} head */
function applyHead(head) {
  if (!head || typeof head !== 'object') return
  const at = iso(head.updatedAt)
  if (at) syncSignal.monitorHeadAt = at
  const count = Number(head.count)
  if (Number.isFinite(count)) syncSignal.monitorHeadCount = Math.max(0, count)
  savePersisted()
}

/** @param {any} status @param {number} pending @param {any} [meta] */
export function updateSyncSignal(status, pending, meta = {}) {
  syncSignal.running = !!(status && status.running)
  syncSignal.conflicts = Array.isArray(status && status.conflicts) ? status.conflicts.length : 0
  syncSignal.port = Number(status && status.address && status.address.port) || syncSignal.port
  syncSignal.pending = Number(pending) || 0
  syncSignal.bound = Boolean(status && status.classId)
  syncSignal.isMonitor = Boolean(meta.isMonitor || status?.identity?.isMonitor)
  if (syncSignal.isMonitor && status?.head) applyHead(status.head)
  if (Array.isArray(status?.sessions)) {
    syncSignal.peerCount = status.sessions.filter((/** @type {any} */ item) => item && !item.revokedAt).length
  }
  if (meta.monitorOnline !== undefined) syncSignal.monitorOnline = meta.monitorOnline === true
  if (meta.monitorBusy !== undefined) syncSignal.monitorBusy = meta.monitorBusy === true
  if (meta.clearError) {
    syncSignal.error = ''
    syncSignal.errorCode = ''
    syncSignal.needsRejoin = false
  }
}

/** 发起一次同步尝试。 */
export function beginSyncAttempt() {
  syncSignal.inFlight = true
  syncSignal.lastAttemptAt = new Date().toISOString()
  syncSignal.error = ''
}

/**
 * 收到主节点 `/hello`：更新正式水位摘要和“其他成员正在同步”提示。
 * @param {any} body
 */
export function recordMonitorHello(body) {
  if (!body || typeof body !== 'object') return
  syncSignal.monitorOnline = true
  syncSignal.monitorBusy = body.activity?.active === true
  applyHead(body.head)
}

/**
 * 同步成功。
 * @param {any} result
 * @param {{isMonitor?:boolean, remoteHead?:any, remoteBusy?:boolean}} [meta]
 */
export function completeSync(result, meta = {}) {
  syncSignal.inFlight = false
  syncSignal.lastSuccessAt = new Date().toISOString()
  syncSignal.monitorOnline = true
  syncSignal.monitorBusy = meta.remoteBusy === true
  syncSignal.error = ''
  syncSignal.errorCode = ''
  syncSignal.needsRejoin = false
  if (meta.isMonitor || syncSignal.isMonitor) {
    if (result?.head) applyHead(result.head)
  } else if (meta.remoteHead) {
    applyHead(meta.remoteHead)
  }
  // L-2：成功那一刻看到的条数就是「本机已追平到哪」，之后只比条数，不猜时钟。
  syncSignal.lastSuccessHeadCount = Number(syncSignal.monitorHeadCount) || 0
  savePersisted()
}

/**
 * 同步失败。
 * @param {any} reason
 * @param {{monitorOffline?:boolean, remoteHead?:any, remoteBusy?:boolean, code?:string}} [meta]
 */
export function failSync(reason, meta = {}) {
  syncSignal.inFlight = false
  syncSignal.error = String(reason || '同步失败')
  if (meta.monitorOffline) syncSignal.monitorOnline = false
  if (meta.remoteBusy !== undefined) syncSignal.monitorBusy = meta.remoteBusy === true
  if (meta.remoteHead) applyHead(meta.remoteHead)
  // M-8：被移出班级 / 会话过期 → 记住原因码，状态页与标题给出可操作提示；
  // 同时停掉任何标记为 needsRejoin 的自动重试（避免每 60 秒打一次必败请求）。
  if (meta.code) syncSignal.errorCode = String(meta.code)
  if (meta.code === 'DEVICE_REVOKED' || meta.code === 'SESSION_EXPIRED') syncSignal.needsRejoin = true
}

/** @param {any[]} peers */
export function recordDiscoveredPeers(peers) {
  const list = Array.isArray(peers) ? peers : []
  syncSignal.peerCount = list.length
  if (list.some((/** @type {any} */ peer) => peer && peer.isMonitor === true)) {
    syncSignal.monitorOnline = true
  }
}

/** @param {any} signal */
export function syncStatusKind(signal = syncSignal) {
  if (!signal.bound) return 'not_joined'
  // M-8：被移出班级 / 会话过期后不再显示「已是最新」或「主节点离线」，给明确状态。
  if (signal.errorCode === 'SESSION_EXPIRED') return 'session_expired'
  if (signal.errorCode === 'DEVICE_REVOKED' || signal.needsRejoin) return 'device_revoked'
  // S3-1：班级不一致是「本机与主节点绑定的是不同班级」，不是网络问题，单独给状态。
  if (signal.errorCode === 'CLASS_MISMATCH') return 'class_mismatch'
  if (signal.inFlight) return 'syncing'
  if (signal.conflicts) return 'conflict_waiting'
  if (!signal.monitorOnline && signal.lastAttemptAt && !signal.isMonitor) return 'monitor_offline'
  if (signal.monitorBusy && !signal.isMonitor) return 'syncing_other'
  // L-2：以「操作条数」判断落后，不再拿两台电脑的墙上时钟相减。
  if (!signal.isMonitor && signal.monitorHeadCount > 0) {
    const seen = Number(signal.lastSuccessHeadCount) || 0
    if (signal.monitorHeadCount > seen) return 'behind'
  } else if (signal.lastSuccessAt && signal.monitorHeadAt
    && Date.parse(signal.monitorHeadAt) > Date.parse(signal.lastSuccessAt) + 1500) {
    // 兼容旧持久化数据：没有条数时才退回时间比较。
    return 'behind'
  }
  if (signal.pending) return 'waiting_confirm'
  if (signal.lastSuccessAt) return 'up_to_date'
  return 'never_synced'
}

/** @param {string} value */
export function shortSyncTime(value) {
  const time = Date.parse(String(value || ''))
  if (!Number.isFinite(time)) return ''
  const date = new Date(time)
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** @param {any} signal */
export function syncStatusLabel(signal = syncSignal) {
  const kind = syncStatusKind(signal)
  if (kind === 'device_revoked') return '已被移出班级，请联系班长重新加入'
  if (kind === 'session_expired') return '加入有效期已过，请重新输入加入码'
  if (kind === 'class_mismatch') return '本机与主节点绑定的班级不一致，请先退出并加入正确班级'
  if (kind === 'not_joined') return '尚未绑定班级'
  if (kind === 'syncing') return '正在与主节点同步'
  if (kind === 'conflict_waiting') return `${signal.conflicts} 处待主节点确认`
  if (kind === 'monitor_offline') {
    const last = shortSyncTime(signal.lastSuccessAt)
    return last ? `主节点离线 · 上次同步 ${last}` : '主节点离线'
  }
  if (kind === 'syncing_other') return '主节点正在与其他成员同步 · 本机尚未参与'
  if (kind === 'behind') return '主节点有新数据 · 本机尚未同步'
  if (kind === 'waiting_confirm') {
    // S-4 附带：主节点的 pending 是「已发布、等别人来拉」，不是「等主节点确认」。
    return signal.isMonitor
      ? `${signal.pending} 条本机修改已发布 · 等成员同步`
      : `${signal.pending} 条修改待主节点确认`
  }
  if (kind === 'up_to_date') {
    const last = shortSyncTime(signal.lastSuccessAt)
    return last ? `与主节点同步 ${last} · 已是最新` : '已是最新'
  }
  return '尚未完成首次同步'
}

/** 测试钩子：清空持久化并恢复初始状态。 */
export function _resetSyncSignalForTest() {
  try { storage()?.removeItem(STORAGE_KEY) } catch (_) {}
  Object.assign(syncSignal, {
    running: false,
    inFlight: false,
    pending: 0,
    conflicts: 0,
    port: 0,
    bound: false,
    isMonitor: false,
    peerCount: 0,
    monitorOnline: false,
    monitorBusy: false,
    lastAttemptAt: '',
    lastSuccessAt: '',
    monitorHeadAt: '',
    monitorHeadCount: 0,
    lastSuccessHeadCount: 0,
    error: '',
    errorCode: '',
    needsRejoin: false
  })
}
