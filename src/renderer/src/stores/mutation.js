// @ts-check

import { buildLogEntry } from '../utils/operationLog'

/**
 * @typedef {Record<string, any>} BusinessRecord
 * @typedef {{
 *   type?: 'create'|'update'|'delete'|'restore',
 *   collection?: string,
 *   id?: string,
 *   record?: BusinessRecord,
 *   patch?: BusinessRecord,
 *   expectedRevision?: number,
 *   versionId?: string,
 *   operationId?: string,
 *   batchId?: string,
 *   reason?: string,
 *   originDeviceId?: string,
 *   originActor?: string,
 *   originRole?: string,
 *   auditExtra?: Record<string, any>
 * }} MutationInput
 * @typedef {{
 *   ok: boolean,
 *   record: BusinessRecord|null,
 *   operationId: string|null,
 *   revision: number|null,
 *   changed: boolean,
 *   conflict: Record<string, any>|null,
 *   duplicate?: boolean,
 *   versionId?: string
 * }} MutationResult
 * @typedef {{
 *   operationId: string,
 *   recordId: string,
 *   action: '添加'|'编辑'|'删除'|'恢复',
 *   actor: string,
 *   role: string,
 *   deviceId: string,
 *   timestamp: string,
 *   revision: number,
 *   syncStatus: 'pending',
 *   reason: string
 * } & Record<string, any>} AuditEntry
 * @typedef {{
 *   versionId: string,
 *   collection: string,
 *   id: string,
 *   index: number,
 *   record: BusinessRecord,
 *   deletedAt: string,
 *   operationId: string
 * }} Tombstone
 * @typedef {{
 *   schemaVersion: 1,
 *   changeId: string,
 *   operationId: string,
 *   batchId: string,
 *   collection: string,
 *   recordId: string,
 *   action: 'create'|'update'|'delete'|'restore',
 *   revision: number,
 *   previousRevision: number,
 *   actor: string,
 *   role: string,
 *   deviceId: string,
 *   timestamp: string,
 *   reason: string,
 *   fields: Array<Record<string, any>>,
 *   deleted: boolean,
 *   versionId: string,
 *   originDeviceId?: string,
 *   originActor?: string,
 *   originRole?: string,
 *   sequence?: number,
 *   syncStatus: 'pending'|'synced'
 * }} ChangeEntry
 * @typedef {{
 *   schemaVersion: 1,
 *   id: string,
 *   changeId: string,
 *   operationId: string,
 *   batchId: string,
 *   collection: string,
 *   recordId: string,
 *   action: 'create'|'update'|'delete'|'restore',
 *   revision: number,
 *   deleted: boolean,
 *   versionId: string,
 *   sequence?: number,
 *   status: 'pending'|'synced',
 *   enqueuedAt: string,
 *   syncedAt?: string,
 *   attempts: number
 * }} OutboxEntry
 * @typedef {{
 *   schemaVersion: 1,
 *   batchId: string,
 *   kind: string,
 *   label: string,
 *   operationIds: string[],
 *   journals: Record<string, any>,
 *   actor: string,
 *   timestamp: string,
 *   restoredAt?: string
 * }} SyncBatch
 * @typedef {{
 *   result?: MutationResult,
 *   failure?: MutationResult,
 *   audit?: AuditEntry|null,
 *   touched?: string,
 *   rollback?: (()=>void)|null
 * }} ExecutionStep
 */

/**
 * 统一业务写入契约。
 *
 * 这一层只负责“一次写入应该产生什么”，不直接认识 Vue 页面或 useCrud：
 * - 每次真实修改返回 operationId 与记录级 revision；
 * - 空修改不推进 revision，也不生成审计；
 * - 删除先进入本层回收站，可按原位置恢复；
 * - applyBatch 任一步冲突时回滚整批；
 * - 审计里不保留敏感字段值，只留字段名与“已隐藏”标记。
 *
 * C2/C3 会通过 adapter 把现有 store 接进来；C4 再把本层结果接入独立
 * change-log / outbox。用户可见的 store.logs 不是同步流水。
 */

export const DEFAULT_SENSITIVE_FIELD_PATTERN =
  /(password|passwd|pin|token|secret|authorization|license|sync.?key|id.?card|identity|phone|mobile|email|address|bank|medical|diagnosis|health|counsel|content|notes?|remarks?|description)/i

let fallbackSequence = 0

function defaultOperationId() {
  const uuid = globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : ''
  if (uuid) return `op-${uuid}`
  fallbackSequence += 1
  return `op-${Date.now().toString(36)}-${fallbackSequence.toString(36)}`
}

