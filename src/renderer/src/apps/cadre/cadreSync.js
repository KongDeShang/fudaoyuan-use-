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
 * 1. 把本机 outbox 变成可上线的 wire 操作（create 带整条快照，update 只带字段 diff）；
 * 2. 把入站 wire 操作映射成 mutation.applyBatch 的输入（保留 operationId 幂等）；
 * 3. 按操作归并出「每个设备推进到的最大 sequence」。
 */

const META_KEYS = new Set(['id', '_id', 'revision', '_rev', '_deletedAt', 'createdAt', 'updatedAt'])

/** @param {any} store @param {string} collection */
function collectionOf(store, collection) {
  const value = store && store[collection]
  return Array.isArray(value) ? value : []
}

/** @param {any} record @returns {string[]} */
function fieldNamesOf(record) {
  return record && typeof record === 'object' ? Object.keys(record) : []
}

/**
 * 把一条 change-log 记录的字段名映射成「字段 → 当前值」。
 * 只取字段名，值从当前记录读 —— change-log 里的 old/new 为了日志体积做过
 * 截断（>300 字），拿它回写会把长文本截半截。
 *
 * @param {any} change
 * @param {any} record
 * @returns {{fields:string[], patch:Record<string, any>}}
 */
function diffOf(change, record) {
  /** @type {string[]} */
  const fields = []
  /** @type {Record<string, any>} */
  const patch = {}
  for (const item of Array.isArray(change && change.fields) ? change.fields : []) {
    const field = String((item && item.field) || '')
    if (!field || META_KEYS.has(field)) continue
    if (!record || !Object.prototype.hasOwnProperty.call(record, field)) continue
    if (!fields.includes(field)) fields.push(field)
    patch[field] = record[field]
  }
  return { fields, patch }
}

/**
 * 从 outbox 取待同步操作，拼出 wire 操作。
 *
 * - create / restore：带整条记录快照（对端没有这条记录，只能靠全量重建）。
 * - update：只带 field diff + baseRevision（S-5：整条快照会把别人已同步的字段写回旧值）。
 * - 记录已被删除时的 create/update/restore 无法重建，直接剔除并回传给调用方
 *   记为「未能同步」，不再让一条坏操作把整批推送打死（S-3）。
 *
 * @param {any} store
 * @param {string} deviceId
 * @returns {{operations:any[], dropped:any[]}}
 */
