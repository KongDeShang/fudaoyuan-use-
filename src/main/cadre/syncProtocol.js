/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 局域网增量同步 · 纯协议工具（ADR-011）。
 *
 * 只做确定性纯函数，不碰网络/磁盘/Electron：游标、幂等应用、字段级合并与冲突裁定。
 * 上层（syncServer / syncStore / 渲染 UI）各自持有传输与展示，这里只有算法。
 *
 * ⚠️ L-10：`applyOperation` **不是生产写入路径**。生产路径是主进程把入站操作
 * 经 IPC 交给渲染层 `mutation.applyBatch`（统一审计/幂等/回收站），这里的实现
 * 只服务于 `createSyncRuntime` 在无渲染层时的内存兜底与协议单测。
 * 不要把新业务规则加在这里——它不会在真实应用里生效。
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
 * G-6（2026-11-02）：字段级合并与冲突裁定在生产里由渲染层 `cadreSync.js`
 * 的 detectLocalConflicts / buildConflictResolution 承担（那是真正生效的那份，
 * 且有配套测试）；本文件曾保留一份从不被生产路径调用的副本，制造"冲突逻辑有测试"
 * 的错觉。已删死导出，只保留运行时**内存兜底与纯协议测试**用到的两个纯函数。
 */

/**
 * 把一条操作应用到一条记录（幂等、不可变）。仅用于运行时内存兜底与协议单测。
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
      // G-6：缺失记录不接受 update（旧实现会产出一条没有 id 的孤儿记录）。
      if (!record) return { record, applied: false }
      return { record: { ...record, ...(op.fields || {}), _rev: rev }, applied: true }
    }
    default:
      return { record, applied: false }
  }
}

module.exports = { advanceCursor, applyOperation }