/** @template T @param {T} value @returns {T} */
function clone(value) {
  if (value == null || typeof value !== 'object') return value
  try {
    return structuredClone(value)
  } catch (_) {
    try {
      return JSON.parse(JSON.stringify(value))
    } catch (_) {
      return /** @type {T} */ (Array.isArray(value) ? value.slice() : { ...value })
    }
  }
}

/** @param {BusinessRecord|null|undefined} record @returns {number} */
function revisionOf(record) {
  const value = Number(record && record.revision)
  return Number.isInteger(value) && value > 0 ? value : 0
}

/** @param {BusinessRecord} target @param {BusinessRecord} snapshot */
function restoreOwnProperties(target, snapshot) {
  for (const key of Object.keys(target)) {
    if (!Object.prototype.hasOwnProperty.call(snapshot, key)) delete target[key]
  }
  Object.assign(target, clone(snapshot))
}

/** @param {string} code @param {string} message @param {Record<string, any>} [details] */
function conflict(code, message, details = {}) {
  return { code, message, ...details }
}

/**
 * @param {string} code
 * @param {string} message
 * @param {BusinessRecord|null} [record]
 * @param {number|null} [revision]
 * @param {Record<string, any>} [details]
 * @returns {MutationResult}
 */
function failure(code, message, record = null, revision = null, details = {}) {
  return {
    ok: false,
    record,
    operationId: null,
    revision,
    changed: false,
    conflict: conflict(code, message, details)
  }
}

/** @param {any} a @param {any} b @returns {boolean} */
function sameBlank(a, b) {
  /** @param {any} value */
  const blank = value => value === '' || value === undefined || value === null
  return blank(a) && blank(b)
}

/** @param {any} a @param {any} b @returns {boolean} */
function sameScalar(a, b) {
  if (sameBlank(a, b)) return true
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    try {
      return JSON.stringify(a) === JSON.stringify(b)
    } catch (_) {
      return a === b
    }
  }
  return a === b
}

/**
 * @param {{
 *   getCollection: (name:string) => any[]|undefined,
 *   markDirty?: (name:string) => void,
 *   actor?: string|(()=>string),
 *   role?: string|(()=>string),
 *   deviceId?: string|(()=>string),
 *   now?: () => Date|string|number,
 *   createOperationId?: () => string,
 *   createVersionId?: (operationId:string) => string,
 *   sensitiveFieldPattern?: RegExp,
 *   onAudit?: (entry:AuditEntry) => void,
 *   getSyncState?: () => Record<string, any>|null|undefined,
 *   onSyncDirty?: () => void
 * }} options
 */
