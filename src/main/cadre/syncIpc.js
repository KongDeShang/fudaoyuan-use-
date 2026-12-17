/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const { createSyncRuntime } = require('./syncRuntime')
const {
  pairWith, hello, pullFrom, pushTo, listAttachments, getAttachment, statAttachment,
  getAttachmentChunk, getBlobChunkBinary, getBlobRemoteState, uploadBlobChunk,
  downloadSmallBlobs, uploadSmallBlobs, forgetSessionKey, requestNodeRole, getNodeRoleState
} = require('./syncClient')
const { createSyncAttachmentStore } = require('./syncAttachmentStore')
const { createBlobStore } = require('./blobStore')
const { createTransferJournal } = require('./transferJournal')
const { createBlobDownloader } = require('./blobTransfer')
const { createBlobUploadStore } = require('./blobUploadStore')
const { createBlobUploader } = require('./blobUploader')
const { createTransferPool } = require('./transferScheduler')
const { normalizeOwnerRefs } = require('../../shared/syncManifest.mjs')
const dgram = require('dgram')
const os = require('os')
const { createDiscovery, DEFAULT_PORT, subnetHosts } = require('./syncDiscovery')

/**
 * 班内同步的 IPC 门面（ADR-011）。
 *
 * 分工：网络服务、配对码、会话 token、游标全在**主进程**（渲染层拿不到长期密钥）；
 * 业务数据应用与增量读取在**渲染层**（mutation 服务）——主进程通过「入站操作」
 * 推送把收到的操作交给渲染层落地，渲染层再把结果回执，HTTP 才能给对端一个诚实的 ack。
 */

const APPLY_TIMEOUT_MS = 15000
const VIRTUAL_IFACE_RE = /(vEthernet|VMware|VirtualBox|Hyper-V|Tailscale|ZeroTier|WSL|Loopback|TAP|TUN)/i

/**
 * 返回可用的私有 IPv4 地址。真实网卡优先，虚拟/VPN 地址保留为诊断候选项。
 * @param {ReturnType<typeof os.networkInterfaces>} [interfaces]
 */
function listPrivateIPv4(interfaces = os.networkInterfaces()) {
  const rows = []
  for (const [name, list] of Object.entries(interfaces)) {
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || item.internal || item.family !== 'IPv4') continue
      const address = String(item.address || '')
      if (!/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) continue
      rows.push({ name, address, virtual: VIRTUAL_IFACE_RE.test(name) })
    }
  }
  rows.sort((a, b) => Number(a.virtual) - Number(b.virtual) || a.name.localeCompare(b.name))
  return rows.map(({ name, address }) => ({ name, address }))
}

/**
 * @param {{
 *   ipcMain: any,
 *   assertTrusted: (event:any)=>void,
 *   getWindow: ()=>any,
 *   userDataDir: string,
 *   recordEvent?: (event:any)=>void
 * }} deps
 */
