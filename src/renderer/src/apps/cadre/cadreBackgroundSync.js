/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { cadreSyncHello, cadreSyncInit, cadreSyncSetOutbox, cadreSyncStart, cadreSyncStatus } from '../../utils/cadreSyncBridge'
import { buildWireOperations } from './cadreSync'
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
  setOutbox: cadreSyncSetOutbox,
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
      isDemo: current.source === 'demo',
      // S-1：班级名随握手返回，加入方能看清「加入的是哪个班」。
      className: String(current.name || '')
    })
    if (!initialized?.ok) return { ok: false, reason: initialized?.reason || '同步运行环境初始化失败' }
    let started = await deps.start({ port: DEFAULT_CADRE_SYNC_PORT })
    if (!started?.ok) started = await deps.start({ port: 0 })
    if (!started?.ok) return { ok: false, reason: started?.reason || '同步服务启动失败' }
    const currentStatus = await deps.status()
    if (!currentStatus?.ok || !currentStatus.status) {
      return { ok: false, reason: currentStatus?.reason || '同步状态不可用' }
    }
    // S-4：主节点没有 hub，但它的改动同样要被别人拉到——不能因此整轮跳过。
    if (current.isMonitor !== true && !currentStatus.status.hub?.deviceId) {
      return { ok: false, skipped: true, reason: '尚未加入主节点' }
    }
    return { ok: true, current, status: currentStatus.status, hub: currentStatus.status.hub || null }
  }

  /**
   * S-4：把本机 pending 改动发布进主进程同步日志。
   * 主节点靠它让「自己不打开协作页也能被拉到」，副节点靠它保证每轮都带上最新改动。
   */
  async function publishOutbox() {
    if (typeof deps.setOutbox !== 'function') return { ok: true, count: 0 }
    const operations = buildWireOperations(store, String(deviceId() || ''))
    const result = await deps.setOutbox(operations)
    return { ok: !(result && result.ok === false), count: operations.length, reason: result?.reason }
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
    // 主节点不需要向任何人打招呼；它的水位就是本机 head。
    if (ready.current.isMonitor === true) return { ok: true, body: null, isMonitor: true }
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
      // S-4：每轮先把本机改动发布进同步日志——主节点不打开协作页也能被别人拉到。
      const published = await publishOutbox()
      if (!published.ok) {
        failSync(published.reason || '本机改动发布失败')
        return { ok: false, reason: published.reason || '本机改动发布失败' }
      }
      if (ready.current.isMonitor === true) {
        // 主节点只负责发布与对外服务，不向自己 pull/push。
        completeSync({ head: ready.status.head }, { isMonitor: true })
        return { ok: true, isMonitor: true, published: published.count }
      }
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
          // M-8：被移出班级 / 会话过期是「不可重试」的状态，不能按「主节点离线」处理。
          // L-3：RENDERER_NOT_READY 是可重试的暂时状态（对方界面正在启动/关闭），不写死信、不判离线。
          // S3-1：CLASS_MISMATCH 是「班级不一致」，与网络无关，不判离线。
          monitorOffline: !ready.current.isMonitor
            && !(result?.code === 'DEVICE_REVOKED' || result?.code === 'SESSION_EXPIRED' || result?.code === 'RENDERER_NOT_READY' || result?.code === 'CLASS_MISMATCH')
            && /班长|主节点|连接|没回应|超时|offline/i.test(reason),
          code: result?.code || '',
          remoteHead: result.monitorHead,
          remoteBusy: result.monitorBusy
        })
        if (result?.code === 'DEVICE_REVOKED' || result?.code === 'SESSION_EXPIRED') stop()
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
