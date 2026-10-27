/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const { createSyncRuntime } = require('./syncRuntime')
const { pairWith, pullFrom, pushTo, listAttachments, getAttachment, statAttachment, getAttachmentChunk } = require('./syncClient')
const { createSyncAttachmentStore } = require('./syncAttachmentStore')
const dgram = require('dgram')
const { createDiscovery, DEFAULT_PORT } = require('./syncDiscovery')

/**
 * 班内同步的 IPC 门面（ADR-011）。
 *
 * 分工：网络服务、配对码、会话 token、游标全在**主进程**（渲染层拿不到长期密钥）；
 * 业务数据应用与增量读取在**渲染层**（mutation 服务）——主进程通过「入站操作」
 * 推送把收到的操作交给渲染层落地，渲染层再把结果回执，HTTP 才能给对端一个诚实的 ack。
 */

const APPLY_TIMEOUT_MS = 15000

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
  /** 本机 wire 操作缓存：供 `/pull` 服务增量（渲染层 set-outbox 时刷新） */
  let outboxCache = /** @type {any[]} */ ([])
  /** 本机附件清单 + 按 sha256 读文件：供 `/attachments/*` 服务 */
  const attachmentStore = createSyncAttachmentStore({ dir: userDataDir })

  /** @param {any[]} operations @param {string} sourceDeviceId */
  function applyViaRenderer(operations, sourceDeviceId) {
    const requestId = `sync-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingApplies.delete(requestId)
        reject(new Error('渲染层应用同步操作超时'))
      }, APPLY_TIMEOUT_MS)
      pendingApplies.set(requestId, { resolve, reject, timer })
      const window = getWindow()
      if (!window || window.isDestroyed()) {
        clearTimeout(timer)
        pendingApplies.delete(requestId)
        reject(new Error('没有可用的渲染窗口'))
        return
      }
      window.webContents.send('cadre-sync:incoming', { requestId, operations, sourceDeviceId })
    })
  }

  const runtime = createSyncRuntime({
    dir: userDataDir,
    deviceId: '',
    applyOperations: (operations, sourceDeviceId) => applyViaRenderer(operations, sourceDeviceId),
    operationsSince: async (cursors) => outboxCache.filter(op =>
      Number(op && op.sequence) > Number((cursors && cursors[op.deviceId]) || 0)),
    attachments: attachmentStore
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
    const deviceId = String((payload && payload.deviceId) || '')
    if (!deviceId) return { ok: false, reason: '缺少设备标识' }
    // 运行时 deviceId 在首次 init 时固定下来。
    runtime.setDeviceId(deviceId)
    const result = runtime.init({
      classId: String((payload && payload.classId) || ''),
      name: String((payload && payload.name) || ''),
      isMonitor: (payload && payload.isMonitor) === true
    })
    logEvent({ operation: 'init', level: 'info', message: `绑定班级 ${runtime.getClassId() || '(未绑定)'} · ${(result.identity && result.identity.name) || '未命名'}` })
    return { ...result, status: runtime.status() }
  })

  ipcMain.handle('cadre-sync:status', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { ok: true, status: runtime.status() }
  })

  ipcMain.handle('cadre-sync:revoke', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const deviceId = String((payload && payload.deviceId) || '')
    if (!deviceId) return { ok: false, reason: '缺少设备标识' }
    const result = runtime.store.revokeSession(deviceId)
    logEvent({ operation: 'revoke', level: result.ok ? 'warn' : 'info', message: result.ok ? `设备 ${deviceId} 已撤销` : (result.reason || '撤销失败') })
    return result
  })

  ipcMain.handle('cadre-sync:start', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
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
    }
    logEvent({ operation: 'pair', level: result.ok ? 'info' : 'warn', message: result.ok ? `与 ${result.body && result.body.hub && result.body.hub.deviceId} 配对成功` : (result.reason || '配对失败') })
    return result
  })

  ipcMain.handle('cadre-sync:push', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(String((payload && payload.peerDeviceId) || ''))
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
    const host = String((payload && payload.host) || '')
    const port = Number((payload && payload.port) || 0)
    const peer = peerAuth(host, port)
    const session = runtime.store.getSession(String((payload && payload.peerDeviceId) || ''))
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

  ipcMain.handle('cadre-sync:set-outbox', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    outboxCache = Array.isArray((payload && payload.operations)) ? payload.operations : []
    return { ok: true, count: outboxCache.length }
  })

  ipcMain.handle('cadre-sync:set-attachments', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    return attachmentStore.setManifest((payload && payload.manifest) || [])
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
      payload: { deviceId: peer.deviceId, classId: peer.classId, token: session.token }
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
    const httpPort = Number((payload && payload.httpPort) || 0)
    const classId = runtime.getClassId()
    if (!classId) return { ok: false, reason: '尚未绑定班级工作区' }
    const socket = dgram.createSocket('udp4')
    const peers = /** @type {any[]} */ ([])
    const discovery = createDiscovery({
      socket,
      classId,
      port: discoveryPort,
      identity: { ...runtime.getIdentity(), port: httpPort }
    })
    discovery.onPeer((/** @type {any} */ peer, /** @type {any} */ rinfo) => {
      if (!peers.some(item => item.deviceId === peer.deviceId)) {
        peers.push({ ...peer, address: rinfo && rinfo.address ? rinfo.address : '' })
      }
    })
    await new Promise((/** @type {(r:any)=>void} */ resolve) => {
      discovery.start()
      // 发现窗口：先广播自己，再收一会儿；局域网小，2.5s 足够且不打扰。
      discovery.announce()
      setTimeout(() => {
        discovery.stop()
        resolve(null)
      }, 2500)
    })
    return { ok: true, peers }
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

  return { runtime }
}

module.exports = { registerCadreSyncIpc }