function registerCadreSyncIpc({ ipcMain, assertTrusted, getWindow, userDataDir, recordEvent }) {
  // B3-3：同步事件入诊断日志（尽力而为，绝不因写日志打断同步）。
  const logEvent = typeof recordEvent === 'function'
    ? (/** @type {any} */ event) => { try { recordEvent({ feature: 'cadre-sync', ...event }) } catch (_) {} }
    : () => {}
  /** 入站操作回执：requestId -> resolve/reject（渲染层 apply 完回填） */
  const pendingApplies = new Map()
  /** DM-6：演示班锁定——init 被拒后 start/pair/push/pull 全部拒绝。 */
  let demoBlocked = false
  /** 本机附件清单 + 按 sha256 读文件：供 `/attachments/*` 服务 */
  const blobStore = createBlobStore({ dir: userDataDir })
  const transferJournal = createTransferJournal({ dir: userDataDir })
  const transferPool = createTransferPool({ maxConcurrent: 6 })
  const attachmentStore = createSyncAttachmentStore({ dir: userDataDir, blobStore })
  const blobUploadStore = createBlobUploadStore({
    blobStore,
    journal: transferJournal,
    chunkSize: 2 * 1024 * 1024
  })
  function registerUploadedMetadata(/** @type {any} */ input) {
    const sha256 = String(input.sha256 || '').toLowerCase()
    if (!blobStore.has(sha256)) return { ok: false, reason: '附件尚未落档' }
    const ownerRefs = normalizeOwnerRefs(input)
    if (!ownerRefs.length) return { ok: false, reason: '附件缺少业务归属' }
    const references = []
    for (let index = 0; index < ownerRefs.length; index += 1) {
      const owner = ownerRefs[index]
      const reference = blobStore.addReference({
        fileId: ownerRefs.length === 1
          ? String(input.fileId || '')
          : `${String(input.fileId || '')}-${index + 1}`,
        sha256,
        ownerType: owner.ownerType,
        ownerId: owner.ownerId,
        name: String(input.name || ''),
        ext: String(input.ext || ''),
        bytes: Number(input.totalBytes || input.bytes) || 0
      })
      if (!reference.ok) return reference
      references.push(reference.reference)
    }
      const entry = {
        sha256,
        bytes: Number(input.totalBytes || input.bytes) || 0,
        name: String(input.name || ''),
        ext: String(input.ext || ''),
        ownerType: ownerRefs[0].ownerType,
        ownerId: ownerRefs[0].ownerId,
        ownerRefs,
        storedName: `_blobs/${String(input.sha256 || '')}`,
        storage: 'blob'
      }
      attachmentStore.upsert(entry)
      const window = getWindow()
      if (window && !window.isDestroyed()) {
        for (const reference of references) {
          window.webContents.send('cadre-sync:blob-received', {
            id: reference.fileId,
            ...entry,
            ownerType: reference.ownerType,
            ownerId: reference.ownerId,
            ownerRefs: [{ ownerType: reference.ownerType, ownerId: reference.ownerId }],
            sourceDeviceId: String(input.sourceDeviceId || '')
          })
        }
      }
    return { ok: true, references, entry }
  }

  async function writeBlobChunk(/** @type {any} */ input) {
    const result = await blobUploadStore.writeChunk(input)
    if (result.ok && result.committed) {
      const registered = registerUploadedMetadata(input)
      if (!registered.ok) return registered
    }
    return result
  }
  const attachmentService = {
    ...attachmentStore,
    getBlobState: blobUploadStore.state,
    writeBlobChunk,
    registerBlobMetadata: registerUploadedMetadata
  }

  /** @param {any[]} operations @param {string} sourceDeviceId */
  function applyViaRenderer(operations, sourceDeviceId) {
    const requestId = `sync-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingApplies.delete(requestId)
        // L-3：超时也按「暂时不可用」处理，让对端退避重试并保留 pending。
        resolve({ ok: false, code: 'renderer-not-ready', reason: '本机界面 15 秒内没有完成写入，请稍后重试' })
      }, APPLY_TIMEOUT_MS)
      pendingApplies.set(requestId, { resolve, reject, timer })
      const window = getWindow()
      if (!window || window.isDestroyed()) {
        clearTimeout(timer)
        pendingApplies.delete(requestId)
        // L-3：窗口正在关闭/重载时不能当成数据错误，回 503 让对端稍后再来。
        resolve({ ok: false, code: 'renderer-not-ready', reason: '本机界面正在启动或关闭，请稍后重试' })
        return
      }
      window.webContents.send('cadre-sync:incoming', { requestId, operations, sourceDeviceId })
    })
  }

  // D-5：会话 token、冲突快照与操作日志的落盘加密密钥（用户数据目录独立文件，
  // 缺失则生成一次；密钥不进诊断包、不进日志）。
  const crypto = require('crypto')
  const fsSync = require('fs')
  const path = require('path')
  const secretFile = path.join(userDataDir, 'cadre-sync.key')
  let secret = ''
  try { secret = fsSync.readFileSync(secretFile, 'utf8').trim() } catch (_) { /* 首次生成 */ }
  if (!/^[0-9a-f]{64}$/.test(secret)) {
    secret = crypto.randomBytes(32).toString('hex')
    try { fsSync.writeFileSync(secretFile, secret, { mode: 0o600 }) } catch (_) { /* 尽力而为 */ }
  }

  const runtime = createSyncRuntime({
    dir: userDataDir,
    deviceId: '',
    secret,
    applyOperations: (operations, sourceDeviceId) => applyViaRenderer(operations, sourceDeviceId),
    // D-2：/pull 的同步历史改由主进程 append-only 操作日志提供（不再注入 outboxCache）。
    attachments: attachmentService
  })

  /** @param {string} host @param {number} port */
  function peerAuth(host, port) {
    const classId = runtime.getClassId()
    const deviceId = runtime.getIdentity().deviceId
    // 会话以对端 deviceId 为键存 token（中枢/节点两侧同一个结构，见 syncRuntime）。
    return { host, port, classId, deviceId }
  }

  ipcMain.handle('cadre-sync:init', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    // DM-6：演示班不参与班内同步——渲染层传 isDemo，主进程拒绝并锁定。
    if ((payload && payload.isDemo) === true) {
      demoBlocked = true
      return { ok: false, reason: '演示班仅本机体验，不参与班内同步' }
    }
    const deviceId = String((payload && payload.deviceId) || '')
    if (!deviceId) return { ok: false, reason: '缺少设备标识' }
    // 运行时 deviceId 在首次 init 时固定下来。
    runtime.setDeviceId(deviceId)
    const result = runtime.init({
      classId: String((payload && payload.classId) || ''),
      name: String((payload && payload.name) || ''),
      isMonitor: (payload && payload.isMonitor) === true,
      className: String((payload && payload.className) || '')
    })
    logEvent({
      operation: 'init',
      level: result.ok === false ? 'warn' : 'info',
      message: result.ok === false
        ? `拒绝绑定：${result.reason || result.code || '未知原因'}`
        : `绑定班级 ${runtime.getClassId() || '(未绑定)'} · ${(result.identity && result.identity.name) || '未命名'}`
    })
    return { ...result, status: runtime.status() }
  })

  /**
   * 解除班级绑定（"退出班级"的落点）。
   *
   * 为什么必须有这条通道：`init` 现在会拒绝"带着上一个班的数据换班"（见
   * syncRuntime.init）。没有这个出口的话，用户一旦同步过就再也换不了班，
   * 只能恢复出厂——那就把"防混数据"做成了"防用软件"。
   *
   * 只清同步层（会话/游标/操作日志/冲突/墓碑 + 同步附件缓存），业务记录仍在渲染层
   * IndexedDB，业务附件原文件也留在 attachments/<ownerType>/<ownerId>/，
   * 与界面上的确认文案一致（CadreCollab.vue 的 leaveClass）。
   */
  ipcMain.handle('cadre-sync:unbind', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const before = runtime.getClassId() || '(未绑定)'
    const result = await runtime.unbind()
    // B-8：blob 是同步副本，不清会让下一个班按相同 ownerId 读到旧班文件。
    // 顺序很关键——先停服务、清状态，再清缓存，避免清理过程中还有入站写入。
    const blobs = blobStore.clearClassBlobs()
    attachmentStore.clearManifest()
    logEvent({
      operation: 'unbind',
      level: 'warn',
      message: `已解除班级绑定（原班级 ${before}），同步状态与 ${blobs.files} 个同步附件缓存（${blobs.bytes} 字节）已清空`
    })
    return { ...result, clearedBlobs: blobs, status: runtime.status() }
  })

  ipcMain.handle('cadre-sync:status', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { ok: true, status: runtime.status() }
  })

  // D-1：入班前打招呼——拿中枢 classId / 名字 / 是否班长，空 classId 也能连。
  ipcMain.handle('cadre-sync:hello', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const result = await hello({
      host: String((payload && payload.host) || ''),
      port: Number((payload && payload.port) || 0),
      payload: {
        deviceId: String((payload && payload.deviceId) || ''),
        classId: String((payload && payload.classId) || ''),
        protocolVersion: Number(payload && payload.protocolVersion) || 1
      }
    })
    logEvent({ operation: 'hello', level: result.ok ? 'info' : 'warn', message: result.ok ? `已连接中枢 ${(result.body && result.body.peer && result.body.peer.deviceId) || '?'}` : (result.reason || '连接失败') })
    return result
  })

  ipcMain.handle('cadre-sync:revoke', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const deviceId = String((payload && payload.deviceId) || '')
    if (!deviceId) return { ok: false, reason: '缺少设备标识' }
    const session = runtime.store.getSession(deviceId)
    const result = runtime.store.revokeSession(deviceId)
    if (result.ok && session && session.token) {
      runtime.forgetSessionKey(session.token)
      forgetSessionKey(session.token)
    }
    // M-8：返回影响范围（该设备后续请求会被以 DEVICE_REVOKED 拒绝；不会删除对方本机的业务数据）。
    const affected = result.ok ? {
      deviceId,
      deviceName: String(session && session.name || ''),
      affected: true,
      sessionRevoked: true,
      // 对方下一次 /pull /push 会收到 403/401 + code=device-revoked，之后停止重试。
      nextSyncResult: 'device-revoked',
      localDataUntouched: true,
      remainingActiveSessions: runtime.store.listSessions().filter((/** @type {any} */ item) => item && !item.revokedAt).length
    } : null
    logEvent({
      operation: 'revoke',
      level: result.ok ? 'warn' : 'info',
      message: result.ok ? `设备 ${deviceId} 已撤销（对方下一次同步将被拒绝）` : (result.reason || '撤销失败')
    })
    return affected ? { ...result, ...affected } : result
  })

  ipcMain.handle('cadre-sync:start', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    if (demoBlocked) return { ok: false, reason: '演示班仅本机体验，不参与班内同步' }
    const port = Number((payload && payload.port) || 0)
    const result = /** @type {any} */ (await runtime.start(port))
    logEvent({ operation: 'start', level: result.ok ? 'info' : 'error', message: result.ok ? `同步服务已启动 ${result.address && result.address.port}` : (result.reason || '启动失败') })
    return result
  })

  ipcMain.handle('cadre-sync:stop', async (/** @type {any} */ event) => {
    assertTrusted(event)
    return await runtime.stop()
  })

  ipcMain.handle('cadre-sync:generate-pair-code', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    return runtime.generatePairCodeNow(Number((payload && payload.ttlMs) || 5 * 60 * 1000))
  })

  ipcMain.handle('cadre-sync:pair', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const result = await pairWith({
      host,
      port,
      payload: {
        deviceId: String((payload && payload.deviceId) || ''),
        classId: String((payload && payload.classId) || ''),
        name: String((payload && payload.name) || ''),
        isMonitor: (payload && payload.isMonitor) === true,
        pairCode: String((payload && payload.pairCode) || '')
      }
    })
    if (result.ok && result.body && result.body.token && result.body.hub) {
      runtime.store.putSession({
        deviceId: String(result.body.hub.deviceId || ''),
        classId: String((payload && payload.classId) || ''),
        token: String(result.body.token),
        isMonitor: result.body.hub.isMonitor === true,
        name: String(result.body.hub.name || '')
      })
      // D-3：记住中枢地址，后续 push/pull 不再拿 IP 当设备 ID。
      runtime.store.setHub({ deviceId: String(result.body.hub.deviceId || ''), host, port })
    }
    logEvent({ operation: 'pair', level: result.ok ? 'info' : 'warn', message: result.ok ? `与 ${result.body && result.body.hub && result.body.hub.deviceId} 配对成功` : (result.reason || '配对失败') })
    return result
  })

  ipcMain.handle('cadre-sync:push', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const peerDeviceId = String((payload && payload.peerDeviceId) || '')
    const hub = runtime.store.getHub()
    // D-3：目标地址缺省时用配对时记住的中枢地址（设备 ID 优先，不拿 IP 冒充）。
    const host = String((payload && payload.host) || (hub && hub.deviceId === peerDeviceId ? hub.host : '') || '')
    const port = Number((payload && payload.port) || (hub && hub.deviceId === peerDeviceId ? hub.port : 0) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(peerDeviceId)
    if (!session || !session.token) return { ok: false, reason: '尚未与该设备配对' }
    const result = await pushTo({
      host,
      port,
      payload: {
        deviceId: peer.deviceId,
        classId: peer.classId,
        token: session.token,
        operations: Array.isArray((payload && payload.operations)) ? payload.operations : []
      }
    })
    const applied = result.ok && result.body ? result.body.applied : 0
    const conflicts = result.ok && result.body ? (result.body.conflicts || []).length : 0
    logEvent({ operation: 'push', level: result.ok ? 'info' : 'error', message: result.ok ? `推送 ${applied} 条，冲突 ${conflicts} 条` : (result.reason || '推送失败') })
    return result
  })

  ipcMain.handle('cadre-sync:pull', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const peerDeviceId = String((payload && payload.peerDeviceId) || '')
    const hub = runtime.store.getHub()
    const host = String((payload && payload.host) || (hub && hub.deviceId === peerDeviceId ? hub.host : '') || '')
    const port = Number((payload && payload.port) || (hub && hub.deviceId === peerDeviceId ? hub.port : 0) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(peerDeviceId)
    if (!session || !session.token) return { ok: false, reason: '尚未与该设备配对' }
    const result = await pullFrom({
      host,
      port,
      payload: {
        deviceId: peer.deviceId,
        classId: peer.classId,
        token: session.token,
        cursors: (payload && payload.cursors && typeof payload.cursors === 'object') ? payload.cursors : {}
      }
    })
    const count = result.ok && result.body && Array.isArray(result.body.operations) ? result.body.operations.length : 0
    logEvent({ operation: 'pull', level: result.ok ? 'info' : 'error', message: result.ok ? `拉取 ${count} 条增量` : (result.reason || '拉取失败') })
    return result
  })

  /** A-3b-2：副节点向主节点发起接管申请。 */
  ipcMain.handle('cadre-sync:request-node-role', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const peerDeviceId = String((payload && payload.peerDeviceId) || '')
    const hub = runtime.store.getHub()
    const host = String((payload && payload.host) || (hub && hub.deviceId === peerDeviceId ? hub.host : '') || '')
    const port = Number((payload && payload.port) || (hub && hub.deviceId === peerDeviceId ? hub.port : 0) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(peerDeviceId)
    if (!session || !session.token) return { ok: false, reason: '尚未与该设备配对' }
    const result = await requestNodeRole({
      host,
      port,
      payload: {
        deviceId: peer.deviceId,
        classId: peer.classId,
        token: session.token,
        name: String(runtime.getIdentity().name || '')
      }
    })
    logEvent({
      operation: 'node-role-request',
      level: result.ok ? 'info' : 'warn',
      message: result.ok ? '已发起主节点接管申请' : (result.reason || '申请失败')
    })
    return result
  })

  /** A-3b-2：申请方轮询申请状态。 */
  ipcMain.handle('cadre-sync:node-role-state', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const peerDeviceId = String((payload && payload.peerDeviceId) || '')
    const hub = runtime.store.getHub()
    const host = String((payload && payload.host) || (hub && hub.deviceId === peerDeviceId ? hub.host : '') || '')
    const port = Number((payload && payload.port) || (hub && hub.deviceId === peerDeviceId ? hub.port : 0) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(peerDeviceId)
    if (!session || !session.token) return { ok: false, reason: '尚未与该设备配对' }
    return await getNodeRoleState({
      host,
      port,
      payload: { deviceId: peer.deviceId, classId: peer.classId, token: session.token }
    })
  })

  /** A-3b-2：主节点查看收到的接管申请。 */
  ipcMain.handle('cadre-sync:node-role-requests', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { ok: true, requests: runtime.listNodeRoleRequests() }
  })

  /** A-3b-2：主节点确认/拒绝接管申请。 */
  ipcMain.handle('cadre-sync:decide-node-role', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const decision = (payload && payload.decision) === 'granted' ? 'granted' : 'rejected'
    const result = runtime.decideNodeRoleRequest(
      String((payload && payload.id) || ''),
      decision,
      runtime.getIdentity().deviceId
    )
    logEvent({
      operation: 'node-role-decide',
      level: result.ok ? 'info' : 'warn',
      message: result.ok ? `接管申请 ${result.request.status}` : (result.reason || '处理失败')
    })
    return { ...result, status: runtime.status() }
  })

  ipcMain.handle('cadre-sync:set-outbox', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    // D-2：本机待同步的 wire 操作也进 append-only 日志（幂等），/pull 据此服务给对端。
    const operations = Array.isArray((payload && payload.operations)) ? payload.operations : []
    const result = runtime.store.appendOperations(operations, runtime.getIdentity().deviceId)
    return { ok: true, count: operations.length, total: result.total }
  })

  // C-7：本机局域网地址（只认私有网段 IPv4，跳过 VPN/虚拟适配器；不含端口，端口由 status 提供）。
  ipcMain.handle('cadre-sync:local-address', (/** @type {any} */ event) => {
    assertTrusted(event)
    const addresses = listPrivateIPv4()
    return { ok: true, address: addresses[0]?.address || '', addresses }
  })

  // D-8：同步流水裁剪（按各设备游标丢弃已被全部对端追平的历史）。
  ipcMain.handle('cadre-sync:prune', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const result = runtime.pruneSyncLog(Number((payload && payload.maxEntries) || 2000))
    logEvent({ operation: 'prune', level: 'info', message: `同步流水 ${result.before} → ${result.kept}（移除 ${result.removed}）` })
    return result
  })

  ipcMain.handle('cadre-sync:set-attachments', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    return attachmentStore.setManifest((payload && payload.manifest) || [])
  })

  ipcMain.handle('cadre-sync:received-attachments', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { ok: true, entries: attachmentStore.list() }
  })

  ipcMain.handle('cadre-sync:diagnostics', (/** @type {any} */ event) => {
    assertTrusted(event)
    return {
      ok: true,
      transfers: transferJournal.list(),
      transferPool: transferPool.snapshot(),
      blobs: blobStore.auditGarbage()
    }
  })

  ipcMain.handle('cadre-sync:list-attachments', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(String((payload && payload.peerDeviceId) || ''))
    if (!session || !session.token) return { ok: false, reason: '尚未与该设备配对' }
    return await listAttachments({
      host,
      port,
      payload: {
        deviceId: peer.deviceId,
        classId: peer.classId,
        token: session.token,
        cursor: Number(payload && payload.cursor) || 0,
        limit: Number(payload && payload.limit) || 200,
        maxBytes: Number(payload && payload.maxBytes) || 256 * 1024
      }
    })
  })

  ipcMain.handle('cadre-sync:get-attachment', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(String((payload && payload.peerDeviceId) || ''))
    if (!session || !session.token) return { ok: false, reason: '尚未与该设备配对' }
    return await getAttachment({
      host,
      port,
      payload: {
        deviceId: peer.deviceId,
        classId: peer.classId,
        token: session.token,
        sha256: String((payload && payload.sha256) || '')
      }
    })
  })

  ipcMain.handle('cadre-sync:stat-attachment', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(String((payload && payload.peerDeviceId) || ''))
    if (!session || !session.token) return { ok: false, reason: '尚未与该设备配对' }
    return await statAttachment({
      host,
      port,
      payload: {
        deviceId: peer.deviceId,
        classId: peer.classId,
        token: session.token,
        sha256: String((payload && payload.sha256) || '')
      }
    })
  })

  ipcMain.handle('cadre-sync:get-attachment-chunk', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(String((payload && payload.peerDeviceId) || ''))
    if (!session || !session.token) return { ok: false, reason: '尚未与该设备配对' }
    return await getAttachmentChunk({
      host,
      port,
      payload: {
        deviceId: peer.deviceId,
        classId: peer.classId,
        token: session.token,
        sha256: String((payload && payload.sha256) || ''),
        offset: Number((payload && payload.offset) || 0),
        length: Number((payload && payload.length) || 0)
      }
    })
  })

  ipcMain.handle('cadre-sync:download-blob', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peerDeviceId = String((payload && payload.peerDeviceId) || '')
    const sha256 = String((payload && payload.sha256) || '').toLowerCase()
    const totalBytes = Number((payload && (payload.bytes ?? payload.size)) || 0)
    const ownerRefs = normalizeOwnerRefs(payload || {})
    const ownerType = ownerRefs[0]?.ownerType || ''
    const ownerId = ownerRefs[0]?.ownerId || ''
    const name = String((payload && payload.name) || '')
    const fileId = String((payload && payload.fileId) || `att-sync-${sha256.slice(0, 12)}`)
    const session = runtime.store.getSession(peerDeviceId)
    if (!host || !port || !peerDeviceId || !session || !session.token) {
      return { ok: false, reason: '尚未与该设备配对' }
    }
    if (!ownerType || !ownerId) return { ok: false, reason: '附件缺少业务归属' }

    const downloader = createBlobDownloader({
      blobStore,
      journal: transferJournal,
      chunkSize: totalBytes >= 16 * 1024 * 1024 ? 4 * 1024 * 1024 : 2 * 1024 * 1024,
      concurrency: 4,
      onProgress: (progress) => {
        const window = getWindow()
        if (window && !window.isDestroyed()) {
          window.webContents.send('cadre-sync:blob-progress', {
            ...progress,
            direction: 'download',
            name,
            ownerType,
            ownerId
          })
        }
      },
      fetchChunk: async (sha, offset, length) => transferPool.run(async () => {
        const binary = await getBlobChunkBinary({
          host,
          port,
          deviceId: runtime.getIdentity().deviceId,
          classId: runtime.getClassId() || '',
          token: session.token,
          sha256: sha,
          offset,
          length,
          totalBytes,
          timeoutMs: 30000
        })
        if (binary.ok) return binary
        if (binary.status !== 404) return binary
        const legacy = await getAttachmentChunk({
          host,
          port,
          payload: {
            deviceId: runtime.getIdentity().deviceId,
            classId: runtime.getClassId() || '',
            token: session.token,
            sha256: sha,
            offset,
            length
          }
        })
        if (!legacy.ok || !legacy.body || !legacy.body.data) {
          return { ok: false, reason: legacy.reason || legacy.body?.reason || '附件分块读取失败' }
        }
        return {
          ok: true,
          data: Buffer.from(String(legacy.body.data), 'base64'),
          offset: Number(legacy.body.offset),
          bytes: Number(legacy.body.bytes),
          total: Number(legacy.body.total)
        }
      })
    })
    const downloaded = await downloader.download({ sha256, totalBytes, sourceDeviceId: peerDeviceId })
    if (!downloaded.ok) {
      logEvent({ operation: 'blob-download', level: 'error', message: downloaded.reason || downloaded.errorCode || '附件下载失败' })
      return downloaded
    }
    const references = []
    for (let index = 0; index < ownerRefs.length; index += 1) {
      const owner = ownerRefs[index]
      const referenced = blobStore.addReference({
        fileId: ownerRefs.length === 1 ? fileId : `${fileId}-${index + 1}`,
        sha256,
        ownerType: owner.ownerType,
        ownerId: owner.ownerId,
        name,
        ext: String((payload && payload.ext) || ''),
        bytes: totalBytes
      })
      if (!referenced.ok) return { ok: false, reason: referenced.reason || '附件引用写入失败' }
      references.push(referenced.reference)
    }
    logEvent({ operation: 'blob-download', level: 'info', message: `附件已落档 ${sha256.slice(0, 12)} · ${totalBytes} 字节` })
    return {
      ok: true,
      id: references[0]?.fileId || fileId,
      sha256,
      storedName: `_blobs/${sha256}`,
      name,
      ext: String(references[0]?.ext || ''),
      bytes: totalBytes,
      references,
      deduplicated: downloaded.deduplicated === true
    }
  })

  ipcMain.handle('cadre-sync:upload-blob', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peerDeviceId = String((payload && payload.peerDeviceId) || '')
    const sha256 = String((payload && payload.sha256) || '').toLowerCase()
    const totalBytes = Number((payload && (payload.bytes ?? payload.size)) || 0)
    const fileId = String((payload && payload.fileId) || '')
    const ownerRefs = normalizeOwnerRefs(payload || {})
    const ownerType = ownerRefs[0]?.ownerType || ''
    const ownerId = ownerRefs[0]?.ownerId || ''
    const name = String((payload && payload.name) || '')
    const ext = String((payload && payload.ext) || '')
    const session = runtime.store.getSession(peerDeviceId)
    if (!host || !port || !peerDeviceId || !session || !session.token) {
      return { ok: false, reason: '尚未与该设备配对' }
    }
    if (!fileId || !ownerType || !ownerId || !name) return { ok: false, reason: '附件元数据不完整' }
    const uploadChunkSize = totalBytes >= 16 * 1024 * 1024 ? 4 * 1024 * 1024 : 2 * 1024 * 1024
    const uploader = createBlobUploader({
      chunkSize: uploadChunkSize,
      concurrency: 4,
      readChunk: (sha, offset, length) => {
        const blob = blobStore.readChunk(sha, offset, length)
        return blob.ok ? blob : attachmentStore.readChunk(sha, offset, length)
      },
      getRemoteState: (sha, total) => getBlobRemoteState({
        host,
        port,
        deviceId: runtime.getIdentity().deviceId,
        classId: runtime.getClassId() || '',
        token: session.token,
        sha256: sha,
        totalBytes: total,
        chunkSize: uploadChunkSize,
        fileId,
        ownerType,
        ownerId,
        ownerRefs,
        name,
        ext,
        timeoutMs: 15000
      }),
      putChunk: (input) => transferPool.run(() => uploadBlobChunk({
        host,
        port,
        deviceId: runtime.getIdentity().deviceId,
        classId: runtime.getClassId() || '',
        token: session.token,
        sha256,
        totalBytes,
        chunkSize: Number(input.chunkSize) || uploadChunkSize,
        offset: input.offset,
        data: input.data,
        fileId,
        ownerType,
        ownerId,
        ownerRefs,
        name,
        ext,
        timeoutMs: 30000
      })),
      onProgress: (progress) => {
        const window = getWindow()
        if (window && !window.isDestroyed()) {
          window.webContents.send('cadre-sync:blob-progress', {
            ...progress,
            direction: 'upload',
            name,
            ownerType,
            ownerId,
            ownerRefs
          })
        }
      }
    })
    const uploaded = await uploader.upload({ sha256, totalBytes, sourceDeviceId: runtime.getIdentity().deviceId })
    logEvent({
      operation: 'blob-upload',
      level: uploaded.ok ? 'info' : 'error',
      message: uploaded.ok
        ? `附件已上传 ${sha256.slice(0, 12)} · ${uploaded.uploaded || 0} 块`
        : (uploaded.reason || '附件上传失败')
    })
    return uploaded
  })

  ipcMain.handle('cadre-sync:download-small-blobs', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peerDeviceId = String((payload && payload.peerDeviceId) || '')
    const session = runtime.store.getSession(peerDeviceId)
    if (!host || !port || !peerDeviceId || !session || !session.token) {
      return { ok: false, reason: '尚未与该设备配对' }
    }
    const items = (Array.isArray(payload?.items) ? payload.items : []).slice(0, 200).map((/** @type {any} */ item) => ({
      sha256: String(item?.sha256 || '').toLowerCase(),
      name: String(item?.name || ''),
      ext: String(item?.ext || ''),
      ownerType: String(item?.ownerType || ''),
      ownerId: String(item?.ownerId || ''),
      ownerRefs: normalizeOwnerRefs(item)
    }))
    const remote = await downloadSmallBlobs({
      host,
      port,
      payload: {
        deviceId: runtime.getIdentity().deviceId,
        classId: runtime.getClassId() || '',
        token: session.token,
        items
      }
    })
    if (!remote.ok || !remote.body) return { ok: false, reason: remote.reason || remote.body?.reason || '小附件批量读取失败' }
    const files = []
    for (const file of Array.isArray(remote.body.files) ? remote.body.files : []) {
      const sha256 = String(file.sha256 || '').toLowerCase()
      const data = Buffer.from(String(file.data || ''), 'base64')
      const committed = blobStore.commitBuffer(sha256, data)
      if (!committed.ok) {
        files.push({ sha256, ok: false, reason: committed.reason })
        continue
      }
      const ownerRefs = normalizeOwnerRefs(file)
      const references = []
      for (let index = 0; index < ownerRefs.length; index += 1) {
        const owner = ownerRefs[index]
        const reference = blobStore.addReference({
          fileId: String(file.fileId || `att-sync-${sha256.slice(0, 12)}-${index + 1}`),
          sha256,
          ownerType: owner.ownerType,
          ownerId: owner.ownerId,
          name: String(file.name || ''),
          ext: String(file.ext || ''),
          bytes: data.length
        })
        if (reference.ok) references.push(reference.reference)
      }
      attachmentStore.upsert({
        sha256,
        bytes: data.length,
        name: String(file.name || ''),
        ext: String(file.ext || ''),
        ownerType: ownerRefs[0]?.ownerType || '',
        ownerId: ownerRefs[0]?.ownerId || '',
        ownerRefs,
        storedName: `_blobs/${sha256}`,
        storage: 'blob'
      })
      files.push({
        sha256,
        ok: references.length > 0,
        storedName: `_blobs/${sha256}`,
        name: String(file.name || ''),
        ext: String(file.ext || ''),
        bytes: data.length,
        references
      })
    }
    return {
      ok: true,
      files,
      failed: Array.isArray(remote.body.failed) ? remote.body.failed : []
    }
  })

  ipcMain.handle('cadre-sync:upload-small-blobs', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peerDeviceId = String((payload && payload.peerDeviceId) || '')
    const session = runtime.store.getSession(peerDeviceId)
    if (!host || !port || !peerDeviceId || !session || !session.token) {
      return { ok: false, reason: '尚未与该设备配对' }
    }
    const items = []
    for (const item of (Array.isArray(payload?.items) ? payload.items : []).slice(0, 200)) {
      const sha256 = String(item?.sha256 || '').toLowerCase()
      const source = blobStore.read(sha256)
      const local = /** @type {any} */ (source.ok ? source : attachmentStore.read(sha256))
      if (!local.ok || !local.data) continue
      const data = Buffer.isBuffer(local.data) ? local.data : Buffer.from(String(local.data), 'base64')
      if (!data.length || data.length > 256 * 1024) continue
      const ownerRefs = normalizeOwnerRefs(item)
      items.push({
        sha256,
        bytes: data.length,
        data: data.toString('base64'),
        fileId: String(item?.fileId || item?.id || ''),
        ownerType: ownerRefs[0]?.ownerType || '',
        ownerId: ownerRefs[0]?.ownerId || '',
        ownerRefs,
        name: String(item?.name || ''),
        ext: String(item?.ext || '')
      })
    }
    const remote = await uploadSmallBlobs({
      host,
      port,
      payload: {
        deviceId: runtime.getIdentity().deviceId,
        classId: runtime.getClassId() || '',
        token: session.token,
        items
      }
    })
    if (!remote.ok || !remote.body) return { ok: false, reason: remote.reason || remote.body?.reason || '小附件批量上传失败' }
    return {
      ok: true,
      uploaded: Array.isArray(remote.body.uploaded) ? remote.body.uploaded : [],
      failed: Array.isArray(remote.body.failed) ? remote.body.failed : []
    }
  })

  ipcMain.handle('cadre-sync:advance-cursor', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const deviceId = String((payload && payload.remoteDeviceId) || '')
    const sequence = Number((payload && payload.sequence) || 0)
    if (!deviceId || sequence <= 0) return { ok: false, reason: '缺少设备或游标' }
    const result = runtime.store.advanceCursor(deviceId, sequence)
    return { ok: true, ...result }
  })

  ipcMain.handle('cadre-sync:discover', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const discoveryPort = Number((payload && payload.discoveryPort) || DEFAULT_PORT)
    // D-3：发现广播带真实 HTTP 端口（缺省时取本机已 listen 的地址，不再写死 41234 冒充）。
    const httpPort = Number((payload && payload.httpPort) || (runtime.status().address && runtime.status().address.port) || 0)
    const classId = runtime.getClassId()
    if (!classId) return { ok: false, reason: '尚未绑定班级工作区' }
    const socket = dgram.createSocket('udp4')
    const peers = /** @type {any[]} */ ([])
    const errors = /** @type {string[]} */ ([])
    const discovery = createDiscovery({
      socket,
      classId,
      port: discoveryPort,
      identity: { ...runtime.getIdentity(), port: httpPort },
      onError: (error) => {
        const message = (error && error.message) || String(error)
        if (message && !errors.includes(message)) errors.push(message)
      }
    })
    discovery.onPeer((/** @type {any} */ peer, /** @type {any} */ rinfo) => {
      if (!peers.some(item => item.deviceId === peer.deviceId)) {
        peers.push({ ...peer, address: rinfo && rinfo.address ? rinfo.address : '' })
      }
    })
    try {
      await discovery.start()
      // 发现窗口：监听成功后再广播，避免 UDP socket 尚未 bind 的静默失败。
      discovery.announce()
      await new Promise((/** @type {(r:any)=>void} */ resolve) => setTimeout(resolve, 2500))
      if (!peers.length) {
        const hosts = [...new Set(listPrivateIPv4().flatMap((item) => subnetHosts(item.address)))]
        let cursor = 0
        const workers = Array.from({ length: Math.min(32, hosts.length) }, async () => {
          while (cursor < hosts.length) {
            const host = hosts[cursor]
            cursor += 1
            const probed = await hello({
              host,
              port: DEFAULT_PORT,
              timeoutMs: 450,
              payload: { deviceId: runtime.getIdentity().deviceId, classId }
            })
            if (!probed.ok || !probed.body || probed.body.classId !== classId) continue
            const peer = probed.body.peer || {}
            if (!peer.deviceId || peer.deviceId === runtime.getIdentity().deviceId) continue
            if (peers.some((item) => item.deviceId === peer.deviceId)) continue
            peers.push({
              deviceId: String(peer.deviceId),
              classId,
              name: String(peer.name || ''),
              isMonitor: peer.isMonitor === true,
              port: DEFAULT_PORT,
              address: host,
              via: 'http-scan'
            })
          }
        })
        await Promise.all(workers)
      }
      return { ok: true, peers, errors }
    } catch (error) {
      return { ok: false, reason: (error && error.message) || String(error), peers: [], errors }
    } finally {
      discovery.stop()
    }
  })

  ipcMain.handle('cadre-sync:conflict', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    return runtime.store.enqueueConflict({
      collection: String((payload && payload.collection) || ''),
      recordId: String((payload && payload.recordId) || ''),
      field: (payload && payload.field) || undefined,
      local: (payload && payload.local) || null,
      remote: (payload && payload.remote) || null,
      base: (payload && payload.base) || null,
      peerDeviceId: String((payload && payload.peerDeviceId) || '')
    })
  })

  ipcMain.handle('cadre-sync:resolve-conflict', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    return runtime.store.resolveConflict(
      String((payload && payload.id) || ''),
      /** @type {'local'|'remote'|'merge'} */ (String((payload && payload.resolution) || ''))
    )
  })

  ipcMain.handle('cadre-sync:apply-result', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const requestId = String((payload && payload.requestId) || '')
    const pending = pendingApplies.get(requestId)
    if (!pending) return { ok: false, reason: '未知的同步回执' }
    clearTimeout(pending.timer)
    pendingApplies.delete(requestId)
    pending.resolve(payload && payload.result)
    return { ok: true }
  })

  // D-3：退出应用时关闭同步服务（主进程持有网络与密钥，必须由主进程收口）。
  return { runtime, stop: () => runtime.stop() }
}

module.exports = { registerCadreSyncIpc, listPrivateIPv4 }
