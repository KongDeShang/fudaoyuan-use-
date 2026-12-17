/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const { createSyncStore } = require('./syncStore')
const { authorize, createSession, generatePairCode, generateToken } = require('./syncAuth')
const { applyOperation } = require('./syncProtocol')
const { createSyncServer } = require('./syncServer')
const { blobTransferCapabilities, resolveBlobTransferMode } = require('../../shared/blobTransferMode')

/**
 * 班内同步运行时：把 store（会话/游标/冲突）+ 身份 + 配对码 + HTTP 服务
 * 粘成一个可启动的实例。真正的「应用操作 / 读增量」通过注入的
 * `applyOperations` / `operationsSince` 接渲染层 mutation（默认给一套
 * 纯内存实现，便于脱离 Electron 做端到端测试）。
 */

/** @param {any} v @returns {string} */
function text(v) {
  return String(v == null ? '' : v)
}

/**
 * @param {{
 *   dir?: string,
 *   fs?: { readFileSync:(p:string)=>string, writeFileSync:(p:string,d:string)=>void },
 *   deviceId: string,
 *   now?: ()=>string,
 *   secret?: string,
 *   blobTransferMode?: string,
 *   http?: any,
 *   applyOperations?: (operations:any[], sourceDeviceId:string)=> Promise<any>,
 *   operationsSince?: (cursors:Record<string, number>)=> Promise<any[]>,
 *   attachments?: {
 *     list: ()=> Promise<any[]>|any[],
 *     read: (sha256:string)=> Promise<any>|any,
 *     stat?: (sha256:string)=> Promise<any>|any,
 *     readChunk?: (sha256:string, offset:number, length:number)=> Promise<any>|any,
 *     readChunkAsync?: (sha256:string, offset:number, length:number)=> Promise<any>|any,
 *     getBlobState?: (sha256:string)=>any,
 *     writeBlobChunk?: (input:any)=>Promise<any>|any,
 *     registerBlobMetadata?: (input:any)=>any
 *   }
 * }} options
 */