export function buildWireOperationsDetailed(store, deviceId) {
  const outbox = store && store.mutations && typeof store.mutations.outbox === 'function'
    ? store.mutations.outbox()
    : []
  // 来源操作人：outbox 不存 actor，change-log 才存。按 operationId 对齐，
  // 让另一端能结构化标记「这条是谁写的」，而不只标设备。
  const changeLog = store && store.mutations && typeof store.mutations.changeLog === 'function'
    ? store.mutations.changeLog()
    : []
  const changeByOp = new Map()
  for (const change of changeLog) {
    if (change && change.operationId) changeByOp.set(String(change.operationId), change)
  }

  /** @type {any[]} */
  const operations = []
  /** @type {any[]} */
  const dropped = []
  for (const item of outbox) {
    if (!item || item.status !== 'pending' || !(Number(item.sequence) > 0)) continue
    // Q-5：专业成绩池不参与班内同步（池内是邻班学生成绩，只在本机专业视图使用）。
    if (item.collection === 'majorScores' || item.collection === 'materials') continue
    const action = String(item.action || '')
    const record = (action === 'create' || action === 'update' || action === 'restore')
      ? collectionOf(store, item.collection).find((/** @type {any} */ r) =>
        r && String(r.id) === String(item.recordId)) || null
      : null
    if (action !== 'delete' && !record) {
      dropped.push({
        operationId: String(item.operationId),
        collection: String(item.collection),
        recordId: String(item.recordId),
        action,
        code: action === 'create' ? 'record-required' : 'patch-required',
        message: action === 'create'
          ? '本地记录已删除，没有内容可发送'
          : '本地记录已删除，这次修改不再发送'
      })
      continue
    }
    const change = changeByOp.get(String(item.operationId)) || null
    // 兼容：部分链路把字段差异直接挂在 outbox 项上，优先用 change-log，其次用它。
    const changeFields = Array.isArray(change && change.fields)
      ? change.fields
      : (Array.isArray(item.fields) ? item.fields : [])
    let diff = action === 'update' ? diffOf({ fields: changeFields }, record) : { fields: [], patch: {} }
    // 兼容：change-log 已被裁剪（或旧数据没有 fields）时，退回整条快照。
    // 字段 diff 是首选（S-5），但「没有信息」不能变成「不发」——那才是真丢数据。
    if (action === 'update' && !diff.fields.length) {
      const fallback = { ...(record || {}) }
      for (const key of Object.keys(fallback)) if (META_KEYS.has(key)) delete fallback[key]
      if (Object.keys(fallback).length) diff = { fields: Object.keys(fallback), patch: fallback }
    }
    // 记录为空（例如只改了 id 之外的元数据）时没有可同步内容；跳过并留痕。
    if (action === 'update' && !Object.keys(diff.patch).length) {
      dropped.push({
        operationId: String(item.operationId),
        collection: String(item.collection),
        recordId: String(item.recordId),
        action,
        code: 'no-field-diff',
        message: '这次修改没有可同步的字段变化'
      })
      continue
    }
    /** @type {Record<string, any>} */
    const wire = {
      operationId: String(item.operationId),
      deviceId,
      actor: (change && change.actor) || '',
      role: (change && change.role) || '',
      sequence: Number(item.sequence) || 0,
      collection: String(item.collection),
      recordId: String(item.recordId),
      action,
      revision: Number(item.revision) || 0,
      timestamp: String(item.enqueuedAt || '')
    }
    if (action === 'create' || action === 'restore') wire.record = record
    if (action === 'update') {
      wire.patch = diff.patch
      wire.fields = diff.fields
      // S-5：给对端一个基准，用于判断「这条修改是基于哪个版本」的冲突说明。
      wire.baseRevision = Number((change && change.previousRevision) || 0)
    }
    if (action === 'delete') wire.deletedAt = String(item.deletedAt || item.enqueuedAt || '')
    operations.push(wire)
  }
  return { operations, dropped }
}

/**
 * @param {any} store
 * @param {string} deviceId
 * @returns {any[]}
 */
export function buildWireOperations(store, deviceId) {
  return buildWireOperationsDetailed(store, deviceId).operations
}

/**
 * 入站 wire 操作 → mutation.applyBatch 输入。保留原 operationId 以保证幂等；
 * 动作名原样映射（mutation 的 execute 认 create/update/delete/restore）。
 * 无法应用的操作不进入 mutation，单独回传原因（S-3）。
 *
 * @param {any[]} operations
 * @param {string} sourceDeviceId
 * @returns {{mutations:any[], skipped:any[]}}
 */
