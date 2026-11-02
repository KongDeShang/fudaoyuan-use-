/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const path = require('path')
const { deriveKey, encryptEnvelope, decryptEnvelope } = require('./syncCrypto')
const { writeFileAtomic } = require('../atomicWrite')

/**
 * 班内同步的本地持久化（ADR-011）：设备会话、远端游标、待裁定冲突、删除墓碑。
 *
 * 只做「读一份 JSON → 改内存 → 原子写回」，不碰网络。随机源与时间都注入，
 * 测试可注入内存 fs 做往返断言。
 */

const SCHEMA_VERSION = 1
const DEFAULT_FILE = 'cadre-sync.json'

/**
 * @param {any} value
 * @returns {Record<string, any>} 一个可安全写的状态对象
 */
function normalizeState(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return {
    schemaVersion: SCHEMA_VERSION,
    classId: typeof source.classId === 'string' ? source.classId : null,
    sessions: source.sessions && typeof source.sessions === 'object' ? source.sessions : {},
    cursors: source.cursors && typeof source.cursors === 'object' ? source.cursors : {},
    conflicts: Array.isArray(source.conflicts) ? source.conflicts : [],
    tombstones: source.tombstones && typeof source.tombstones === 'object' ? source.tombstones : {},
    // D-2：append-only 操作日志——/pull 的同步历史来源（不再取自待发队列）。
    operations: Array.isArray(source.operations) ? source.operations : [],
    // D-3：手动/发现配对成功后记住中枢地址，后续 push/pull 不再拿 IP 当设备 ID。
    hub: source.hub && typeof source.hub === 'object' ? source.hub : null,
    // A-3b-2：主节点接管申请（申请 + 原主节点确认）。
    nodeRoleRequests: Array.isArray(source.nodeRoleRequests) ? source.nodeRoleRequests : []
  }
}

/**
 * 建立一个持久化 store。fs 注入默认真实 node:fs；now 注入便于测试。
 * secret（十六进制字符串）存在时，会话 token、冲突快照与操作日志载荷按
 * AES-256-GCM 加密落盘（D-5：整文件明文不再出现敏感值）。
 *
 * @param {{
 *   dir?: string,
 *   fs?: { readFileSync:(p:string)=>string, writeFileSync:(p:string,d:string)=>void },
 *   now?: ()=>string,
 *   secret?: string
 * }} [options]
 */
