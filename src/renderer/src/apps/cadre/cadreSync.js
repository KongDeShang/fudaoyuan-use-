/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班内同步的渲染层纯逻辑（ADR-011）。
 *
 * 只做三件事，全部可脱离 Electron 测：
 * 1. 把本机 outbox 变成可上线的 wire 操作（create/update 带当前记录快照）；
 * 2. 把入站 wire 操作映射成 mutation.applyBatch 的输入（保留 operationId 幂等）；
 * 3. 按操作归并出「每个设备推进到的最大 sequence」。
 */

/** @param {any} store @param {string} collection */
function collectionOf(store, collection) {
  const value = store && store[collection]
  return Array.isArray(value) ? value : []
}

/**
 * 从 outbox 取待同步操作，拼出 wire 操作。create/update/restore 都带上当前
 * 记录快照（outbox 的 fields 是脱敏 diff，不够在另一端重建记录）。
 *
 * @param {any} store
 * @param {string} deviceId
 */
export function buildWireOperations(store, deviceId) {
  const outbox = store && store.mutations && typeof store.mutations.outbox === 'function'
    ? store.mutations.outbox()
    : []
  // 来源操作人：outbox 不存 actor，change-log 才存。按 operationId 对齐，
  // 让另一端能结构化标记「这条是谁写的」，而不只标设备。
  const changeLog = store && store.mutations && typeof store.mutations.changeLog === 'function'
    ? store.mutations.changeLog()
    : []
  const actorByOp = new Map()
  for (const change of changeLog) {
    if (change && change.operationId) {
      actorByOp.set(String(change.operationId), { actor: String(change.actor || ''), role: String(change.role || '') })
    }
  }
  return outbox
    .filter((/** @type {any} */ item) => item && item.status === 'pending' && Number(item.sequence) > 0)
    // Q-5：专业成绩池不参与班内同步（池内是邻班学生成绩，只在本机专业视图使用）。
    .filter((/** @type {any} */ item) => item.collection !== 'majorScores')
    .map((/** @type {any} */ item) => {
      const record = (item.action === 'create' || item.action === 'update' || item.action === 'restore')
        ? collectionOf(store, item.collection).find((/** @type {any} */ r) =>
          r && String(r.id) === String(item.recordId)) || null
        : null
      return {
        operationId: String(item.operationId),
        deviceId,
        actor: (actorByOp.get(String(item.operationId)) || {}).actor || '',
        role: (actorByOp.get(String(item.operationId)) || {}).role || '',
        sequence: Number(item.sequence) || 0,
        collection: String(item.collection),
        recordId: String(item.recordId),
        action: String(item.action),
        record: record || undefined,
        deletedAt: item.action === 'delete' ? String(item.deletedAt || item.enqueuedAt || '') : undefined,
        revision: Number(item.revision) || 0,
        timestamp: String(item.enqueuedAt || '')
      }
    })
}

/**
 * 入站 wire 操作 → mutation.applyBatch 输入。保留原 operationId 以保证幂等；
 * 动作名原样映射（mutation 的 execute 认 create/update/delete/restore）。
 *
 * @param {any[]} operations
 * @param {string} sourceDeviceId
 */
export function toIncomingMutations(operations, sourceDeviceId) {
  return (Array.isArray(operations) ? operations : []).map((/** @type {any} */ op) => ({
    type: String(op && op.action || ''),
    collection: String(op && op.collection || ''),
    id: String(op && op.recordId || ''),
    operationId: String(op && op.operationId || ''),
    record: (op && op.action === 'create') ? op.record : undefined,
    patch: (op && op.action === 'update') ? op.record : undefined,
    originDeviceId: sourceDeviceId,
    originActor: String(op && op.actor || ''),
    originRole: String(op && op.role || ''),
    reason: `同步自设备 ${sourceDeviceId || '未知'}`
  }))
}

/**
 * 把入站操作经 mutation 落地（统一写入/审计/幂等）。
 * @param {any} store
 * @param {any[]} operations
 * @param {string} sourceDeviceId
 */
export function applyIncomingOperations(store, operations, sourceDeviceId) {
  const mutations = store && store.mutations
  if (!mutations || typeof mutations.applyBatch !== 'function') {
    return { ok: false, reason: 'no-mutation-service' }
  }
  // Q-5：专业成绩池不进同步——对端即使发来也整批忽略。
  const list = (Array.isArray(operations) ? operations : [])
    .filter((/** @type {any} */ op) => op && op.collection !== 'majorScores')
  return mutations.applyBatch(toIncomingMutations(list, sourceDeviceId), {
    reason: '局域网同步',
    notifyAudit: false
  })
}

/**
 * 按设备归并出「已收到的最大 sequence」。
 * @param {any[]} operations
 * @returns {Record<string, number>}
 */
export function maxSequenceByDevice(operations) {
  const out = /** @type {Record<string, number>} */ ({})
  for (const op of Array.isArray(operations) ? operations : []) {
    const deviceId = String(op && op.deviceId || '')
    const sequence = Number(op && op.sequence) || 0
    if (!deviceId || !sequence) continue
    out[deviceId] = Math.max(out[deviceId] || 0, sequence)
  }
  return out
}