export function toIncomingMutationsDetailed(operations, sourceDeviceId) {
  /** @type {any[]} */
  const mutations = []
  /** @type {any[]} */
  const skipped = []
  for (const op of Array.isArray(operations) ? operations : []) {
    const action = String((op && op.action) || '')
    const collection = String((op && op.collection) || '')
    const id = String((op && op.recordId) || '')
    const operationId = String((op && op.operationId) || '')
    if (!collection || !id || !action) {
      skipped.push({ operationId, collection, recordId: id, action, code: 'operation-invalid', message: '操作缺少集合、记录或动作' })
      continue
    }
    /** @type {Record<string, any>} */
    const base = {
      type: action,
      collection,
      id,
      operationId,
      originDeviceId: sourceDeviceId,
      originActor: String((op && op.actor) || ''),
      originRole: String((op && op.role) || ''),
      reason: `同步自设备 ${sourceDeviceId || '未知'}`
    }
    if (action === 'create' || action === 'restore') {
      if (!op || !op.record || typeof op.record !== 'object') {
        skipped.push({ operationId, collection, recordId: id, action, code: 'record-required', message: '缺少记录内容' })
        continue
      }
      base.record = op.record
    }
    if (action === 'update') {
      const patch = (op && op.patch && typeof op.patch === 'object')
        ? { ...op.patch }
        // 旧版本对端只发整条 record：兼容读取，但仍只取差异字段。
        : (op && op.record && typeof op.record === 'object' ? { ...op.record } : null)
      if (!patch) {
        skipped.push({ operationId, collection, recordId: id, action, code: 'patch-required', message: '缺少修改内容' })
        continue
      }
      for (const key of Object.keys(patch)) if (META_KEYS.has(key)) delete patch[key]
      if (!Object.keys(patch).length) {
        skipped.push({ operationId, collection, recordId: id, action, code: 'no-field-diff', message: '这次修改没有可应用的字段' })
        continue
      }
      base.patch = patch
      if (op && op.baseRevision != null) base.baseRevision = Number(op.baseRevision) || 0
    }
    mutations.push(base)
  }
  return { mutations, skipped }
}

/** @param {any[]} operations @param {string} sourceDeviceId */
export function toIncomingMutations(operations, sourceDeviceId) {
  return toIncomingMutationsDetailed(operations, sourceDeviceId).mutations
}

/**
 * 把入站操作经 mutation 落地（统一写入/审计/幂等）。
 * S-3：逐条应用，单条失败只跳过它自己，并把 skipped 回传给发送方。
 *
 * @param {any} store
 * @param {any[]} operations
 * @param {string} sourceDeviceId
 */
