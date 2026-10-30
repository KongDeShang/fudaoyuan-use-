/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { cadreSyncHello, cadreSyncInit, cadreSyncStart, cadreSyncStatus } from '../../utils/cadreSyncBridge'
import {
  DEFAULT_CADRE_SYNC_PORT, isCadreSyncCycleActive, runCadreSyncCycle
} from './cadreSyncCycle'
import {
  beginSyncAttempt, completeSync, failSync, recordMonitorHello, updateSyncSignal
} from './syncStatusSignal'

const defaultDeps = {
  init: cadreSyncInit,
  start: cadreSyncStart,
  status: cadreSyncStatus,
  hello: cadreSyncHello,
  runCycle: runCadreSyncCycle
}

/**
 * @param {{
 *   store:any,
 *   deviceId:()=>string,
 *   deps?:any,
 *   intervalMs?:number,
 *   statusIntervalMs?:number,
 *   onResult?:(result:any)=>void
 * }} input
 */
export function createCadreBackgroundSync({
  store,
  deviceId,
  deps = defaultDeps,
  intervalMs = 60 * 1000,
  statusIntervalMs = 20 * 1000,
  onResult
}) {
  let timer = /** @type {any} */ (null)
  let statusTimer = /** @type {any} */ (null)
  let soonTimer = /** @type {any} */ (null)
  let running = false

  function workspace() {
    return store.settings?.cadreWorkspace || null
  }

  function pendingCount() {
    return typeof store.mutations?.outbox === 'function'
      ? store.mutations.outbox().length
      : 0
  }

  async function ensureReady() {
    const current = workspace()
    if (!store.dbReady || !current?.classId || current.source === 'demo') {
      return { ok: false, skipped: true, reason: '未绑定真实班级' }
    }
    const initialized = await deps.init({
      deviceId: String(deviceId() || ''),
      classId: String(current.classId || ''),
      name: String(store.settings?.userName || '本机'),
      isMonitor: current.isMonitor === true,
      isDemo: current.source === 'demo'
    })
    if (!initialized?.ok) return { ok: false, reason: initialized?.reason || '同步运行环境初始化失败' }
    let started = await deps.start({ port: DEFAULT_CADRE_SYNC_PORT })
    if (!started?.ok) started = await deps.start({ port: 0 })
    if (!started?.ok) return { ok: false, reason: started?.reason || '同步服务启动失败' }
    const currentStatus = await deps.status()
    if (!currentStatus?.ok || !currentStatus.status?.hub?.deviceId) {
      return { ok: false, skipped: true, reason: '尚未加入主节点' }
    }
    return { ok: true, current, status: currentStatus.status, hub: currentStatus.status.hub }
  }

  /**
   * 只刷新班长心跳，不拉取/推送业务数据。
   * 这样用户能在下一轮自动同步之前看到“班长端有新数据/其他人正在同步”。
   */
  async function pollStatus() {
    const ready = await ensureReady()
    if (!ready.ok) {
      if (ready.reason === '尚未加入主节点') failSync(ready.reason, { monitorOffline: true })
      return ready
    }
    updateSyncSignal(ready.status, pendingCount(), {
      isMonitor: ready.current.isMonitor === true,
      monitorOnline: true
    })
    const greeted = await deps.hello({
      host: String(ready.hub.host || ''),
      port: Number(ready.hub.port) || 0,
      deviceId: String(deviceId() || ''),
      classId: String(ready.current.classId || ''),
      protocolVersion: 1
    })
    if (!greeted?.ok || !greeted.body) {
      const reason = greeted?.reason || greeted?.body?.reason || '主节点没有回应'
      failSync(reason, { monitorOffline: true })
      return { ok: false, reason }
    }
    recordMonitorHello(greeted.body)
    return { ok: true, body: greeted.body }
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
      const ready = await ensureReady()
      if (!ready.ok) {
        const reason = ready.reason || '同步运行环境初始化失败'
        failSync(reason)
        return { ok: false, reason }
      }
      updateSyncSignal(ready.status, pendingCount(), {
        isMonitor: ready.current.isMonitor === true,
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
        isMonitor: ready.current.isMonitor === true
      })
      onResult?.(result)
      if (result?.ok) {
        completeSync(result, {
          isMonitor: ready.current.isMonitor === true,
          remoteHead: result.monitorHead,
          remoteBusy: result.monitorBusy
        })
      } else {
        const reason = String(result?.reason || '同步失败')
        failSync(reason, {
          monitorOffline: !ready.current.isMonitor && /班长|主节点|连接|没回应|超时|offline/i.test(reason),
          remoteHead: result.monitorHead,
          remoteBusy: result.monitorBusy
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
    void pollStatus()
    // 启动先显示心跳，再给用户几秒看到“有新数据/其他人正在同步”的状态。
    soonTimer = setTimeout(() => { soonTimer = null; void tick() }, 5000)
    timer = setInterval(() => { void tick() }, Math.max(30_000, Number(intervalMs) || 60_000))
    statusTimer = setInterval(() => { void pollStatus() }, Math.max(10_000, Number(statusIntervalMs) || 20_000))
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
    if (statusTimer) clearInterval(statusTimer)
    if (soonTimer) clearTimeout(soonTimer)
    timer = null
    statusTimer = null
    soonTimer = null
  }

  return { tick, pollStatus, start, scheduleSoon, stop }
}