/**
 * 入站冲突检测：某条记录的本地 outbox 还有未同步改动时，不直接覆盖，
 * 把它挑出来进「本班冲突」清单等人工裁定（ADR-011：同字段双端修改人工处理）。
 *
 * @param {any} store
 * @param {any[]} operations
 * @param {string} sourceDeviceId
 * @returns {{toApply:any[], conflicts:any[]}}
 */
export function detectLocalConflicts(store, operations, sourceDeviceId) {
  // 本地「未同步」的改动按记录归类到字段名：只有双方动了**同一个字段**才算冲突，
  // 各改各的字段不应被误判（ADR-011：字段级合并，非记录级）。
  const pendingChanges = (store && store.mutations && typeof store.mutations.changeLog === 'function'
    ? store.mutations.changeLog()
    : []).filter((/** @type {any} */ item) => item && item.syncStatus === 'pending')
  const pendingFieldsByKey = new Map()
  for (const change of pendingChanges) {
    const key = `${String(change.collection)}/${String(change.recordId)}`
    if (!pendingFieldsByKey.has(key)) pendingFieldsByKey.set(key, new Set())
    for (const f of Array.isArray(change.fields) ? change.fields : []) {
      if (f && f.field) pendingFieldsByKey.get(key).add(String(f.field))
    }
  }

  const META_KEYS = new Set(['id', '_id', 'revision', '_rev', '_deletedAt', 'createdAt', 'updatedAt'])

  const toApply = []
  const conflicts = []
  for (const op of Array.isArray(operations) ? operations : []) {
    const key = `${String(op && op.collection)}/${String(op && op.recordId)}`
    const local = collectionOf(store, String(op && op.collection))
      .find((/** @type {any} */ r) => r && String(r.id) === String(op && op.recordId)) || null
    const remote = op && op.record && typeof op.record === 'object' ? op.record : null
    const pendingFields = pendingFieldsByKey.get(key) || new Set()

    // create 没有本地旧记录可冲突，直接应用（幂等由 operationId 兜底）。
    if (op && op.action === 'create') {
      toApply.push(op)
      continue
    }
    // delete：本地这条记录还有未同步改动时不能删，进冲突。
    if (op && op.action === 'delete') {
      if (pendingFields.size) {
        conflicts.push({
          collection: String(op.collection),
          recordId: String(op.recordId),
          field: '（本地有未同步改动）',
          local,
          remote,
          peerDeviceId: sourceDeviceId,
          // P0-2：带上来源序列——冲突入账后游标也要前进，否则对端每轮重发。
          deviceId: String(op.deviceId || sourceDeviceId),
          sequence: Number(op.sequence) || 0
        })
      } else {
        toApply.push(op)
      }
      continue
    }
    // update：差异字段 ∩ 本地未同步字段 = 真正冲突字段。
    if (local && remote) {
      const conflictFields = []
      const keys = new Set([...Object.keys(local), ...Object.keys(remote)])
      for (const k of keys) {
        if (META_KEYS.has(k)) continue
        if (JSON.stringify(local[k]) !== JSON.stringify(remote[k]) && pendingFields.has(k)) {
          conflictFields.push(k)
        }
      }
      if (conflictFields.length) {
        conflicts.push({
          collection: String(op.collection),
          recordId: String(op.recordId),
          field: conflictFields.join('、'),
          local,
          remote,
          peerDeviceId: sourceDeviceId,
          // P0-2：带上来源序列——冲突入账后游标也要前进，否则对端每轮重发。
          deviceId: String(op.deviceId || sourceDeviceId),
          sequence: Number(op.sequence) || 0
        })
        continue
      }
    }
    toApply.push(op)
  }
  return { toApply, conflicts }
}

/**
 * 冲突裁定 → mutation 输入。
 * - local：保留本地，不产生写入；
 * - remote：以远端为准，用远端记录整体更新（覆盖本地值）；
 * - merge：首版合并启发式 —— 保留本地值，只把本地为空的字段用远端补上。
 *
 * @param {any} store
 * @param {any} conflict
 * @param {'local'|'remote'|'merge'} resolution
 * @returns {{collection:string, id:string, patch?:any}|null} 需要写入时返回 update 输入；无需写入返回 null
 */
export function buildConflictResolution(store, conflict, resolution) {
  const collection = String(conflict && conflict.collection || '')
  const id = String(conflict && conflict.recordId || '')
  if (!collection || !id) return null
  const local = (conflict && conflict.local && typeof conflict.local === 'object') ? conflict.local : {}
  const remote = (conflict && conflict.remote && typeof conflict.remote === 'object') ? conflict.remote : null
  const META_KEYS = new Set(['id', '_id', 'revision', '_rev', '_deletedAt', 'createdAt', 'updatedAt'])
  const patchOf = (/** @type {Record<string, any>} */ record) => {
    const patch = { ...record }
    for (const key of Object.keys(patch)) if (META_KEYS.has(key)) delete patch[key]
    return patch
  }
  if (resolution === 'local') return null
  if (resolution === 'remote') {
    return remote ? { collection, id, patch: patchOf(remote) } : null
  }
  if (resolution === 'merge') {
    if (!remote) return null
    const patch = patchOf(remote)
    for (const key of Object.keys(patch)) {
      const localValue = local[key]
      if (localValue !== undefined && localValue !== null && localValue !== '') delete patch[key]
    }
    return Object.keys(patch).length ? { collection, id, patch } : null
  }
  return null
}
