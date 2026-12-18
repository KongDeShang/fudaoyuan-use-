/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * D-3：入站操作的常驻接线。
 *
 * 只注册一次并活到应用退出——离开同步页不再退订，对端 push 不会因为页面
 * 卸载而 15 秒超时。业务落地仍走 mutation；游标只在 applyBatch 成功后推进。
 */

import { applyIncomingOperations, detectLocalConflicts, maxSequenceByDevice } from './cadreSync'
import {
  cadreSyncAdvanceCursor, cadreSyncApplyResult, cadreSyncConflict, cadreSyncPrune,
  cadreSyncReceivedAttachments, onCadreBlobReceived,
  onCadreSyncIncoming
} from '../../utils/cadreSyncBridge'

let wired = false
let blobWired = false
let blobHydrated = false
/** @type {{ store: any, isMonitor: any } | null} */
let state = null

/**
 * L-7：设备写权限。`cadreIdentity.canWrite()` 原来没人调用，等于「设备被撤销 /
 * 成员离任」只影响展示。这里把它接到真正会写数据的入站路径上：
 * 只按「显式绑定过这台设备、且已离任」判定，未绑定的设备不受影响（老数据兼容）。
 *
 * @param {any} store
 * @param {string} sourceDeviceId
 */
export function incomingWriteBlockReason(store, sourceDeviceId) {
  const members = store?.settings?.cadreIdentity?.members
  if (!Array.isArray(members) || !sourceDeviceId) return ''
  const bound = members.find((/** @type {any} */ member) =>
    member && member.deviceId && String(member.deviceId) === String(sourceDeviceId))
  if (!bound) return ''
  return bound.status === 'active' ? '' : `设备绑定的成员「${bound.name || '未知'}」已离任，拒绝写入`
}

/**
 * 主进程完成附件落档后，把附件元数据经统一 mutation 写入业务库。
 * 同一 SHA + owner 的重复事件保持幂等，不再生成第二条附件。
 *
 * @param {any} store
 * @param {any} payload
 */
export function applyReceivedBlobMetadata(store, payload) {
  const sha256 = String(payload?.sha256 || '').toLowerCase()
  if (!sha256) return false
  const ownerRefs = Array.isArray(payload?.ownerRefs) && payload.ownerRefs.length
    ? payload.ownerRefs
    : [{ ownerType: payload?.ownerType, ownerId: payload?.ownerId }]
  let applied = false
  ownerRefs.forEach((/** @type {any} */ owner, /** @type {number} */ index) => {
    const ownerType = String(owner?.ownerType || '')
    const ownerId = String(owner?.ownerId || '')
    if (!ownerType || !ownerId) return
    const exists = (store.attachments || []).some((/** @type {any} */ item) =>
      item && String(item.sha256 || '').toLowerCase() === sha256
      && item.ownerType === ownerType && item.ownerId === ownerId && !item.deletedAt)
    if (exists) return
    // L-12：不盲信对端声明的归属——归属记录不存在时挂「待归属」，不丢附件。
    const ownerList = Array.isArray(store[ownerType]) ? store[ownerType] : []
    const ownerExists = ownerList.some((/** @type {any} */ record) =>
      record && String(record.id) === ownerId)
    const record = {
      id: String(ownerRefs.length === 1
        ? payload?.id || `att-sync-${sha256.slice(0, 12)}`
        : `${payload?.id || `att-sync-${sha256.slice(0, 12)}`}-${index + 1}`),
      ownerType,
      ownerId,
      name: String(payload?.name || ''),
      storedName: String(payload?.storedName || `_blobs/${sha256}`),
      sha256,
      bytes: Number(payload?.bytes) || 0,
      ext: String(payload?.ext || ''),
      source: 'sync',
      ...(ownerExists ? {} : { pendingOwner: true, pendingOwnerNote: '对端声明的归属记录在本机不存在，待人工归属' })
    }
    const result = store.mutations?.applyBatch?.([{
      collection: 'attachments',
      action: 'create',
      recordId: record.id,
      operationId: `blob-received-${sha256}-${ownerType}-${ownerId}`,
      record,
      revision: 1,
      deviceId: String(payload?.sourceDeviceId || 'peer')
    }], { reason: '附件同步落档', notifyAudit: false })
    if (result && result.ok !== false) applied = true
  })
  return applied
}

/**
 * @param {{ store: any, isMonitor: any }} deps
 */
export function ensureSyncIncoming({ store, isMonitor }) {
  state = { store, isMonitor }
  if (!wired) {
    wired = true
    onCadreSyncIncoming(async (/** @type {any} */ payload) => {
      const deps = state || { store, isMonitor }
      const operations = Array.isArray(payload && payload.operations) ? payload.operations : []
      const sourceDeviceId = String((payload && payload.sourceDeviceId) || '')
      /** @type {any} */
      let result
      try {
        // L-7：离任成员绑定的设备不再能往本机写数据（逐条拒收并留痕）。
        const blocked = incomingWriteBlockReason(deps.store, sourceDeviceId)
        if (blocked) {
          result = {
            ok: true,
            skipped: operations.map((/** @type {any} */ op) => ({
              operationId: String(op?.operationId || ''),
              collection: String(op?.collection || ''),
              recordId: String(op?.recordId || ''),
              action: String(op?.action || ''),
              code: 'device-revoked',
              message: blocked
            }))
          }
          deps.store.mutations?.recordDeadLetters?.(result.skipped, { direction: 'pull' })
        } else {
          const { toApply, conflicts } = detectLocalConflicts(deps.store, operations, sourceDeviceId)
          // S-6：主节点也不能替用户把冲突裁成本机——一律入台账等人工处理。
          for (const conflict of conflicts) {
            await cadreSyncConflict(conflict)
          }
          result = applyIncomingOperations(deps.store, toApply, sourceDeviceId)
          // D-2：只有 applyBatch 真的成功才推进游标，且只推已应用/已入台账的操作。
          if (result.ok) {
            const byDevice = maxSequenceByDevice([...toApply, ...conflicts])
            for (const [dev, sequence] of Object.entries(byDevice)) {
              await cadreSyncAdvanceCursor({ remoteDeviceId: dev, sequence })
            }
            // S-3：单条坏操作进「未能同步」清单，而不是让整批回滚。
            if (Array.isArray(result.skipped) && result.skipped.length) {
              deps.store.mutations?.recordDeadLetters?.(result.skipped, { direction: 'pull' })
            }
            // D-8：收完一批就顺手裁一次流水，历史不会无限增长。
            await cadreSyncPrune({})
          }
        }
      } catch (error) {
        result = { ok: false, reason: (error && error.message) || String(error) }
      }
      await cadreSyncApplyResult({ requestId: String((payload && payload.requestId) || ''), result })
    })
  }
  if (!blobWired) {
    blobWired = true
    onCadreBlobReceived((payload) => {
      const deps = state || { store, isMonitor }
      applyReceivedBlobMetadata(deps.store, payload)
    })
  }
  if (!blobHydrated) {
    blobHydrated = true
    void cadreSyncReceivedAttachments().then((received) => {
      const deps = state || { store, isMonitor }
      if (received?.ok && Array.isArray(received.entries)) {
        for (const entry of received.entries) applyReceivedBlobMetadata(deps.store, entry)
      }
    }).catch(() => {})
  }
  return { ok: true }
}
