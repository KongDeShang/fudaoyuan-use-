/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { cadreSyncInit, cadreSyncStart, cadreSyncStatus } from '../../utils/cadreSyncBridge'
import {
  DEFAULT_CADRE_SYNC_PORT, isCadreSyncCycleActive, runCadreSyncCycle
} from './cadreSyncCycle'
import { beginSyncAttempt, completeSync, failSync, updateSyncSignal } from './syncStatusSignal'

const defaultDeps = {
  init: cadreSyncInit,
  start: cadreSyncStart,
  status: cadreSyncStatus,
  runCycle: runCadreSyncCycle
}

/**
 * @param {{
 *   store:any,
 *   deviceId:()=>string,
 *   deps?:any,
 *   intervalMs?:number,
 *   onResult?:(result:any)=>void
 * }} input
 */
export function createCadreBackgroundSync({
  store,
  deviceId,
  deps = defaultDeps,
  intervalMs = 60 * 1000,
  onResult
}) {
  let timer = /** @type {any} */ (null)
  let soonTimer = /** @type {any} */ (null)
  let running = false

  function workspace() {
    return store.settings?.cadreWorkspace || null
  }

  async function tick() {
    const current = workspace()
    if (!store.dbReady || !current?.classId || current.source === 'demo') {
      return { ok: false, skipped: true, reason: '未绑定真实班级' }
    }
    if (running) return { ok: false, skipped: true, reason: '同步进行中' }
    running = true
    beginSyncAttempt()
    try {
      const initialized = await deps.init({
        deviceId: String(deviceId() || ''),
        classId: String(current.classId || ''),
        name: String(store.settings?.userName || '本机'),
        isMonitor: current.isMonitor === true,
        isDemo: current.source === 'demo'
      })
      if (!initialized?.ok) {
        const reason = initialized?.reason || '同步运行环境初始化失败'
        failSync(reason)
        return { ok: false, reason }
      }
      let started = await deps.start({ port: DEFAULT_CADRE_SYNC_PORT })
      if (!started?.ok) started = await deps.start({ port: 0 })
      if (!started?.ok) {
        const reason = started?.reason || '同步服务启动失败'
        failSync(reason)
        return { ok: false, reason }
      }
      const currentStatus = await deps.status()
      if (!currentStatus?.ok || !currentStatus.status?.hub?.deviceId) {
        const reason = '尚未加入班长电脑'
        failSync(reason, { monitorOffline: true })
        return { ok: false, skipped: true, reason }
      }
      const pending = typeof store.mutations?.outbox === 'function'
        ? store.mutations.outbox().length
        : 0
      updateSyncSignal(currentStatus.status, pending, {
        isMonitor: current.isMonitor === true,
        monitorOnline: true
      })
      if (isCadreSyncCycleActive(String(deviceId() || ''))) {
        const reason = '同步进行中'
        failSync(reason)
        return { ok: false, skipped: true, reason }
      }
      const result = await deps.runCycle({
        store,
        deviceId: String(deviceId() || ''),
        isMonitor: current.isMonitor === true
      })
      onResult?.(result)
      if (result?.ok) {
        completeSync(result, {
          isMonitor: current.isMonitor === true,
          remoteHead: result.monitorHead,
          remoteBusy: result.monitorBusy
        })
      } else {
        const reason = String(result?.reason || '同步失败')
        failSync(reason, {
          monitorOffline: !current.isMonitor && /班长|连接|没回应|超时|offline/i.test(reason)
        })
      }
      return result
    } catch (error) {
      const reason = (error && error.message) || String(error)
      failSync(reason, { monitorOffline: !current?.isMonitor })
      return { ok: false, reason }
    } finally {
      running = false
    }
  }

  function start() {
    if (timer) return
    void tick()
    timer = setInterval(() => { void tick() }, Math.max(15_000, Number(intervalMs) || 60_000))
  }

  function scheduleSoon(delayMs = 3000) {
    if (soonTimer) clearTimeout(soonTimer)
    soonTimer = setTimeout(() => {
      soonTimer = null
      void tick()
    }, Math.max(500, Number(delayMs) || 3000))
  }

  function stop() {
    if (timer) clearInterval(timer)
    if (soonTimer) clearTimeout(soonTimer)
    timer = null
    soonTimer = null
  }

  return { tick, start, scheduleSoon, stop }
}