export function createMutationService(options) {
  if (!options || typeof options.getCollection !== 'function') {
    throw new Error('createMutationService 需要 getCollection')
  }

  const getCollection = options.getCollection
  const markDirty = typeof options.markDirty === 'function' ? options.markDirty : () => {}
  const resolve = (/** @type {any} */ value, /** @type {string} */ fallback) => {
    const resolved = typeof value === 'function' ? value() : value
    return String(resolved || fallback)
  }
  const actorOf = () => resolve(options.actor, '本机用户')
  const roleOf = () => resolve(options.role, 'local')
  const deviceIdOf = () => resolve(options.deviceId, 'local-device')
  const now = typeof options.now === 'function' ? options.now : () => new Date()
  const createOperationId = typeof options.createOperationId === 'function'
    ? options.createOperationId
    : defaultOperationId
  const createVersionId = typeof options.createVersionId === 'function'
    ? options.createVersionId
    : (/** @type {string} */ operationId) => `version-${operationId}`
  const sensitivePattern = options.sensitiveFieldPattern instanceof RegExp
    ? options.sensitiveFieldPattern
    : DEFAULT_SENSITIVE_FIELD_PATTERN
  const onAudit = typeof options.onAudit === 'function' ? options.onAudit : null
  const getExternalSyncState = typeof options.getSyncState === 'function' ? options.getSyncState : null
  const onSyncDirty = typeof options.onSyncDirty === 'function' ? options.onSyncDirty : () => {}

  /** @type {AuditEntry[]} */
  const audit = []
  /** @type {Tombstone[]} */
  const recycleBin = []
  const memorySyncState = { schemaVersion: 1, changes: [], outbox: [], batches: [], seq: 0 }

  function syncState() {
    let state
    try {
      state = getExternalSyncState ? getExternalSyncState() : memorySyncState
    } catch (_) {
      state = memorySyncState
    }
    if (!state || typeof state !== 'object' || Array.isArray(state)) state = memorySyncState
    state.schemaVersion = 1
    if (!Array.isArray(state.changes)) state.changes = []
    if (!Array.isArray(state.outbox)) state.outbox = []
    if (!Array.isArray(state.batches)) state.batches = []
    if (typeof state.seq !== 'number' || !Number.isFinite(state.seq)) state.seq = 0
    return state
  }

  function nowIso() {
    const value = now()
    const date = value instanceof Date ? value : new Date(value)
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString()
  }

  /** @param {string} field @returns {boolean} */
  function isSensitiveField(field) {
    sensitivePattern.lastIndex = 0
    return sensitivePattern.test(String(field || ''))
  }

  /** @param {AuditEntry} entry @returns {AuditEntry} */
  function redactAudit(entry) {
    const out = { ...entry }
    if (Array.isArray(entry.diff)) {
      out.diff = entry.diff.map(item => {
        if (!isSensitiveField(item.field)) return { ...item }
        return {
          ...item,
          old: '[已隐藏]',
          new: '[已隐藏]',
          redacted: true
        }
      })
    }
    for (const side of ['before', 'after']) {
      if (!entry[side] || typeof entry[side] !== 'object') continue
      out[side] = { ...entry[side] }
      for (const key of Object.keys(out[side])) {
        if (isSensitiveField(key)) out[side][key] = '[已隐藏]'
      }
    }
    return out
  }

  /**
   * @param {{operationId:string, collection:string, action:string, recordId:string,
   *   revision:number, before?:object, after?:object, reason?:string, extra?:object,
   *   originDeviceId?:string, originActor?:string, originRole?:string}} input
   */
  function buildAudit({
    operationId, collection, action, recordId, revision, before, after, reason, extra,
    originDeviceId = '', originActor = '', originRole = ''
  }) {
    const base = buildLogEntry({ collection, action, before, after })
    return redactAudit(/** @type {any} */ ({
      ...base,
      operationId,
      collection,
      recordId,
      actor: actorOf(),
      role: roleOf(),
      deviceId: deviceIdOf(),
      timestamp: nowIso(),
      revision,
      syncStatus: 'pending',
      reason: String(reason || ''),
      originDeviceId: String(originDeviceId || ''),
      originActor: String(originActor || ''),
      originRole: String(originRole || ''),
      ...(extra || {})
    }))
  }

  /** @param {string} action @returns {ChangeEntry['action']} */
  function journalAction(action) {
    if (action === '添加') return 'create'
    if (action === '删除') return 'delete'
    if (action === '恢复') return 'restore'
    return 'update'
  }

  /** @param {any[]} list @param {any} value */
  function appendValue(list, value) {
    list.push(value)
  }

  /**
   * 单独维护同步流水，不从用户可见、可裁剪的 store.logs 反推。
   * fields 直接取已经脱敏的审计 diff，不保存整条 before/after。
   *
   * @param {AuditEntry} entry
   * @param {string} [batchId]
   */
  function appendJournal(entry, batchId = '') {
    const state = syncState()
    const changes = /** @type {any[]} */ (state.changes)
    if (changes.some(change => change && change.operationId === entry.operationId)) return
    const action = journalAction(entry.action)
    const previousRevision = action === 'create'
      ? 0
      : Math.max(0, Number(entry.revision || 0) - 1)
    state.seq = Number(state.seq || 0) + 1
    const sequence = state.seq
    const change = /** @type {ChangeEntry} */ ({
      schemaVersion: 1,
      changeId: entry.operationId,
      operationId: entry.operationId,
      batchId: String(batchId || ''),
      collection: entry.collection,
      recordId: String(entry.recordId || ''),
      action,
      revision: Number(entry.revision || 0),
      previousRevision,
      actor: entry.actor,
      role: entry.role,
      deviceId: entry.deviceId,
      timestamp: entry.timestamp,
      reason: entry.reason || '',
      fields: clone(Array.isArray(entry.diff) ? entry.diff : []),
      deleted: action === 'delete',
      versionId: String(entry.versionId || ''),
      originDeviceId: String(entry.originDeviceId || ''),
      originActor: String(entry.originActor || ''),
      originRole: String(entry.originRole || ''),
      sequence,
      syncStatus: 'pending'
    })
    const outbox = /** @type {OutboxEntry} */ ({
      schemaVersion: 1,
      id: `outbox-${entry.operationId}`,
      changeId: change.changeId,
      operationId: change.operationId,
      batchId: change.batchId,
      collection: change.collection,
      recordId: change.recordId,
      action: change.action,
      revision: change.revision,
      deleted: change.deleted,
      versionId: change.versionId,
      sequence,
      status: 'pending',
      enqueuedAt: change.timestamp,
      attempts: 0
    })
    appendValue(changes, change)
    appendValue(/** @type {OutboxEntry[]} */ (state.outbox), outbox)
  }

  /**
   * @param {{batchId:string, kind?:string, label?:string, operationIds:string[],
   *   journals?:Record<string, any>, timestamp?:string}} input
   */
  function appendBatch(input) {
    const state = syncState()
    const batches = /** @type {SyncBatch[]} */ (state.batches)
    if (batches.some(batch => batch && batch.batchId === input.batchId)) return
    appendValue(batches, /** @type {SyncBatch} */ ({
      schemaVersion: 1,
      batchId: input.batchId,
      kind: String(input.kind || 'batch'),
      label: String(input.label || ''),
      operationIds: [...input.operationIds],
      journals: clone(input.journals || {}),
      actor: actorOf(),
      timestamp: String(input.timestamp || nowIso())
    }))
  }

  /** @param {ChangeEntry} change @returns {MutationResult} */
  function duplicateResult(change) {
    const hit = find(change.collection, change.recordId)
    return {
      ok: true,
      record: hit ? hit.record : null,
      operationId: change.operationId,
      revision: change.revision,
      changed: false,
      conflict: null,
      duplicate: true,
      ...(change.versionId ? { versionId: change.versionId } : {})
    }
  }

  /**
   * @param {string} collection
   * @param {string|undefined} id
   * @returns {{list: BusinessRecord[], index:number, record:BusinessRecord}|null}
   */
  function find(collection, id) {
    const list = getCollection(collection)
    if (!Array.isArray(list)) return null
    const index = list.findIndex(record => record && String(record.id) === String(id))
    return index < 0 ? null : { list, index, record: list[index] }
  }

  /** @param {MutationInput} input @returns {string} */
  function operationIdOf(input) {
    return String(input.operationId || createOperationId())
  }

  /** @param {MutationInput} input @returns {ExecutionStep} */
  function executeCreate(input) {
    const collection = String(input.collection || '')
    const list = getCollection(collection)
    if (!Array.isArray(list)) {
      return { failure: failure('collection-not-found', `数据集合不存在：${collection || '（空）'}`) }
    }
    if (!input.record || typeof input.record !== 'object' || Array.isArray(input.record)) {
      return { failure: failure('record-required', '新增记录必须是一个对象') }
    }
    const id = String(input.record.id || '').trim()
    if (!id) return { failure: failure('record-id-required', '新增记录必须有稳定 id') }
    if (list.some(record => record && String(record.id) === id)) {
      return { failure: failure('duplicate-record-id', '记录 id 已存在', null, null, { id }) }
    }

    const operationId = operationIdOf(input)
    const record = { ...clone(input.record), revision: 1 }
    const index = list.length
    list.push(record)
    const auditEntry = buildAudit({
      operationId,
      collection,
      action: '添加',
      recordId: id,
      revision: 1,
      after: record,
      reason: input.reason,
      originDeviceId: input.originDeviceId,
      originActor: input.originActor,
      originRole: input.originRole,
      extra: input.auditExtra
    })
    return {
      result: { ok: true, record, operationId, revision: 1, changed: true, conflict: null },
      audit: auditEntry,
      touched: collection,
      rollback: () => {
        const at = list.findIndex(item => item === record)
        if (at >= 0) list.splice(at, 1)
        else if (index < list.length) list.splice(index, 1)
      }
    }
  }

  /** @param {MutationInput} input @returns {ExecutionStep} */
  function executeUpdate(input) {
    const collection = String(input.collection || '')
    const hit = find(collection, input.id)
    if (!hit) {
      if (!Array.isArray(getCollection(collection))) {
        return { failure: failure('collection-not-found', `数据集合不存在：${collection || '（空）'}`) }
      }
      return { failure: failure('record-not-found', '记录不存在或已被删除') }
    }
    if (!input.patch || typeof input.patch !== 'object' || Array.isArray(input.patch)) {
      return { failure: failure('patch-required', '更新必须提供对象形式的 patch', hit.record, revisionOf(hit.record)) }
    }

    const before = clone(hit.record)
    const currentRevision = revisionOf(hit.record)
    if (input.expectedRevision != null && Number(input.expectedRevision) !== currentRevision) {
      return {
        failure: failure('revision-mismatch', '记录已被其它操作修改，请刷新后再试', hit.record, currentRevision, {
          expected: Number(input.expectedRevision),
          actual: currentRevision
        })
      }
    }

    const patch = /** @type {BusinessRecord} */ (input.patch)
    const changedFields = Object.keys(patch).filter(key => !sameScalar(hit.record[key], patch[key]))
    if (!changedFields.length) {
      return {
        result: {
          ok: true,
          record: hit.record,
          operationId: null,
          revision: currentRevision,
          changed: false,
          conflict: null
        },
        audit: null,
        touched: '',
        rollback: null
      }
    }

    const operationId = operationIdOf(input)
    const nextRevision = currentRevision + 1
    for (const key of changedFields) hit.record[key] = clone(patch[key])
    hit.record.revision = nextRevision
    const after = clone(hit.record)
    const auditEntry = buildAudit({
      operationId,
      collection,
      action: '编辑',
      recordId: String(hit.record.id),
      revision: nextRevision,
      before,
      after,
      reason: input.reason,
      originDeviceId: input.originDeviceId,
      originActor: input.originActor,
      originRole: input.originRole,
      extra: input.auditExtra
    })
    return {
      result: {
        ok: true,
        record: hit.record,
        operationId,
        revision: nextRevision,
        changed: true,
        conflict: null
      },
      audit: auditEntry,
      touched: collection,
      rollback: () => restoreOwnProperties(hit.record, before)
    }
  }

  /** @param {MutationInput} input @returns {ExecutionStep} */
  function executeDelete(input) {
    const collection = String(input.collection || '')
    const hit = find(collection, input.id)
    if (!hit) {
      if (!Array.isArray(getCollection(collection))) {
        return { failure: failure('collection-not-found', `数据集合不存在：${collection || '（空）'}`) }
      }
      return { failure: failure('record-not-found', '记录不存在或已被删除') }
    }

    const currentRevision = revisionOf(hit.record)
    if (input.expectedRevision != null && Number(input.expectedRevision) !== currentRevision) {
      return {
        failure: failure('revision-mismatch', '记录已被其它操作修改，请刷新后再试', hit.record, currentRevision, {
          expected: Number(input.expectedRevision),
          actual: currentRevision
        })
      }
    }

    const operationId = operationIdOf(input)
    const versionId = String(createVersionId(operationId))
    const snapshot = clone(hit.record)
    const nextRevision = currentRevision + 1
    hit.list.splice(hit.index, 1)
    const tombstone = {
      versionId,
      collection,
      id: String(hit.record.id),
      index: hit.index,
      record: { ...snapshot, revision: nextRevision },
      deletedAt: nowIso(),
      operationId
    }
    recycleBin.push(tombstone)
    const auditExtra = input.auditExtra && typeof input.auditExtra === 'object'
      ? clone(input.auditExtra)
      : {}
    if (auditExtra.undoDelete && typeof auditExtra.undoDelete === 'object') {
      auditExtra.undoDelete = {
        ...auditExtra.undoDelete,
        versionId,
        record: { ...(auditExtra.undoDelete.record || snapshot), revision: nextRevision }
      }
    }
    const auditEntry = buildAudit({
      operationId,
      collection,
      action: '删除',
      recordId: tombstone.id,
      revision: nextRevision,
      before: snapshot,
      reason: input.reason,
      originDeviceId: input.originDeviceId,
      originActor: input.originActor,
      originRole: input.originRole,
      extra: { ...auditExtra, versionId }
    })
    return {
      result: {
        ok: true,
        record: tombstone.record,
        operationId,
        revision: nextRevision,
        versionId,
        changed: true,
        conflict: null
      },
      audit: auditEntry,
      touched: collection,
      rollback: () => {
        hit.list.splice(hit.index, 0, hit.record)
        const at = recycleBin.findIndex(item => item.versionId === versionId)
        if (at >= 0) recycleBin.splice(at, 1)
      }
    }
  }

  /** @param {MutationInput} input @returns {ExecutionStep} */
  function executeRestore(input) {
    const collection = String(input.collection || '')
    const list = getCollection(collection)
    if (!Array.isArray(list)) {
      return { failure: failure('collection-not-found', `数据集合不存在：${collection || '（空）'}`) }
    }
    if (list.some(record => record && String(record.id) === String(input.id))) {
      return { failure: failure('record-already-active', '这条记录已经在列表中，无需恢复') }
    }
    const at = recycleBin.findIndex(item =>
      item.collection === collection &&
      item.id === String(input.id) &&
      (!input.versionId || item.versionId === String(input.versionId))
    )
    if (at < 0) return { failure: failure('recycle-record-not-found', '回收站里找不到这条记录') }

    const operationId = operationIdOf(input)
    const tombstone = recycleBin[at]
    const restored = clone(tombstone.record)
    restored.revision = revisionOf(tombstone.record) + 1
    const insertAt = Math.min(Math.max(Number(tombstone.index) || 0, 0), list.length)
    list.splice(insertAt, 0, restored)
    recycleBin.splice(at, 1)
    const auditEntry = buildAudit({
      operationId,
      collection,
      action: '恢复',
      recordId: String(restored.id),
      revision: restored.revision,
      after: restored,
      reason: input.reason,
      originDeviceId: input.originDeviceId,
      originActor: input.originActor,
      originRole: input.originRole,
      extra: { ...(input.auditExtra || {}), versionId: tombstone.versionId }
    })
    return {
      result: {
        ok: true,
        record: restored,
        operationId,
        revision: restored.revision,
        versionId: tombstone.versionId,
        changed: true,
        conflict: null
      },
      audit: auditEntry,
      touched: collection,
      rollback: () => {
        const activeAt = list.findIndex(item => item === restored)
        if (activeAt >= 0) list.splice(activeAt, 1)
        recycleBin.splice(at, 0, tombstone)
      }
    }
  }

  /** @param {MutationInput} input @returns {ExecutionStep} */
  function execute(input) {
    const explicitOperationId = String(input && input.operationId || '')
    if (explicitOperationId) {
      /** @type {ChangeEntry|null} */
      let change = null
      for (const item of /** @type {ChangeEntry[]} */ (syncState().changes)) {
        if (item && item.operationId === explicitOperationId) {
          change = item
          break
        }
      }
      if (change) {
        const suppliedCollection = String(input.collection || '')
        const suppliedType = String(input.type || '')
        if ((suppliedCollection && change.collection !== suppliedCollection) ||
            (suppliedType && change.action !== suppliedType)) {
          return {
            failure: failure('operation-id-conflict', 'operationId 已被另一条不同操作占用', null, null, {
              operationId: explicitOperationId
            })
          }
        }
        return { result: duplicateResult(change), audit: null, touched: '', rollback: null }
      }
    }
    const type = String(input && input.type || '')
    if (type === 'create') return executeCreate(input)
    if (type === 'update') return executeUpdate(input)
    if (type === 'delete') return executeDelete(input)
    if (type === 'restore') return executeRestore(input)
    return { failure: failure('invalid-operation-type', `不认识的写入类型：${type || '（空）'}`) }
  }

  /** @param {ExecutionStep} step @returns {MutationResult} */
  function commit(step, batchId = '') {
    if (!step.result) return step.failure || failure('mutation-failed', '写入没有返回结果')
    if (step.audit) {
      audit.push(step.audit)
      appendJournal(step.audit, batchId)
      notifySyncDirty()
      notifyAudit(step.audit)
    }
    if (step.touched) markDirty(step.touched)
    return step.result
  }

  /** @param {AuditEntry} entry */
  function notifyAudit(entry) {
    if (!onAudit) return
    try {
      onAudit(clone(entry))
    } catch (error) {
      console.error('[mutation] 审计回调失败', error)
    }
  }

  function notifySyncDirty() {
    try {
      onSyncDirty()
    } catch (error) {
      console.error('[mutation] 同步流水标脏失败', error)
    }
  }

  /** @param {MutationInput} input @returns {MutationResult} */
  function createRecord(input) {
    return commit(execute({ ...input, type: 'create' }), input.batchId || '')
  }

  /** @param {MutationInput} input @returns {MutationResult} */
  function updateRecord(input) {
    return commit(execute({ ...input, type: 'update' }), input.batchId || '')
  }

  /** @param {MutationInput} input @returns {MutationResult} */
  function deleteRecord(input) {
    return commit(execute({ ...input, type: 'delete' }), input.batchId || '')
  }

  /** @param {MutationInput} input @returns {MutationResult} */
  function restoreRecord(input) {
    return commit(execute({ ...input, type: 'restore' }), input.batchId || '')
  }

  /**
   * @param {MutationInput[]} operations
   * @param {{reason?:string, notifyAudit?:boolean, batchId?:string,
   *   batchJournal?:{kind?:string,label?:string,journals?:Record<string, any>}}} [options]
   */
  function applyBatch(operations, options = {}) {
    if (!Array.isArray(operations)) {
      return failure('operations-required', '批量写入需要操作数组')
    }
    /** @type {ExecutionStep[]} */
    const completed = []
    /** @type {Array<()=>void>} */
    const rollbacks = []
    const touched = new Set()
    const batchId = String(options.batchId || '')
    const pendingIds = new Set()
    for (const operation of operations) {
      const explicitId = String(operation && operation.operationId || '')
      if (explicitId && pendingIds.has(explicitId)) {
        for (let i = rollbacks.length - 1; i >= 0; i -= 1) rollbacks[i]()
        return {
          ...failure('operation-id-conflict', '同一批写入里不能重复使用 operationId', null, null, {
            operationId: explicitId
          }),
          results: completed.map(item => item.result),
          rollback: { rolledBackOperations: rollbacks.length }
        }
      }
      let step
      try {
        step = execute(operation)
      } catch (error) {
        for (let i = rollbacks.length - 1; i >= 0; i -= 1) rollbacks[i]()
        return {
          ...failure('mutation-failed', error && error.message ? error.message : '批量写入失败'),
          results: completed.map(item => item.result),
          rollback: { rolledBackOperations: rollbacks.length }
        }
      }
      if (step.failure) {
        for (let i = rollbacks.length - 1; i >= 0; i -= 1) rollbacks[i]()
        return {
          ...step.failure,
          results: completed.map(item => item.result),
          rollback: { rolledBackOperations: rollbacks.length }
        }
      }
      const result = /** @type {MutationResult} */ (step.result)
      if (result.operationId) pendingIds.add(result.operationId)
      completed.push(step)
      if (step.rollback) rollbacks.push(step.rollback)
      if (result.changed && step.touched) touched.add(step.touched)
    }
    const results = completed.map(step => /** @type {MutationResult} */ (step.result))
    for (const step of completed) {
      if (step.audit) {
        const entry = { ...step.audit, reason: String(options.reason || step.audit.reason || '') }
        audit.push(entry)
        appendJournal(entry, batchId)
        if (options.notifyAudit !== false) notifyAudit(entry)
      }
    }
    if (batchId && options.batchJournal) {
      appendBatch({
        batchId,
        kind: options.batchJournal.kind,
        label: options.batchJournal.label,
        journals: options.batchJournal.journals,
        operationIds: results
          .map(result => result.operationId)
          .filter((operationId) => typeof operationId === 'string')
      })
    }
    if (completed.some(step => step.audit)) notifySyncDirty()
    for (const collection of touched) markDirty(collection)
    return {
      ok: true,
      batchId,
      results,
      operationIds: results.map(result => result.operationId).filter(Boolean),
      revisions: results.map(result => ({ revision: result.revision, recordId: result.record && result.record.id })),
      changed: results.some(result => result.changed),
      conflict: null
    }
  }

  /**
   * 第一阶段只做本地确认，不联网。把同步成功后的引用标成已确认，
   * 让后续同步适配层不需要改动用户可见日志。
   *
   * @param {string[]} operationIds
   * @param {{syncedAt?:string}} [options]
   */
  function markOutboxSynced(operationIds, options = {}) {
    const ids = new Set((Array.isArray(operationIds) ? operationIds : []).map(String))
    if (!ids.size) return { ok: false, count: 0 }
    const state = syncState()
    const at = String(options.syncedAt || nowIso())
    let count = 0
    for (const item of /** @type {OutboxEntry[]} */ (state.outbox)) {
      if (!item || !ids.has(String(item.operationId)) || item.status === 'synced') continue
      item.status = 'synced'
      item.syncedAt = at
      count += 1
    }
    for (const change of /** @type {ChangeEntry[]} */ (state.changes)) {
      if (change && ids.has(String(change.operationId))) change.syncStatus = 'synced'
    }
    if (count) {
      pruneSyncState()
      notifySyncDirty()
    }
    return { ok: count > 0, count }
  }

  /**
   * G-3：给同步流水与撤销台账设上界，避免连续编辑后体积无限制增长。
   * 未同步的 pending 项永不裁剪；已同步的 changes 按 [collection, recordId] 保留最近 N 条；
   * 已确认的 outbox 只保留窗口内最近 M 条；批次只保留窗口内最近 K 条。
   *
   * @param {{
   *   maxChangesPerRecord?:number,
   *   maxOutboxSynced?:number,
   *   maxBatches?:number,
   *   maxAgeDays?:number,
   *   nowIso?:string
   * }} [options]
   */
  function pruneSyncState(options = {}) {
    const state = syncState()
    const nowMs = Date.parse(String(options.nowIso || nowIso()))
    const cutoff = nowMs - Math.max(1, Number(options.maxAgeDays) || 30) * 24 * 60 * 60 * 1000
    const maxChanges = Math.max(1, Number(options.maxChangesPerRecord) || 30)
    const maxOutbox = Math.max(1, Number(options.maxOutboxSynced) || 500)
    const maxBatches = Math.max(1, Number(options.maxBatches) || 50)

    const before = {
      changes: state.changes.length,
      outbox: state.outbox.length,
      batches: state.batches.length
    }

    // P-2：未同步项也有年龄窗口（默认 30 天）。辅导员端永不同步，pending 无限
    // 增长会让 syncState 每次落盘都整块重写；班委端离线超过窗口的旧操作同样
    // 失去"续传价值"。窗口内的 pending 照旧保留（含现有单测语义）。
    const pendingOutbox = state.outbox.filter((/** @type {any} */ item) => (
      item
      && item.status !== 'synced'
      && Date.parse(String(item.enqueuedAt || item.syncedAt || item.timestamp || '')) >= cutoff
    ))
    const syncedOutbox = state.outbox
      .filter((/** @type {any} */ item) => item && item.status === 'synced')
      .filter((/** @type {any} */ item) => Date.parse(String(item.syncedAt || item.enqueuedAt || '')) >= cutoff)
      .slice(-Math.max(0, maxOutbox - pendingOutbox.length))
    const keptSyncedIds = new Set(syncedOutbox.map((/** @type {any} */ item) => String(item.operationId)))
    // 保持原有追加顺序，只移除「已确认中超出窗口」与「超期的未同步」旧项。
    state.outbox = state.outbox.filter((/** @type {any} */ item) => (
      !item
      || (item.status !== 'synced' && Date.parse(String(item.enqueuedAt || item.syncedAt || item.timestamp || '')) >= cutoff)
      || keptSyncedIds.has(String(item.operationId))
    ))

    // 未同步 changes 在窗口内绝不裁剪（同步冲突检测依赖它）；超期同窗裁剪。
    const freshPending = (/** @type {any} */ change) => (
      change && change.syncStatus !== 'synced'
      && Date.parse(String(change.timestamp || change.createdAt || '')) >= cutoff
    )
    const syncedByKey = new Map()
    for (const change of state.changes) {
      if (!change || change.syncStatus !== 'synced') continue
      const key = `${change.collection}/${change.recordId}`
      const list = syncedByKey.get(key) || []
      list.push(change)
      syncedByKey.set(key, list)
    }
    const keptSynced = []
    for (const list of syncedByKey.values()) {
      keptSynced.push(...list
        .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(b.sequence || 0) - Number(a.sequence || 0))
        .slice(0, maxChanges))
    }
    keptSynced.sort((/** @type {any} */ a, /** @type {any} */ b) => Number(a.sequence || 0) - Number(b.sequence || 0))
    const keptSyncedSet = new Set(keptSynced)
    // 保持原有追加顺序，只移除已同步中超出窗口的旧项与超期 pending。
    state.changes = state.changes.filter((/** @type {any} */ change) => (
      !change
      || freshPending(change)
      || keptSyncedSet.has(change)
    ))

    state.batches = state.batches
      .filter((/** @type {any} */ batch) => batch && Date.parse(String(batch.timestamp || '')) >= cutoff)
      .slice(-maxBatches)

    const after = {
      changes: state.changes.length,
      outbox: state.outbox.length,
      batches: state.batches.length
    }
    const removed = {
      changes: before.changes - after.changes,
      outbox: before.outbox - after.outbox,
      batches: before.batches - after.batches
    }
    if (removed.changes || removed.outbox || removed.batches) notifySyncDirty()
    return { ok: true, before, after, removed }
  }

  return {
    createRecord,
    updateRecord,
    deleteRecord,
    restoreRecord,
    applyBatch,
    auditEntries: () => audit.map(item => clone(item)),
    recycleBin: () => recycleBin.map(item => clone(item)),
    changeLog: () => clone(syncState().changes || []),
    outbox: () => clone(syncState().outbox || []),
    syncState: () => clone(syncState()),
    batches: () => clone(syncState().batches || []),
    markOutboxSynced,
    pruneSyncState
  }
}

/**
 * 页面测试和旧 store 适配入口：已有 mutation 服务时直接复用，否则创建本地服务。
 * 必须校验 applyBatch 的形状：组件测试的 Proxy 会把任意未知属性伪装成函数。
 *
 * @param {Record<string, any>} store
 */
export function getMutationService(store) {
  const current = store && store.mutations
  if (current && typeof current.applyBatch === 'function' && typeof current.createRecord === 'function') {
    return current
  }
  return createMutationService({
    getCollection: name => store[name],
    markDirty: part => store.markDirty?.(part),
    actor: () => store.settings?.userName || store.settings?.counselor || '本机用户',
    role: () => 'local',
    deviceId: () => 'local-browser',
    onAudit: entry => store.addLog?.(entry)
  })
}
