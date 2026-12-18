/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 一轮完整班内同步：拉记录 → 应用 → 推本机变更 → 附件双向同步。
 * 协作页、后台轮询和后续统一安装包都调用这一份，避免每个入口复制同步语义。
 */

import {
  applyIncomingOperations, buildWireOperationsDetailed, detectLocalConflicts, maxSequenceByDevice
} from './cadreSync'
import { attachmentTransferPlan } from './attachmentSync'
import { manifestOf, primaryOwner } from './syncAttachments'
import {
  cadreSyncAdvanceCursor, cadreSyncConflict, cadreSyncDownloadBlob, cadreSyncListAttachments,
  cadreSyncDownloadSmallBlobs, cadreSyncPrune, cadreSyncPull, cadreSyncPush,
  cadreSyncHello, cadreSyncResolveConflict, cadreSyncSetAttachments, cadreSyncSetOutbox, cadreSyncStatus,
  cadreSyncUploadBlob, cadreSyncUploadSmallBlobs
} from '../../utils/cadreSyncBridge'

export const DEFAULT_CADRE_SYNC_PORT = 41234

const defaultDeps = {
  status: cadreSyncStatus,
  hello: cadreSyncHello,
  setAttachments: cadreSyncSetAttachments,
  pull: cadreSyncPull,
  push: cadreSyncPush,
  setOutbox: cadreSyncSetOutbox,
  prune: cadreSyncPrune,
  conflict: cadreSyncConflict,
  resolveConflict: cadreSyncResolveConflict,
  advanceCursor: cadreSyncAdvanceCursor,
  listAttachments: cadreSyncListAttachments,
  downloadBlob: cadreSyncDownloadBlob,
  uploadBlob: cadreSyncUploadBlob,
  downloadSmallBlobs: cadreSyncDownloadSmallBlobs,
  uploadSmallBlobs: cadreSyncUploadSmallBlobs
}

const SMALL_BLOB_BYTES = 256 * 1024
const SMALL_BLOB_BATCH = 100

/** @param {string} type @param {string} sha256 */
export function transferTaskKey(type, sha256) {
  return `${type}:${String(sha256 || '').toLowerCase()}`
}

/**
 * 拉取到的记录仍先经过冲突检测，再走统一 mutation。
 * @param {{store:any,operations:any[],sourceDeviceId:string,isMonitor:boolean,deps?:any}} input
 */
export async function receiveIncomingOperations({ store, operations, sourceDeviceId, isMonitor, deps = defaultDeps }) {
  const { toApply, conflicts } = detectLocalConflicts(store, operations, sourceDeviceId)
  // S-6：主节点不再「替用户决定」把冲突裁成本机 —— 那只等于静默丢弃对方修改。
  // 冲突一律留在台账里等人工处理，并在返回结果里带出去，让界面说得清。
  for (const conflict of conflicts) {
    await deps.conflict(conflict)
  }
  void isMonitor
  const applied = await applyIncomingOperations(store, toApply, sourceDeviceId)
  if (applied.ok) {
    // P0-2：冲突已入台账（两端值都在账里），这些操作同样视为"已消费"——
    // 游标要把 toApply 与 conflicts 一起推进，否则对端每轮 pull 都会重发同一批。
    const byDevice = maxSequenceByDevice([...toApply, ...conflicts])
    for (const [deviceId, sequence] of Object.entries(byDevice)) {
      await deps.advanceCursor({ remoteDeviceId: deviceId, sequence })
    }
    // S-3：被跳过的入站操作进「未能同步」清单，不再静默吞掉。
    if (Array.isArray(applied.skipped) && applied.skipped.length) {
      store.mutations?.recordDeadLetters?.(applied.skipped, { direction: 'pull' })
    }
    await deps.prune({})
  }
  return { ...applied, conflicts }
}

/** @param {any} target @param {any} deps */
async function listRemoteAttachments(target, deps) {
  const entries = []
  let cursor = 0
  for (let page = 0; page < 100; page += 1) {
    const listed = await deps.listAttachments({
      host: target.host,
      port: target.port,
      peerDeviceId: target.deviceId,
      cursor,
      limit: 200,
      maxBytes: 256 * 1024
    })
    if (!listed.ok || !listed.body) {
      return { ok: false, reason: listed.reason || listed.body?.reason || '远端附件清单读取失败' }
    }
    const pageEntries = Array.isArray(listed.body.entries)
      ? listed.body.entries
      : (Array.isArray(listed.body.manifest) ? listed.body.manifest : [])
    entries.push(...pageEntries)
    if (listed.body.nextCursor == null) break
    cursor = Number(listed.body.nextCursor)
  }
  return { ok: true, entries }
}

