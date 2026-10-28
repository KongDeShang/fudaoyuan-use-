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
  cadreSyncResolveConflict, onCadreSyncIncoming
} from '../../utils/cadreSyncBridge'

let wired = false
/** @type {{ store: any, isMonitor: any } | null} */
let state = null

/**
 * @param {{ store: any, isMonitor: any }} deps
 */
export function ensureSyncIncoming({ store, isMonitor }) {
  state = { store, isMonitor }
  if (wired) return { ok: true, already: true }
  wired = true
  onCadreSyncIncoming(async (/** @type {any} */ payload) => {
    const deps = state || { store, isMonitor }
    const operations = Array.isArray(payload && payload.operations) ? payload.operations : []
    const sourceDeviceId = String((payload && payload.sourceDeviceId) || '')
    /** @type {any} */
    let result
    try {
      const { toApply, conflicts } = detectLocalConflicts(deps.store, operations, sourceDeviceId)
      for (const conflict of conflicts) {
        const enqueued = await cadreSyncConflict(conflict)
        // 班长权威（ADR-011）：班长节点上的冲突以本机为准，直接裁定为 local。
        if (deps.isMonitor.value && enqueued.ok && enqueued.conflict) {
          await cadreSyncResolveConflict({ id: enqueued.conflict.id, resolution: 'local' })
        }
      }
      result = applyIncomingOperations(deps.store, toApply, sourceDeviceId)
      // D-2：只有 applyBatch 真的成功才推进游标，且只推已应用的操作。
      if (result.ok) {
        const byDevice = maxSequenceByDevice(toApply)
        for (const [dev, sequence] of Object.entries(byDevice)) {
          await cadreSyncAdvanceCursor({ remoteDeviceId: dev, sequence })
        }
        // D-8：收完一批就顺手裁一次流水，历史不会无限增长。
        await cadreSyncPrune({})
      }
    } catch (error) {
      result = { ok: false, reason: (error && error.message) || String(error) }
    }
    await cadreSyncApplyResult({ requestId: String((payload && payload.requestId) || ''), result })
  })
  return { ok: true }
}
