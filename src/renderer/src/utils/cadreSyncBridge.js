/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班内同步的渲染层桥（ADR-011）。只封装 `window.electronAPI.cadreSync`，
 * 非 Electron 环境一律回退到「不可用」的明确结果，不让按钮点了没反应。
 */

function api() {
  return /** @type {any} */ (window.electronAPI?.cadreSync)
}

/** @param {any} payload */
export async function cadreSyncInit(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().init(payload)
}

export async function cadreSyncStatus() {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().status()
}

/** @param {{port?:number}} [payload] */
export async function cadreSyncStart(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().start(payload || {})
}

export async function cadreSyncStop() {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().stop()
}

/**
 * 解除班级绑定并清空同步流水（"退出班级"用）。
 *
 * 与 `stop()` 的区别：stop 只是关服务，班级绑定与操作日志还在 —— 换班必须走这条，
 * 否则主进程会拒绝下一次 `init`（见 main/cadre/syncRuntime.js 的 class-rebind-blocked）。
 */
export async function cadreSyncUnbind() {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().unbind()
}

/** @param {{ttlMs?:number}} [payload] */
export async function cadreSyncGeneratePairCode(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().generatePairCode(payload || {})
}

/** @param {any} payload */
export async function cadreSyncPair(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().pair(payload)
}

/** D-1：入班前打招呼，拿中枢 classId 与身份。 @param {any} payload */
export async function cadreSyncHello(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().hello(payload)
}

/** C-7：本机局域网地址（私有网段 IPv4）。 */
export async function cadreSyncLocalAddress() {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().localAddress()
}

/** @param {any} payload */
export async function cadreSyncPush(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().push(payload)
}

/** @param {any} payload */
export async function cadreSyncPull(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().pull(payload)
}

/** A-3b-2：副节点向主节点发起接管申请。 */
/** @param {any} payload */
export async function cadreSyncRequestNodeRole(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().requestNodeRole(payload)
}

/** A-3b-2：申请方轮询申请状态。 */
/** @param {any} payload */
export async function cadreSyncNodeRoleState(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().nodeRoleState(payload)
}

/** A-3b-2：主节点查看收到的接管申请。 */
export async function cadreSyncListNodeRoleRequests() {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().listNodeRoleRequests()
}

/** A-3b-2：主节点确认/拒绝接管申请。 */
/** @param {any} payload */
export async function cadreSyncDecideNodeRole(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().decideNodeRole(payload)
}

/** @param {{deviceId:string}} payload */
export async function cadreSyncRevoke(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().revoke(payload)
}

/** @param {any[]} operations */
export async function cadreSyncSetOutbox(operations) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().setOutbox({ operations })
}

/** D-8：同步流水裁剪。 @param {{maxEntries?:number}} [payload] */
export async function cadreSyncPrune(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().prune(payload || {})
}

/** @param {any[]} manifest */
export async function cadreSyncSetAttachments(manifest) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().setAttachments({ manifest })
}

export async function cadreSyncReceivedAttachments() {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().receivedAttachments()
}

export async function cadreSyncDiagnostics() {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().diagnostics()
}

/** @param {any} payload */
export async function cadreSyncListAttachments(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().listAttachments(payload)
}

/** @param {any} payload */
export async function cadreSyncGetAttachment(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().getAttachment(payload)
}

/** @param {any} payload */
export async function cadreSyncStatAttachment(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().statAttachment(payload)
}

/** @param {any} payload */
export async function cadreSyncGetAttachmentChunk(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().getAttachmentChunk(payload)
}

/** @param {any} payload */
export async function cadreSyncDownloadBlob(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().downloadBlob(payload)
}

/** @param {any} payload */
export async function cadreSyncUploadBlob(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().uploadBlob(payload)
}

/** @param {any} payload */
export async function cadreSyncDownloadSmallBlobs(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().downloadSmallBlobs(payload)
}

/** @param {any} payload */
export async function cadreSyncUploadSmallBlobs(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().uploadSmallBlobs(payload)
}

/** @param {{remoteDeviceId:string, sequence:number}} payload */
export async function cadreSyncAdvanceCursor(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().advanceCursor(payload)
}

/** @param {{discoveryPort?:number, httpPort?:number}} [payload] */
export async function cadreSyncDiscover(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().discover(payload || {})
}

/** @param {any} payload */
export async function cadreSyncConflict(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().conflict(payload)
}

/** @param {{id:string, resolution:string}} payload */
export async function cadreSyncResolveConflict(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().resolveConflict(payload)
}

/** @param {{requestId:string, result:any}} payload */
export async function cadreSyncApplyResult(payload) {
  if (!api()) return { ok: false, reason: 'no-electron' }
  return await api().applyResult(payload)
}

/**
 * 订阅主进程推来的入站操作，返回退订函数。
 * @param {(payload:any)=>void} cb
 */
export function onCadreSyncIncoming(cb) {
  if (!api() || !api().onIncoming) return () => {}
  return api().onIncoming(cb)
}

/** @param {(payload:any)=>void} cb */
export function onCadreBlobProgress(cb) {
  if (!api() || !api().onBlobProgress) return () => {}
  return api().onBlobProgress(cb)
}

/** @param {(payload:any)=>void} cb */
export function onCadreBlobReceived(cb) {
  if (!api() || !api().onBlobReceived) return () => {}
  return api().onBlobReceived(cb)
}