function createSyncRuntime(options) {
  const store = createSyncStore({ dir: options.dir, now: options.now, secret: options.secret, fs: options.fs })
  const blobTransferMode = resolveBlobTransferMode(options.blobTransferMode || process.env.EW_SYNC_BLOB_V2_MODE)
  const identity = { deviceId: text(options.deviceId), name: '', isMonitor: false, className: '' }

  let pairCode = ''
  let pairExpiresAt = 0
  /** D-5：配对失败计数与锁定时间。 */
  let pairFailures = 0
  let pairLockedUntil = 0
  /** @type {any} */
  let server = null
  let running = false
  /** 正在处理的入站同步请求数：只用于状态可见性，不参与权限判断。 */
  let activeSyncRequests = 0
  /** D-3：最近一次 listen 到的地址（stop 后仍可展示给渲染层）。 */
  let lastAddress = /** @type {any} */ (null)

  // 默认（无渲染层）的内存实现：只服务于测试与纯协议验证。
  /** @type {any[]} */
  const opLog = []
  const records = new Map()
  const fallbackApply = async (/** @type {any[]} */ operations, /** @type {string} */ sourceDeviceId) => {
    const operationIds = []
    let applied = 0
    /** @type {any[]} */
    const conflicts = []
    for (const op of operations) {
      if (!op || !op.operationId) continue
      const key = `${text(op.collection)}/${text(op.recordId)}`
      const current = records.get(key) || null
      const result = applyOperation(current, op)
      if (result.applied) {
        applied += 1
        records.set(key, result.record)
      }
      operationIds.push(op.operationId)
      opLog.push({ ...op, sequence: Number(op.sequence) || 0, deviceId: sourceDeviceId })
    }
    return { ok: true, applied, operationIds, conflicts }
  }
  // D-2：同步历史来自 store 的 append-only 操作日志，不再取「待发队列」。
  const fallbackSince = async (/** @type {Record<string, number>} */ cursors) =>
    store.operationsSince(cursors || {})

  const applyOperations = options.applyOperations || fallbackApply
  const operationsSince = options.operationsSince || fallbackSince
  const attachments = options.attachments || {
    list: async () => [],
    read: async () => ({ ok: false, reason: '无附件服务' })
  }

  /**
   * S-1：`className` 随 /hello 一起返回，让「加入班级」能显示
   * 「你正在加入 XX 班（主节点：张三）」而不是只给一串编号。
   * @param {{classId:string, name:string, isMonitor:boolean, className?:string}} input
   */
  function init({ classId, name, isMonitor, className }) {
    const nextClassId = String(classId == null ? '' : classId).trim()
    const currentClassId = store.snapshot().classId
    // 单班不变式（AGENTS.md §5）：一个安装实例只绑定一个班级。
    //
    // 放主进程判断，是因为渲染层那份只是"约定"：`cadre-sync:init` 这个通道谁都能调，
    // 而换班的代价是**上一个班的数据会流进下一个班** —— store 里的操作日志没有 classId
    // 字段（协议里 classId 只在会话上），新班中枢第一次 /pull 会按游标把它们全取走。
    //
    // 只在"确实参与过上一个班"时拦：刚建的工作区、还没配对过（operations/sessions 全空）
    // 是正常的加入流程，不能拦。真要换班走 `unbind`（会清空同步流水）。
    if (currentClassId && nextClassId && currentClassId !== nextClassId && store.hasBoundClassData()) {
      return {
        ok: false,
        code: 'class-rebind-blocked',
        reason: `本机还有上一个班级（${currentClassId}）的同步记录，不能直接换成别的班级。请先在「班内协同」里导出交接包并退出班级，再加入新班级。`
      }
    }
    store.bindClass(nextClassId)
    identity.name = text(name).slice(0, 64)
    identity.isMonitor = isMonitor === true
    identity.className = text(className).slice(0, 64)
    return { ok: true, identity: { ...identity } }
  }

  /**
   * 解除班级绑定：停服务、清同步状态（会话/游标/操作日志/冲突/墓碑/对端位点）。
   *
   * 只清同步层，不碰渲染层 IndexedDB 里的业务记录 —— 那是"退出班级"这个动作的
   * 既定语义（见 CadreCollab.vue 的确认文案），主进程没有能力也不应该去删业务库。
   */
  async function unbind() {
    await stop()
    store.unbindClass()
    pairCode = ''
    pairExpiresAt = 0
    pairFailures = 0
    pairLockedUntil = 0
    identity.name = ''
    identity.isMonitor = false
    identity.className = ''
    return { ok: true }
  }

  function getIdentity() {
    return { ...identity }
  }

  /** @param {string} deviceId */
  function setDeviceId(deviceId) {
    identity.deviceId = text(deviceId)
    return identity.deviceId
  }

  function getClassId() {
    return store.snapshot().classId
  }

  /** D-8 + S-2：同步流水上界——只按「所有对端都已拉走」的位点裁剪。 */
  function pruneSyncLog(maxEntries = 2000) {
    return store.pruneOperations({ peerAck: store.peerAck(), maxEntries })
  }

  function generatePairCodeNow(ttlMs = 5 * 60 * 1000) {
    pairCode = generatePairCode()
    pairExpiresAt = Date.now() + Number(ttlMs)
    return { ok: true, code: pairCode, expiresAt: new Date(pairExpiresAt).toISOString() }
  }

  /** @param {string} code */
  function consumePairCode(code) {
    // D-5：连续错 5 次锁 60 秒，防局域网枚举 6 位配对码。
    if (pairLockedUntil && Date.now() < pairLockedUntil) return false
    if (!pairCode || !code) return false
    if (Date.now() > pairExpiresAt) return false
    const a = String(code)
    const b = String(pairCode)
    if (a.length !== b.length) {
      registerPairFailure()
      return false
    }
    let diff = 0
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
    if (diff !== 0) {
      registerPairFailure()
      return false
    }
    return true
  }

  /** D-5：失败计数与锁定。 */
  function registerPairFailure() {
    pairFailures += 1
    if (pairFailures >= 5) {
      pairLockedUntil = Date.now() + 60 * 1000
      pairFailures = 0
    }
  }

  /** 中枢侧：校验配对码与班级后，为节点签发会话 token。 */
  /** @param {any} body */
  function pair(body) {
    // D-5：一个班只有一个主节点——主节点不需要「加入」，第二台自称主节点的直接拒。
    if ((body && body.isMonitor) === true) return { ok: false, reason: '班级已有主节点，请先申请接管' }
    const classId = getClassId()
    const incomingClassId = text(body && body.classId)
    if (classId && incomingClassId !== classId) return { ok: false, reason: '班级不一致，拒绝配对' }
    if (pairLockedUntil && Date.now() < pairLockedUntil) return { ok: false, reason: '配对尝试过多，请一分钟后再试' }
    if (!consumePairCode(text(body && body.pairCode))) return { ok: false, reason: '配对码错误或已过期' }
    const deviceId = text(body && body.deviceId)
    if (!deviceId) return { ok: false, reason: '缺少设备标识' }
    // C-10：加入码单次使用——配对成功即作废，同一码第二次必被拒。
    pairCode = ''
    pairExpiresAt = 0
    const token = generateToken()
    const session = createSession(
      {
        deviceId,
        classId: classId || incomingClassId,
        isMonitor: (body && body.isMonitor) === true,
        name: text(body && body.name)
      },
      token
    )
    store.putSession(session)
    return { ok: true, token, hub: { ...getIdentity(), classId: classId || incomingClassId } }
  }

  /** 中枢侧：校验每次数据请求的身份。 */
  /** @param {any} body */
  function auth(body) {
    const deviceId = text(body && body.deviceId)
    const session = store.getSession(deviceId)
    const revoked = store.listSessions()
      .filter(item => item.revokedAt)
      .map(item => item.deviceId)
    const result = authorize(
      {
        classId: text(body && body.classId),
        deviceId,
        token: text(body && body.token)
      },
      session,
      revoked
    )
    // M-8：通过身份校验的请求刷新 lastSeenAt，并顺延临近过期的会话。
    if (result && result.ok && deviceId && typeof store.touchSession === 'function') {
      store.touchSession(deviceId)
    }
    return result
  }

  /**
   * S-2 / M-9：入站操作先做身份与序号净化——来源设备只认这条连接认证过的
   * deviceId（不信对端自报），序号越界或明显回退的整条拒收并回传原因。
   * @param {any[]} operations
   * @param {string} sourceDeviceId
   */
  function sanitizeOperations(operations, sourceDeviceId) {
    const accepted = []
    /** @type {any[]} */
    const skipped = []
    const seenMax = store.maxSeenSequence(sourceDeviceId)
    for (const op of Array.isArray(operations) ? operations : []) {
      const operationId = text(op && op.operationId)
      if (!operationId) {
        skipped.push({ operationId: '', code: 'operation-invalid', message: '缺少操作标识' })
        continue
      }
      const sequence = Number(op && op.sequence) || 0
      // M-9：极大序号会让其他设备的游标跳过真实操作（游标投毒），必须拦。
      if (!Number.isFinite(sequence) || sequence <= 0 || sequence > 1_000_000) {
        skipped.push({ operationId, code: 'sequence-invalid', message: '操作序号异常，已拒绝' })
        continue
      }
      if (seenMax && sequence + 10_000 < seenMax) {
        skipped.push({ operationId, code: 'sequence-regressed', message: '操作序号回退，已拒绝' })
        continue
      }
      accepted.push({ ...op, deviceId: sourceDeviceId, sequence })
    }
    return { accepted, skipped }
  }

  /** `/push` 依赖：应用成功后进日志；不再用推送位点推进业务游标（S-2）。 */
  /** @param {any[]} operations @param {string} sourceDeviceId */
  async function applyAndAck(operations, sourceDeviceId) {
    activeSyncRequests += 1
    try {
      const { accepted, skipped: rejected } = sanitizeOperations(operations, sourceDeviceId)
      let result = /** @type {any} */ ({ ok: true, applied: 0, operationIds: [], conflicts: [] })
      if (accepted.length) {
        result = await applyOperations(accepted, sourceDeviceId)
      }
      if (result && result.ok !== false) {
        if (accepted.length) {
          store.appendOperations(accepted, sourceDeviceId)
          for (const op of accepted) store.noteSequence(sourceDeviceId, Number(op.sequence) || 0)
        }
        // 只更新「最近活跃时间」，不推进任何拉取游标。
        store.recordPeerServed(sourceDeviceId, {})
      }
      const skipped = [...(Array.isArray(result && result.skipped) ? result.skipped : []), ...rejected]
      return {
        ...(result || {}),
        skipped,
        rejected: rejected.length
      }
    } finally {
      activeSyncRequests = Math.max(0, activeSyncRequests - 1)
    }
  }

  /** A-3b-2：副节点申请成为主节点（由 /node-role/request 调用）。 */
  /** @param {any} input */
  function requestNodeRole(input) {
    return store.requestNodeRole({
      fromDeviceId: text(input && input.fromDeviceId),
      fromName: text(input && input.fromName)
    })
  }

  function listNodeRoleRequests() {
    return store.listNodeRoleRequests()
  }

  /** @param {string} deviceId */
  function nodeRoleState(deviceId) {
    return store.nodeRoleState(deviceId)
  }

  /** 原主节点确认/拒绝；确认时把申请方会话标为主节点。 */
  /** @param {string} id @param {'granted'|'rejected'} decision @param {string} [decidedBy] */
  function decideNodeRoleRequest(id, decision, decidedBy) {
    const result = store.decideNodeRoleRequest(id, decision, decidedBy || identity.deviceId)
    if (result.ok && decision === 'granted') {
      const session = store.getSession(result.request.fromDeviceId)
      if (session) store.putSession({ ...session, isMonitor: true })
    }
    return result
  }

  function serverDeps() {
    return {
      getIdentity,
      getClassId,
      getHead: () => store.getHead(),
      getActivity: () => ({ active: activeSyncRequests > 0 }),
      pair,
      authorize: auth,
      getSessionToken: (/** @type {string} */ deviceId) => {
        const session = store.getSession(deviceId)
        return session && session.token ? session.token : null
      },
      applyOperations: applyAndAck,
      operationsSince,
      operationsSincePage: store.operationsSincePage,
      // S-2：/pull 返回后由服务端记录「这个对端已经拉走到哪」，裁剪只认它。
      recordServed: (/** @type {string} */ deviceId, /** @type {Record<string, number>} */ served) =>
        store.recordPeerServed(deviceId, served),
      listAttachments: attachments.list,
      readAttachment: attachments.read,
      statAttachment: typeof attachments.stat === 'function' ? attachments.stat : undefined,
      readAttachmentChunk: typeof attachments.readChunkAsync === 'function'
        ? attachments.readChunkAsync
        : (typeof attachments.readChunk === 'function' ? attachments.readChunk : undefined),
      getBlobState: typeof attachments.getBlobState === 'function' ? attachments.getBlobState : () => null,
      writeBlobChunk: typeof attachments.writeBlobChunk === 'function'
        ? attachments.writeBlobChunk
        : async () => ({ ok: false, reason: '本端不支持附件接收' }),
      registerBlobMetadata: typeof attachments.registerBlobMetadata === 'function'
        ? attachments.registerBlobMetadata
        : () => ({ ok: false, reason: '本端不支持附件登记' }),
      getBlobTransferMode: () => blobTransferMode,
      requestNodeRole,
      nodeRoleState
    }
  }

  function start(port = 0, host = '0.0.0.0') {
    if (server) return Promise.resolve({ ok: true, address: server.address || lastAddress })
    const created = createSyncServer({
      http: options.http,
      deps: serverDeps(),
      host,
      port,
      onListening: (/** @type {any} */ address) => { running = true }
    })
    server = created
    return created.listen().then(address => {
      running = true
      lastAddress = address
      return { ok: true, address }
    }).catch(error => {
      server = null
      running = false
      return { ok: false, reason: (error && error.message) || String(error) }
    })
  }

  function stop() {
    const target = server
    server = null
    running = false
    if (!target) return Promise.resolve({ ok: true })
    return target.close().then(() => ({ ok: true }))
  }

  function status() {
    const transfer = blobTransferCapabilities(blobTransferMode)
    return {
      running,
      address: server && server.address ? server.address : lastAddress,
      blobTransferMode: transfer.mode,
      blobProtocol: transfer.blobProtocol,
      capabilities: transfer.capabilities,
      identity: getIdentity(),
      classId: getClassId(),
      head: store.getHead(),
      activity: { active: activeSyncRequests > 0 },
      hasPairCode: !!pairCode && Date.now() <= pairExpiresAt,
      sessions: store.listSessions().map(({ token, ...rest }) => rest),
      conflicts: store.listConflicts(),
      nodeRoleRequests: store.listNodeRoleRequests(),
      cursors: store.snapshot().cursors,
      // S-2 / M-8：对端拉取位点与最近活跃时间；会话过期时间一起给 UI 看。
      peers: store.snapshot().peers || {},
      peerAck: store.peerAck(),
      loadIssue: store.getLoadIssue(),
      hub: store.getHub()
    }
  }

  /** @param {string} token */
  function forgetSessionKey(token) {
    return !!(server && typeof server.forgetToken === 'function' && server.forgetToken(token))
  }

  return {
    init,
    unbind,
    getIdentity,
    setDeviceId,
    getClassId,
    generatePairCodeNow,
    pair,
    auth,
    serverDeps,
    start,
    stop,
    status,
    forgetSessionKey,
    requestNodeRole,
    listNodeRoleRequests,
    nodeRoleState,
    decideNodeRoleRequest,
    store,
    consumePairCode,
    pruneSyncLog
  }
}

module.exports = { createSyncRuntime }