/** @param {{store:any,target:any,entry:any,blob:any}} input */
async function applyDownloadedAttachment({ store, target, entry, blob }) {
  const sha256 = String(entry.sha256 || '').toLowerCase()
  const primary = primaryOwner(entry)
  const attachmentId = `att-sync-${sha256.slice(0, 12)}`
  const references = Array.isArray(blob.references) && blob.references.length
    ? blob.references
    : [{ fileId: blob.id || attachmentId, ownerType: primary.ownerType, ownerId: primary.ownerId }]
  const operations = references.map((/** @type {any} */ reference, /** @type {number} */ refIndex) => {
    const record = {
      id: String(reference.fileId),
      ownerType: String(reference.ownerType),
      ownerId: String(reference.ownerId),
      name: String(entry.name || blob.name || ''),
      storedName: String(blob.storedName || `_blobs/${sha256}`),
      sha256,
      bytes: Number(blob.bytes) || Number(entry.bytes) || Number(entry.size) || 0,
      ext: String(blob.ext || entry.ext || entry.meta?.ext || ''),
      source: 'sync'
    }
    return {
      collection: 'attachments',
      action: 'create',
      recordId: record.id,
      operationId: `att-${sha256}-${record.ownerType}-${record.ownerId}-${refIndex}`,
      record,
      revision: 1,
      deviceId: target.deviceId
    }
  })
  const applied = await store.mutations?.applyBatch?.(
    operations,
    { reason: '附件同步', notifyAudit: false }
  )
  return {
    ok: !(applied && applied.ok === false),
    bytes: Number(blob.bytes) || Number(entry.bytes) || Number(entry.size) || 0,
    reason: applied?.reason || ''
  }
}

/**
 * @param {{
 *   store:any,target:any,deps:any,
 *   onAttachmentQueue?:(files:any[])=>void,
 *   onAttachmentTask?:(task:any)=>void,
 *   onAttachmentDone?:(result:any)=>void
 * }} input
 */