function createSyncStore(options = {}) {
  const dir = options.dir || process.cwd()
  const file = path.join(dir, DEFAULT_FILE)
  const nodeFs = require('fs')
  const fs = options.fs || nodeFs
  // 只有没注入 fs（生产路径）才走原子写：测试注入的是最小内存 fs（无 rename/openSync）。
  const useAtomicWrite = !options.fs
  const now = options.now || (() => new Date().toISOString())
  const secret = String(options.secret || '')

  /** @returns {Buffer|null} */
  function keyOf() {
    return secret ? deriveKey(secret) : null
  }

  /** @param {any} value */
  function enc(value) {
    const key = keyOf()
    if (!key) return value
    return encryptEnvelope(key, { p: value })
  }

  /** @param {any} value */
  function dec(value) {
    const key = keyOf()
    if (!key) return value
    if (!value || typeof value !== 'object' || value.v !== 2) return value
    try {
      return decryptEnvelope(key, value).p
    } catch (_) {
      return value
    }
  }

  let state = normalizeState(null)

  function load() {
    try {
      state = normalizeState(JSON.parse(String(fs.readFileSync(file))))
    } catch (_) {
      state = normalizeState(null)
    }
    return state
  }

  function save() {
    const text = JSON.stringify(state, null, 2)
    // G-10：整份状态写回必须原子 —— 半截 JSON 会让下一次启动直接丢全部会话与操作日志。
    // 生产走临时文件 + rename；测试注入的内存 fs 没有 rename，保持原样。
    if (useAtomicWrite) writeFileAtomic(file, text)
    else fs.writeFileSync(file, text)
    return state
  }

  function snapshot() {
    return JSON.parse(JSON.stringify(state))
  }

  /** 绑定/校验班级：外班设备握手直接在这里被挡掉。 */
  /** @param {string} classId */
  function bindClass(classId) {
    state.classId = String(classId || '').trim() || null
    return state.classId
  }

  /** @param {string} deviceId */
  function getSession(deviceId) {
    const session = state.sessions[String(deviceId || '')]
    return session ? { ...session, token: dec(session.token) } : null
  }

  /** @returns {Array<Record<string, any>>} */
  function listSessions() {
    // D-5：会话列表不外泄 token（撤销/展示只认 deviceId 与身份）。
    return Object.entries(state.sessions).map(([deviceId, value]) => {
      const { token, ...rest } = /** @type {Record<string, any>} */ (value)
      void token
      return { ...rest, deviceId }
    })
  }

  /** D-3：中枢地址（手动/发现配对后记住）。 */
  function getHub() {
    return state.hub ? { ...state.hub } : null
  }

  /** @param {{deviceId:string, host:string, port:number}} input */
  function setHub(input) {
    const deviceId = String(input && input.deviceId || '')
    if (!deviceId) return { ok: false, reason: '中枢缺少 deviceId' }
    state.hub = {
      deviceId,
      host: String(input && input.host || ''),
      port: Number(input && input.port) || 0,
      savedAt: now()
    }
    save()
    return { ok: true, hub: { ...state.hub } }
  }

  /** @param {Record<string, any>} session */
  function putSession(session) {
    const deviceId = String(session && session.deviceId || '')
    if (!deviceId) return { ok: false, reason: '会话缺少 deviceId' }
    const stored = {
      ...session,
      deviceId,
      classId: String(session.classId || ''),
      token: enc(String(session.token || '')),
      isMonitor: session.isMonitor === true,
      name: String(session.name || ''),
      createdAt: String(session.createdAt || now()),
      revokedAt: session.revokedAt ? String(session.revokedAt) : null
    }
    state.sessions[deviceId] = stored
    save()
    return { ok: true, session: { ...stored } }
  }

  /** @param {string} deviceId */
  function revokeSession(deviceId) {
    const session = state.sessions[String(deviceId || '')]
    if (!session) return { ok: false, reason: '设备不存在' }
    session.revokedAt = now()
    save()
    return { ok: true }
  }

  /** @param {string} deviceId */
  function removeSession(deviceId) {
    if (!(String(deviceId || '') in state.sessions)) return { ok: false, reason: '设备不存在' }
    delete state.sessions[String(deviceId || '')]
    save()
    return { ok: true }
  }

  /** @param {string} remoteDeviceId */
  function getCursor(remoteDeviceId) {
    const cursor = state.cursors[String(remoteDeviceId || '')]
    return cursor ? { ...cursor } : { sequence: 0, syncedAt: null }
  }

  /** 游标只前进不倒退；倒退调用不落盘。 */
  /** @param {string} remoteDeviceId @param {number} sequence */
  function advanceCursor(remoteDeviceId, sequence) {
    const key = String(remoteDeviceId || '')
    const value = Number(sequence) || 0
    const current = Number(state.cursors[key]?.sequence || 0)
    if (value <= current) return { sequence: current, changed: false }
    state.cursors[key] = { sequence: value, syncedAt: now() }
    save()
    return { sequence: value, changed: true }
  }

  /**
   * 记录一条待人工裁定的冲突。
   * @param {{
   *   collection:string, recordId:string, field?:string,
   *   local:any, remote:any, base?:any, peerDeviceId:string
   * }} input
   */
  function enqueueConflict(input) {
    // P0-2：同一 (collection, recordId, field, peerDeviceId) 的冲突只入账一次
    // （对端每轮重发时不再叠加新条目）；若远端快照有更新，覆盖快照保留原 id。
    const key = [
      String(input.collection || ''),
      String(input.recordId || ''),
      String(input.field === undefined || input.field === null ? '' : input.field),
      String(input.peerDeviceId || '')
    ].join('|')
    const existing = state.conflicts.find((/** @type {any} */ item) =>
      item.status === 'open'
      && [String(item.collection || ''), String(item.recordId || ''), String(item.field === null ? '' : item.field), String(item.peerDeviceId || '')].join('|') === key)
    if (existing) {
      if (input.remote !== undefined) existing.remote = enc(input.remote)
      if (input.base !== undefined) existing.base = enc(input.base)
      save()
      return { ok: true, conflict: existing, duplicate: true }
    }
    const id = `conflict-${now().replace(/\D/g, '')}-${Math.random().toString(36).slice(2, 8)}`
    state.conflicts.push({
      id,
      status: 'open',
      collection: String(input.collection || ''),
      recordId: String(input.recordId || ''),
      field: input.field === undefined ? null : String(input.field),
      // D-5：冲突快照按整字段加密落盘，与数据加密同保护级。
      local: input.local === undefined ? null : enc(input.local),
      remote: input.remote === undefined ? null : enc(input.remote),
      base: input.base === undefined ? null : enc(input.base),
      peerDeviceId: String(input.peerDeviceId || ''),
      createdAt: now(),
      resolvedAt: null,
      resolution: null
    })
    save()
    return { ok: true, conflict: state.conflicts[state.conflicts.length - 1] }
  }

  function listConflicts() {
    return state.conflicts.map((/** @type {any} */ item) => ({
      ...item,
      local: item.local === null ? null : dec(item.local),
      remote: item.remote === null ? null : dec(item.remote),
      base: item.base === null ? null : dec(item.base)
    }))
  }

  /**
   * @param {string} id
   * @param {'local'|'remote'|'merge'} resolution
   */
  function resolveConflict(id, resolution) {
    const conflict = state.conflicts.find((/** @type {any} */ item) => item.id === id)
    if (!conflict) return { ok: false, reason: '冲突不存在' }
    if (!['local', 'remote', 'merge'].includes(resolution)) return { ok: false, reason: '不支持的裁定方式' }
    conflict.status = 'resolved'
    conflict.resolution = resolution
    conflict.resolvedAt = now()
    save()
    return { ok: true, conflict: { ...conflict } }
  }

  /** 永久删除墓碑：recordKey = `${collection}/${recordId}`。 */
  /** @param {string} collection @param {string} recordId */
  function tombstoneKey(collection, recordId) {
    return `${String(collection || '')}/${String(recordId || '')}`
  }

  /** D-2：把 wire 操作追加进 append-only 日志（operationId 幂等，只增不删）。 */
  /** @param {any[]} operations @param {string} sourceDeviceId */
  function appendOperations(operations, sourceDeviceId) {
    let added = 0
    for (const op of Array.isArray(operations) ? operations : []) {
      if (!op || !op.operationId) continue
      if (state.operations.some((/** @type {any} */ item) => item.operationId === String(op.operationId))) continue
      state.operations.push({
        operationId: String(op.operationId),
        deviceId: String(op.deviceId || sourceDeviceId),
        sequence: Number(op.sequence) || 0,
        collection: String(op.collection || ''),
        recordId: String(op.recordId || ''),
        action: String(op.action || ''),
        revision: Number(op.revision) || 0,
        appliedAt: now(),
        payload: enc(op)
      })
      added += 1
    }
    if (added) save()
    return { ok: true, added, total: state.operations.length }
  }

  /** D-2：按「每个来源设备的游标」从日志取增量（cursors 键 = 操作来源 deviceId）。 */
  /** @param {Record<string, number>} cursors */
  function operationsSince(cursors = {}) {
    return state.operations
      .filter((/** @type {any} */ op) => Number(op.sequence) > cursorSequence(cursors && cursors[op.deviceId]))
      .map((/** @type {any} */ op) => {
        const payload = dec(op.payload)
        return { ...(payload && typeof payload === 'object' ? payload : {}), appliedAt: op.appliedAt }
      })
  }

  /**
   * 分页版本：只在当前页范围内解密和构造对象，达到条数或字节上限即停止。
   * @param {Record<string, number>} cursors
   * @param {{limit?:number,maxBytes?:number}} [options]
   */
  function operationsSincePage(cursors = {}, options = {}) {
    const limit = Math.max(1, Math.min(500, Number(options.limit) || 300))
    const maxBytes = Math.max(1024, Number(options.maxBytes) || 512 * 1024)
    const operations = []
    let bytes = 0
    let hasMore = false
    for (const op of state.operations) {
      if (Number(op.sequence) <= cursorSequence(cursors && cursors[op.deviceId])) continue
      if (operations.length >= limit) {
        hasMore = true
        break
      }
      const payload = dec(op.payload)
      const value = { ...(payload && typeof payload === 'object' ? payload : {}), appliedAt: op.appliedAt }
      const size = Buffer.byteLength(JSON.stringify(value), 'utf8')
      if (operations.length && bytes + size > maxBytes) {
        hasMore = true
        break
      }
      operations.push(value)
      bytes += size
    }
    return { operations, hasMore, pageBytes: bytes }
  }

  /**
   * 班级同步头：给 `/hello` 和 UI 提供可比较的正式水位摘要。
   * 只暴露条数、最后应用时间和最后操作 ID，不暴露业务内容。
   */
  function getHead() {
    const last = state.operations.length ? state.operations[state.operations.length - 1] : null
    return {
      count: state.operations.length,
      updatedAt: last ? String(last.appliedAt || '') : '',
      lastOperationId: last ? String(last.operationId || '') : ''
    }
  }

  /** @param {any} value */
  function cursorSequence(value) {
    if (value && typeof value === 'object') return Number(value.sequence) || 0
    return Number(value) || 0
  }

  /**
   * D-8：同步流水上界——每个来源设备只保留「游标之后」的操作（所有对端都
   * 追平的历史可以安全丢弃），总条数再压到 maxEntries（保留最新）。
   * @param {{minSeqPerDevice?:Record<string, number>, maxEntries?:number}} [input]
   */
  function pruneOperations({ minSeqPerDevice = {}, maxEntries = 2000 } = {}) {
    const before = state.operations.length
    const kept = state.operations.filter((/** @type {any} */ op) =>
      Number(op.sequence) > Number((minSeqPerDevice && minSeqPerDevice[op.deviceId]) || 0))
    const trimmed = kept.length > maxEntries ? kept.slice(kept.length - maxEntries) : kept
    state.operations = trimmed
    if (trimmed.length !== before) save()
    return { ok: true, before, kept: trimmed.length, removed: before - trimmed.length }
  }

  /** @param {string} collection @param {string} recordId @param {string} operationId */
  function addTombstone(collection, recordId, operationId) {
    const key = tombstoneKey(collection, recordId)
    state.tombstones[key] = {
      deletedAt: now(),
      operationId: String(operationId || '')
    }
    save()
    return { ok: true, key }
  }

  /** @param {string} collection @param {string} recordId */
  function isTombstoned(collection, recordId) {
    return tombstoneKey(collection, recordId) in state.tombstones
  }

  /**
   * A-3b-2：副节点申请成为主节点。同一设备只保留最新一条 pending，
   * 重复申请刷新申请人名称/时间而不新增记录。
   * @param {{fromDeviceId:string, fromName?:string}} input
   */
  function requestNodeRole(input) {
    const fromDeviceId = String(input && input.fromDeviceId || '').trim()
    if (!fromDeviceId) return { ok: false, reason: '申请缺少设备标识' }
    const fromName = String(input && input.fromName || '').trim()
    const existing = state.nodeRoleRequests.find((/** @type {any} */ item) =>
      item.fromDeviceId === fromDeviceId && item.status === 'pending')
    if (existing) {
      existing.fromName = fromName || existing.fromName || ''
      existing.requestedAt = now()
      save()
      return { ok: true, request: { ...existing }, existing: true }
    }
    const request = {
      id: `role-${now().replace(/\D/g, '')}-${Math.random().toString(36).slice(2, 8)}`,
      fromDeviceId,
      fromName,
      status: 'pending',
      requestedAt: now(),
      decidedAt: null,
      decidedBy: ''
    }
    state.nodeRoleRequests.push(request)
    save()
    return { ok: true, request: { ...request }, existing: false }
  }

  function listNodeRoleRequests() {
    return state.nodeRoleRequests.map((/** @type {any} */ item) => ({ ...item }))
  }

  /**
   * 原主节点确认/拒绝接管申请。
   * @param {string} id
   * @param {'granted'|'rejected'} decision
   * @param {string} [decidedBy]
   */
  function decideNodeRoleRequest(id, decision, decidedBy = '') {
    const request = state.nodeRoleRequests.find((/** @type {any} */ item) => item.id === String(id || ''))
    if (!request) return { ok: false, reason: '申请不存在' }
    if (request.status !== 'pending') return { ok: false, reason: '申请已处理' }
    if (decision !== 'granted' && decision !== 'rejected') return { ok: false, reason: '不支持的决定' }
    request.status = decision
    request.decidedAt = now()
    request.decidedBy = String(decidedBy || '')
    save()
    return { ok: true, request: { ...request } }
  }

  /** 申请方轮询用：返回该设备最新一条申请（没有则 null）。 */
  /** @param {string} deviceId */
  function nodeRoleState(deviceId) {
    const key = String(deviceId || '').trim()
    const requests = state.nodeRoleRequests.filter((/** @type {any} */ item) => item.fromDeviceId === key)
    const latest = requests.length ? requests[requests.length - 1] : null
    return latest ? { ...latest } : null
  }

  load()

  return {
    file,
    load,
    save,
    snapshot,
    bindClass,
    getSession,
    listSessions,
    putSession,
    getHub,
    setHub,
    revokeSession,
    removeSession,
    getCursor,
    advanceCursor,
    enqueueConflict,
    listConflicts,
    resolveConflict,
    addTombstone,
    isTombstoned,
    requestNodeRole,
    listNodeRoleRequests,
    decideNodeRoleRequest,
    nodeRoleState,
    appendOperations,
    operationsSince,
    operationsSincePage,
    getHead,
    pruneOperations
  }
}

module.exports = { createSyncStore, normalizeState, SCHEMA_VERSION }