export function applyIncomingOperations(store, operations, sourceDeviceId) {
  const mutations = store && store.mutations
  if (!mutations || typeof mutations.applyBatch !== 'function') {
    return { ok: false, reason: 'no-mutation-service', skipped: [] }
  }
  // Q-5：专业成绩池不进同步——对端即使发来也整批忽略。
  const list = (Array.isArray(operations) ? operations : [])
    .filter((/** @type {any} */ op) => op && op.collection !== 'majorScores' && op.collection !== 'materials')
  const { mutations: inputs, skipped } = toIncomingMutationsDetailed(list, sourceDeviceId)
  const result = mutations.applyBatch(inputs, {
    reason: '局域网同步',
    notifyAudit: false,
    continueOnError: true,
    // 同步入站显式跳过浏览身份的写闸门（设备级协作）：协作服务只在班干部登录后
    // 启动，浏览/未登录身份下根本没有入站流量；这里的越权防线是设备会话本身，
    // 不是渲染层角色矩阵。除本调用点外，任何 applyBatch 都必须过 writeGate。
    skipWriteGate: true
  })
  /** @type {Map<string, any>} */
  const skippedById = new Map()
  for (const item of skipped) skippedById.set(String(item.operationId), item)
  for (const item of Array.isArray(result && result.skipped) ? result.skipped : []) {
    skippedById.set(String(item.operationId), item)
  }
  return {
    ...result,
    ok: result && result.ok !== false,
    skipped: [...skippedById.values()]
  }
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

/** 入站操作实际改动的字段名（update 用 patch/fields，create 用整条记录）。 */
/** @param {any} op @param {any} [local] @returns {string[]} */
function incomingFields(op, local) {
  if (!op) return []
  if (Array.isArray(op.fields)) return op.fields.map(String)
  const source = op.action === 'update' ? (op.patch || op.record) : op.record
  const keys = fieldNamesOf(source).filter(key => !META_KEYS.has(key))
  // 旧版对端发整条 record：只有值真的变了才算「它改了这个字段」，否则各改各的
  // 不同字段也会被误判成冲突。
  if (op.action === 'update' && !op.patch && local && typeof local === 'object') {
    return keys.filter(key => JSON.stringify(local[key]) !== JSON.stringify(source[key]))
  }
  return keys
}

/**
 * 入站冲突检测：某条记录的本地 outbox 还有未同步改动、且与远端改到同一字段时，
 * 不直接覆盖，挑出来进「本班冲突」清单等人工裁定（ADR-011：字段级合并）。
 *
 * 冲突结构带 `kind` 与 `fields: string[]`：
 * - kind='update'：fields 是真正撞车的字段名；
 * - kind='delete'：远端要删、本地仍有未同步改动。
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
    // delete：本地这条记录还有未同步改动时不能删，进冲突（M-4：单独分支）。
    if (op && op.action === 'delete') {
      if (pendingFields.size) {
        conflicts.push({
          kind: 'delete',
          collection: String(op.collection),
          recordId: String(op.recordId),
          field: '整条记录',
          fields: [],
          local,
          remote: null,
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
    // update：远端实际改动的字段 ∩ 本地未同步字段 = 真正冲突字段。
    if (local) {
      const conflictFields = incomingFields(op, local).filter(field => pendingFields.has(field))
      if (conflictFields.length) {
        conflicts.push({
          kind: 'update',
          collection: String(op.collection),
          recordId: String(op.recordId),
          // 兼容旧界面：field 只做展示，真正的裁定按 fields 逐个字段进行（M-3）。
          field: conflictFields.join('、'),
          fields: conflictFields,
          local,
          remote: remote || (op && op.patch) || null,
          peerDeviceId: sourceDeviceId,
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
 * - remote：只把**冲突的字段**改成远端值（M-3：不再写 `"name、phone"` 伪字段）；
 * - merge：保留本地非空值，只补本地为空的字段；
 * - 删除冲突：remote = 接受对方删除，local = 保留本地（由调用方记录理由）。
 *
 * @param {any} store
 * @param {any} conflict
 * @param {'local'|'remote'|'merge'} resolution
 * @returns {{type:'update'|'delete', collection:string, id:string, patch?:any}|null}
 */
export function buildConflictResolution(store, conflict, resolution) {
  const collection = String(conflict && conflict.collection || '')
  const id = String(conflict && conflict.recordId || '')
  if (!collection || !id) return null
  const local = (conflict && conflict.local && typeof conflict.local === 'object') ? conflict.local : {}
  const remote = (conflict && conflict.remote && typeof conflict.remote === 'object') ? conflict.remote : null
  const patchOf = (/** @type {Record<string, any>} */ record) => {
    const patch = { ...record }
    for (const key of Object.keys(patch)) if (META_KEYS.has(key)) delete patch[key]
    return patch
  }
  if (resolution === 'local') return null
  if (conflict && conflict.kind === 'delete') {
    // 只有「接受对方删除」才真的删；保留本地什么都不用写。
    return resolution === 'remote' ? { type: 'delete', collection, id } : null
  }
  if (resolution === 'remote') {
    if (!remote) return null
    const fields = Array.isArray(conflict && conflict.fields) ? conflict.fields.map(String) : []
    if (fields.length) {
      /** @type {Record<string, any>} */
      const patch = {}
      for (const field of fields) {
        if (Object.prototype.hasOwnProperty.call(remote, field)) patch[field] = remote[field]
      }
      return Object.keys(patch).length ? { type: 'update', collection, id, patch } : null
    }
    return { type: 'update', collection, id, patch: patchOf(remote) }
  }
  if (resolution === 'merge') {
    if (!remote) return null
    const patch = patchOf(remote)
    for (const key of Object.keys(patch)) {
      const localValue = local[key]
      if (localValue !== undefined && localValue !== null && localValue !== '') delete patch[key]
    }
    return Object.keys(patch).length ? { type: 'update', collection, id, patch } : null
  }
  return null
}