export async function syncCadreAttachments({
  store, target, deps = defaultDeps,
  onAttachmentQueue, onAttachmentTask, onAttachmentDone
}) {
  const listed = await listRemoteAttachments(target, deps)
  if (!listed.ok) return { ok: false, reason: listed.reason, downloaded: 0, uploaded: 0, failed: 0 }
  const plan = attachmentTransferPlan(store.attachments || [], listed.entries || [])
  /** @type {any[]} */
  const tasks = [
    ...plan.downloads.map((entry) => ({ type: 'download', entry })),
    ...plan.uploads.map((item) => ({ type: 'upload', item }))
  ]
  if (!tasks.length) return { ok: true, downloaded: 0, uploaded: 0, failed: 0 }
  const files = tasks.map((task) => {
    const entry = task.type === 'download' ? task.entry : task.item
    return {
      key: transferTaskKey(task.type, entry.sha256),
      bytes: Math.max(0, Number(entry.bytes ?? entry.size) || 0)
    }
  })
  const filesByKey = new Map(files.map((file) => [file.key, file]))
  onAttachmentQueue?.(files)

  let downloaded = 0
  let uploaded = 0
  let failed = 0
  let pending = [...tasks]

  /** @param {any[]} batch @param {any} result */
  async function applySmallDownloadBatch(batch, result) {
    const filesBySha = new Map((result.files || []).map((/** @type {any} */ file) => [String(file.sha256 || '').toLowerCase(), file]))
    for (const task of batch) {
      const entry = task.entry
      const key = transferTaskKey('download', entry.sha256)
      const file = filesBySha.get(String(entry.sha256 || '').toLowerCase())
      if (!file?.ok) {
        pending.push(task)
        continue
      }
      const applied = await applyDownloadedAttachment({ store, target, entry, blob: file })
      if (applied.ok) downloaded += 1
      else failed += 1
      onAttachmentDone?.({
        key,
        type: 'download',
        ok: applied.ok,
        bytes: applied.ok ? applied.bytes : 0
      })
    }
  }

  if (typeof deps.downloadSmallBlobs === 'function') {
    const smallDownloads = pending.filter((task) => {
      if (task.type !== 'download') return false
      const bytes = Number(task.entry.bytes ?? task.entry.size) || 0
      return bytes > 0 && bytes <= SMALL_BLOB_BYTES
    })
    if (smallDownloads.length >= 2) {
      const selected = new Set(smallDownloads)
      pending = pending.filter((task) => !selected.has(task))
      for (let start = 0; start < smallDownloads.length; start += SMALL_BLOB_BATCH) {
        const batch = smallDownloads.slice(start, start + SMALL_BLOB_BATCH)
        for (const task of batch) {
          onAttachmentTask?.({ ...task, key: transferTaskKey('download', task.entry.sha256) })
        }
        const result = await deps.downloadSmallBlobs({
          host: target.host,
          port: target.port,
          peerDeviceId: target.deviceId,
          items: batch.map(({ entry }) => ({
            sha256: String(entry.sha256 || ''),
            bytes: Number(entry.bytes ?? entry.size) || 0,
            name: String(entry.name || ''),
            ext: String(entry.ext || entry.meta?.ext || ''),
            ownerType: String(entry.ownerType || primaryOwner(entry).ownerType || ''),
            ownerId: String(entry.ownerId || primaryOwner(entry).ownerId || ''),
            ownerRefs: Array.isArray(entry.ownerRefs) ? entry.ownerRefs : [primaryOwner(entry)]
          }))
        })
        if (result.ok) await applySmallDownloadBatch(batch, result)
        else pending.push(...batch)
      }
    }
  }

  if (typeof deps.uploadSmallBlobs === 'function') {
    const smallUploads = pending.filter((task) => {
      if (task.type !== 'upload') return false
      const bytes = Number(task.item.bytes) || 0
      return bytes > 0 && bytes <= SMALL_BLOB_BYTES
    })
    if (smallUploads.length >= 2) {
      const selected = new Set(smallUploads)
      pending = pending.filter((task) => !selected.has(task))
      for (let start = 0; start < smallUploads.length; start += SMALL_BLOB_BATCH) {
        const batch = smallUploads.slice(start, start + SMALL_BLOB_BATCH)
        for (const task of batch) {
          onAttachmentTask?.({ ...task, key: transferTaskKey('upload', task.item.sha256) })
        }
        const result = await deps.uploadSmallBlobs({
          host: target.host,
          port: target.port,
          peerDeviceId: target.deviceId,
          items: batch.map(({ item }) => ({
            sha256: String(item.sha256 || ''),
            bytes: Number(item.bytes) || 0,
            fileId: String(item.id || ''),
            ownerType: String(item.ownerType || primaryOwner(item).ownerType || ''),
            ownerId: String(item.ownerId || primaryOwner(item).ownerId || ''),
            ownerRefs: Array.isArray(item.ownerRefs) ? item.ownerRefs : [primaryOwner(item)],
            name: String(item.name || ''),
            ext: String(item.ext || '')
          }))
        })
        if (!result.ok) {
          pending.push(...batch)
          continue
        }
        const completed = new Set(
          (result.uploaded || []).map((/** @type {any} */ item) => String(item.sha256 || '').toLowerCase())
        )
        const failedShas = new Set(
          (result.failed || []).map((/** @type {any} */ item) => String(item.sha256 || '').toLowerCase())
        )
        for (const task of batch) {
          const sha256 = String(task.item.sha256 || '').toLowerCase()
          if (completed.has(sha256)) {
            uploaded += 1
            onAttachmentDone?.({
              key: transferTaskKey('upload', sha256),
              type: 'upload',
              ok: true,
              bytes: Number(task.item.bytes) || 0
            })
          } else if (failedShas.has(sha256)) {
            pending.push(task)
          } else {
            pending.push(task)
          }
        }
      }
    }
  }

  let cursor = 0
  const workers = Array.from({ length: Math.min(4, pending.length) }, async () => {
    while (cursor < pending.length) {
      const index = cursor
      cursor += 1
      const task = pending[index]
      const key = transferTaskKey(task.type, task.type === 'download' ? task.entry.sha256 : task.item.sha256)
      const taskBytes = Number(filesByKey.get(key)?.bytes) || 0
      onAttachmentTask?.({ ...task, key })
      if (task.type === 'download') {
        const entry = task.entry
        const owner = primaryOwner(entry)
        const attachmentId = `att-sync-${String(entry.sha256).slice(0, 12)}`
        const downloadedBlob = await deps.downloadBlob({
          host: target.host,
          port: target.port,
          peerDeviceId: target.deviceId,
          sha256: String(entry.sha256),
          bytes: Number(entry.bytes ?? entry.size) || 0,
          fileId: attachmentId,
          ownerType: owner.ownerType,
          ownerId: owner.ownerId,
          ownerRefs: Array.isArray(entry.ownerRefs) ? entry.ownerRefs : [owner],
          name: String(entry.name || ''),
          ext: String(entry.ext || entry.meta?.ext || '')
        })
        if (downloadedBlob.ok) {
          const applied = await applyDownloadedAttachment({
            store,
            target,
            entry,
            blob: downloadedBlob
          })
          if (!applied.ok) failed += 1
          else downloaded += 1
          onAttachmentDone?.({
            key,
            type: 'download',
            ok: applied.ok,
            bytes: applied.ok ? applied.bytes : 0
          })
        } else {
          failed += 1
          onAttachmentDone?.({ key, type: 'download', ok: false, bytes: 0 })
        }
      } else {
        const item = task.item
        const uploadResult = await deps.uploadBlob({
          host: target.host,
          port: target.port,
          peerDeviceId: target.deviceId,
          sha256: String(item.sha256),
          bytes: Number(item.bytes) || 0,
          fileId: String(item.id || ''),
          ownerType: String(item.ownerType || ''),
          ownerId: String(item.ownerId || ''),
          ownerRefs: Array.isArray(item.ownerRefs) ? item.ownerRefs : undefined,
          name: String(item.name || ''),
          ext: String(item.ext || '')
        })
        if (uploadResult.ok) uploaded += 1
        else failed += 1
        onAttachmentDone?.({
          key,
          type: 'upload',
          ok: uploadResult.ok === true,
          bytes: uploadResult.ok ? (Number(item.bytes) || taskBytes) : 0
        })
      }
    }
  })
  await Promise.all(workers)
  return { ok: true, downloaded, uploaded, failed }
}

