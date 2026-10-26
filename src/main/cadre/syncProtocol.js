/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 局域网增量同步 · 纯协议核心（ADR-011）。
 *
 * 只做确定性纯函数，不碰网络/磁盘/Electron：游标、幂等应用、字段级合并与冲突裁定。
 * 上层（syncServer / syncStore / 渲染 UI）各自持有传输与展示，这里只有算法。
 */

/**
 * 一条同步操作（来自 mutation 的 change-log，字段已脱敏成 diff）。
 * @typedef {{
 *   operationId: string,
 *   deviceId: string,
 *   sequence: number,
 *   collection: string,
 *   recordId: string,
 *   action: 'create'|'update'|'delete'|'restore',
 *   record?: Record<string, any>,
 *   fields?: Record<string, any>,
 *   deletedAt?: string,
 *   revision: number,
 *   timestamp: string
 * }} SyncOperation
 */

/**
 * 设备游标：每个远端设备已收到的最高 sequence。按 deviceId 分别推进。
 * @param {Record<string, number>} cursors
 * @param {string} deviceId
 * @param {number} sequence
 * @returns {Record<string, number>} 新游标表（不可变）
 */
function advanceCursor(cursors, deviceId, sequence) {
  const cur = Number((cursors && cursors[deviceId]) || 0)
  if (sequence <= cur) return { ...(cursors || {}) }
  return { ...(cursors || {}), [deviceId]: sequence }
}

/**
 * 把一条操作应用到一条记录（幂等、不可变）。
 * @param {Record<string, any>|null} record 当前记录（null 表示不存在）
 * @param {SyncOperation} op
 * @returns {{record: Record<string, any>|null, applied: boolean}}
 */
function applyOperation(record, op) {
  if (!op || !op.action) return { record, applied: false }
  const rev = Number(op.revision) || 0
  switch (op.action) {
    case 'create':
      return { record: { ...(op.record || {}), _rev: rev }, applied: true }
    case 'delete': {
      if (!record) return { record: null, applied: false }
      return { record: { ...record, _deletedAt: op.deletedAt || new Date().toISOString(), _rev: rev }, applied: true }
    }
    case 'restore': {
      if (!record) return { record, applied: false }
      const { _deletedAt, ...rest } = record
      return { record: { ...rest, _rev: rev }, applied: true }
    }
    case 'update': {
      if (!record) return { record: { ...(op.fields || {}), _rev: rev }, applied: true }
      return { record: { ...record, ...(op.fields || {}), _rev: rev }, applied: true }
    }
    default:
      return { record, applied: false }
  }
}

/**
 * 字段级合并本地与远端同一条记录，返回冲突字段（值不同才算冲突）。
 * @param {Record<string, any>} local 本地最终记录
 * @param {Record<string, any>} remote 远端最终记录
 * @param {Record<string, any>} [base] 公共基线（无基线时不同值也算冲突）
 * @returns {string[]} 冲突字段名
 */
function conflictFields(local, remote, base) {
  const keys = new Set([...(Object.keys(local || {})), ...(Object.keys(remote || {}))])
  const conflicts = []
  for (const k of keys) {
    if (k === '_rev' || k === '_deletedAt') continue
    const l = JSON.stringify(local && local[k])
    const r = JSON.stringify(remote && remote[k])
    if (l === r) continue
    if (base && base[k] !== undefined) {
      // 有基线：只有双方都改了、且都偏离基线时才算冲突（一方改了、另一方未动不算）
      const b = JSON.stringify(base[k])
      if (l !== b && r !== b) conflicts.push(k)
    } else {
      conflicts.push(k)
    }
  }
  return conflicts
}

/**
 * 冲突裁定：班内以班长（monitor）为准；非班长设备间按时间戳较新者为准。
 * @param {{isMonitor:boolean}} localPeer 本地设备身份
 * @param {{isMonitor:boolean}} remotePeer 远端设备身份
 * @param {Record<string, any>} local 本地记录
 * @param {Record<string, any>} remote 远端记录
 * @returns {'local'|'remote'|'conflict'} 胜者；无明确权威时返回 conflict 交人工
 */
function resolveConflict(localPeer, remotePeer, local, remote) {
  if (localPeer.isMonitor) return 'local'
  if (remotePeer.isMonitor) return 'remote'
  const lt = String(local && local.timestamp || local && local._updatedAt || '')
  const rt = String(remote && remote.timestamp || remote && remote._updatedAt || '')
  if (lt && rt && lt !== rt) return lt > rt ? 'local' : 'remote'
  return 'conflict'
}

module.exports = { advanceCursor, applyOperation, conflictFields, resolveConflict }
