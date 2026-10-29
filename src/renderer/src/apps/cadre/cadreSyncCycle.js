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
  applyIncomingOperations, buildWireOperations, detectLocalConflicts, maxSequenceByDevice
} from './cadreSync'
import { attachmentTransferPlan } from './attachmentSync'
import { manifestOf, primaryOwner } from './syncAttachments'
import {
  cadreSyncAdvanceCursor, cadreSyncConflict, cadreSyncDownloadBlob, cadreSyncListAttachments,
  cadreSyncPrune, cadreSyncPull, cadreSyncPush, cadreSyncResolveConflict, cadreSyncSetAttachments,
  cadreSyncStatus, cadreSyncUploadBlob
} from '../../utils/cadreSyncBridge'

export const DEFAULT_CADRE_SYNC_PORT = 41234

const defaultDeps = {
  status: cadreSyncStatus,
  setAttachments: cadreSyncSetAttachments,
  pull: cadreSyncPull,
  push: cadreSyncPush,
  prune: cadreSyncPrune,
  conflict: cadreSyncConflict,
  resolveConflict: cadreSyncResolveConflict,
  advanceCursor: cadreSyncAdvanceCursor,
  listAttachments: cadreSyncListAttachments,
  downloadBlob: cadreSyncDownloadBlob,
  uploadBlob: cadreSyncUploadBlob
}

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
  for (const conflict of conflicts) {
    const enqueued = await deps.conflict(conflict)
    if (isMonitor && enqueued.ok && enqueued.conflict) {
      await deps.resolveConflict({ id: enqueued.conflict.id, resolution: 'local' })
    }
  }
  const applied = await applyIncomingOperations(store, toApply, sourceDeviceId)
  if (applied.ok) {
    const byDevice = maxSequenceByDevice(toApply)
    for (const [deviceId, sequence] of Object.entries(byDevice)) {
      await deps.advanceCursor({ remoteDeviceId: deviceId, sequence })
    }
    await deps.prune({})
  }
  return applied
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
  const plan = attachmentTransferPlan(store.attachments || [], listed.entries)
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
  onAttachmentQueue?.(files)

  let cursor = 0
  let downloaded = 0
  let uploaded = 0
  let failed = 0
  const workers = Array.from({ length: Math.min(4, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const index = cursor
      cursor += 1
      const task = tasks[index]
      const key = files[index].key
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
          const references = Array.isArray(downloadedBlob.references) && downloadedBlob.references.length
            ? downloadedBlob.references
            : [{ fileId: downloadedBlob.id || attachmentId, ownerType: owner.ownerType, ownerId: owner.ownerId }]
          const operations = references.map((reference, refIndex) => {
            const record = {
              id: String(reference.fileId),
              ownerType: String(reference.ownerType),
              ownerId: String(reference.ownerId),
              name: String(entry.name || ''),
              storedName: String(downloadedBlob.storedName || `_blobs/${entry.sha256}`),
              sha256: String(entry.sha256 || ''),
              bytes: Number(downloadedBlob.bytes) || Number(entry.bytes) || Number(entry.size) || 0,
              ext: String(downloadedBlob.ext || entry.ext || entry.meta?.ext || ''),
              source: 'sync'
            }
            return {
              collection: 'attachments',
              action: 'create',
              recordId: record.id,
              operationId: `att-${entry.sha256}-${record.ownerType}-${record.ownerId}-${refIndex}`,
              record,
              revision: 1,
              deviceId: target.deviceId
            }
          })
          const applied = await store.mutations?.applyBatch?.(
            operations,
            { reason: '附件同步', notifyAudit: false }
          )
          if (applied && applied.ok === false) failed += 1
          else downloaded += 1
          onAttachmentDone?.({
            key,
            type: 'download',
            ok: !(applied && applied.ok === false),
            bytes: Number(downloadedBlob.bytes) || files[index].bytes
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
          bytes: uploadResult.ok ? (Number(item.bytes) || files[index].bytes) : 0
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
export async function runCadreSyncCycle({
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
    return { ok: false, reason: '先找到或加入班长电脑，再发起同步' }
  }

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
      return { ok: false, reason: response.reason || response.body?.reason || '拉取记录失败' }
    }
    if (response.body.operations.length) {
      const applied = await receiveIncomingOperations({
        store,
        operations: response.body.operations,
        sourceDeviceId: selected.deviceId,
        isMonitor,
        deps
      })
      if (!applied.ok) return { ok: false, reason: applied.reason || '入站记录写入失败' }
      pulled += response.body.operations.length
    }
    if (!response.body.hasMore) break
    const refreshed = await deps.status()
    cursors = refreshed.ok ? (refreshed.status?.cursors || cursors) : cursors
  }

  const wireOperations = buildWireOperations(store, deviceId)
  let pushed = 0
  for (let start = 0; start < wireOperations.length; start += 200) {
    const batch = wireOperations.slice(start, start + 200)
    let response = await deps.push({
      host: selected.host,
      port: selected.port,
      peerDeviceId: selected.deviceId,
      operations: batch
    })
    if (!response.ok || !Array.isArray(response.body?.ack)) {
      response = await deps.push({
        host: selected.host,
        port: selected.port,
        peerDeviceId: selected.deviceId,
        operations: batch
      })
    }
    if (!response.ok || !Array.isArray(response.body?.ack)) {
      return { ok: false, reason: response.reason || response.body?.reason || '推送记录失败', pulled, pushed }
    }
    store.mutations?.markOutboxSynced?.(response.body.ack)
    pushed += response.body.ack.length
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
    pulled,
    pushed
  }
}