/**
 * @param {{
 *   store:any,deviceId:string,isMonitor:boolean,target?:any,deps?:any,
 *   onAttachmentQueue?:(files:any[])=>void,
 *   onAttachmentTask?:(task:any)=>void,
 *   onAttachmentDone?:(result:any)=>void
 * }} input
 */
async function runCadreSyncCycleOnce({
  store, deviceId, isMonitor, target,
  deps = defaultDeps,
  onAttachmentQueue, onAttachmentTask, onAttachmentDone
}) {
  const published = await deps.setAttachments(manifestOf(store.attachments || []))
  if (!published.ok) return { ok: false, reason: published.reason || '本机附件清单发布失败' }

  const current = await deps.status()
  if (!current.ok || !current.status) {
    return { ok: false, reason: current.reason || '同步状态不可用' }
  }
  const hub = current.status.hub
  const selected = target || (hub && hub.deviceId
    ? { host: String(hub.host || ''), port: Number(hub.port) || 0, deviceId: String(hub.deviceId) }
    : null)
  if (!selected || !selected.host || !selected.port || !selected.deviceId) {
    return { ok: false, reason: '先找到或加入主节点，再发起同步' }
  }

  const greeted = await deps.hello({
    host: selected.host,
    port: selected.port,
    deviceId,
    classId: String(current.status.classId || ''),
    protocolVersion: 1
  })
  if (!greeted.ok || !greeted.body) {
    return { ok: false, reason: greeted.reason || greeted.body?.reason || '主节点没有回应' }
  }
  const peerIsMonitor = greeted.body.peer?.isMonitor === true
  // 只有目标是主节点时，对方 head 才能作为班级正式水位。
  const monitorHead = peerIsMonitor ? (greeted.body.head || null) : null
  const monitorBusy = peerIsMonitor && greeted.body.activity?.active === true

  let cursors = current.status.cursors || {}
  let pulled = 0
  for (let page = 0; page < 100; page += 1) {
    const response = await deps.pull({
      host: selected.host,
      port: selected.port,
      peerDeviceId: selected.deviceId,
      cursors,
      limit: 300,
      maxBytes: 512 * 1024
    })
    if (!response.ok || !Array.isArray(response.body?.operations)) {
      return {
        ok: false,
        reason: response.reason || response.body?.reason || '拉取记录失败',
        code: response.body?.code || '',
        // L-3：暂时不可用（对方界面未就绪）不进入失败/死信，下一轮自动重试。
        transient: response.body?.code === 'RENDERER_NOT_READY',
        monitorHead,
        monitorBusy
      }
    }
    if (response.body.operations.length) {
      const applied = await receiveIncomingOperations({
        store,
        operations: response.body.operations,
        sourceDeviceId: selected.deviceId,
        isMonitor,
        deps
      })
      if (!applied.ok) return { ok: false, reason: applied.reason || '入站记录写入失败', monitorHead, monitorBusy }
      pulled += response.body.operations.length
    }
    if (!response.body.hasMore) break
    const refreshed = await deps.status()
    cursors = refreshed.ok ? (refreshed.status?.cursors || cursors) : cursors
  }

  // S-4：先把本机改动发布进主进程日志——主节点自己的改动也要能被别人拉到，
  // 不能只在「打开协作页」时才发布。
  const { operations: wireOperations, dropped } = buildWireOperationsDetailed(store, deviceId)
  if (dropped.length) {
    store.mutations?.recordDeadLetters?.(dropped, { direction: 'push' })
    // 无法重建的操作不再重发：标成已处理（原因留在未能同步清单里）。
    store.mutations?.markOutboxSynced?.(dropped.map((/** @type {any} */ item) => item.operationId))
  }
  if (typeof deps.setOutbox === 'function') {
    await deps.setOutbox(wireOperations)
  }
  let pushed = 0
  let skipped = 0
  for (let start = 0; start < wireOperations.length; start += 200) {
    const batch = wireOperations.slice(start, start + 200)
    let response = await deps.push({
      host: selected.host,
      port: selected.port,
      peerDeviceId: selected.deviceId,
      operations: batch
    })
    if (!response.ok
        && response.body?.code !== 'PAGE_REQUIRED'
        && response.body?.code !== 'RENDERER_NOT_READY'
        && response.body?.code !== 'DEVICE_REVOKED'
        && response.body?.code !== 'SESSION_EXPIRED') {
      response = await deps.push({
        host: selected.host,
        port: selected.port,
        peerDeviceId: selected.deviceId,
        operations: batch
      })
    }
    if (!response.ok || !Array.isArray(response.body?.ack)) {
      return {
        ok: false,
        reason: response.reason || response.body?.reason || '推送记录失败',
        code: response.body?.code || '',
        // L-3：暂时不可用（对方界面未就绪）不进入失败/死信，下一轮自动重试。
        transient: response.body?.code === 'RENDERER_NOT_READY',
        pulled,
        pushed,
        monitorHead,
        monitorBusy
      }
    }
    store.mutations?.markOutboxSynced?.(response.body.ack)
    pushed += response.body.ack.length
    // S-3：对方明确没收的操作标为已处理并留档，否则 outbox 永远 pending。
    const rejected = Array.isArray(response.body.skipped) ? response.body.skipped : []
    if (rejected.length) {
      store.mutations?.recordDeadLetters?.(rejected, { direction: 'push' })
      store.mutations?.markOutboxSynced?.(rejected.map((/** @type {any} */ item) => item.operationId))
      skipped += rejected.length
    }
  }
  await deps.prune({})

  const attachments = await syncCadreAttachments({
    store,
    target: selected,
    deps,
    onAttachmentQueue,
    onAttachmentTask,
    onAttachmentDone
  })
  return {
    ...attachments,
    ok: attachments.ok !== false,
    targetDeviceId: selected.deviceId,
    monitorHead,
    monitorBusy,
    pulled,
    pushed,
    skipped
  }
}

/** @type {Map<string, Promise<any>>} */
const activeCycles = new Map()

/** @param {string} deviceId */
export function isCadreSyncCycleActive(deviceId) {
  return activeCycles.has(String(deviceId || ''))
}

/** @param {any} input */
export function runCadreSyncCycle(input) {
  const key = String(input?.deviceId || 'local-device')
  const active = activeCycles.get(key)
  if (active) return active
  const job = runCadreSyncCycleOnce(input).finally(() => {
    if (activeCycles.get(key) === job) activeCycles.delete(key)
  })
  activeCycles.set(key, job)
  return job
}
