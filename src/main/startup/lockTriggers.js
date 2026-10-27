/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 界面锁的触发源（J2）：什么时候该上锁，由主进程说了算。
 *
 * 在此之前，锁屏只有一个触发点 —— **每次启动强制过一遍**；而真正该上锁的
 * 两个场景完全没接：电脑休眠、人离开一段时间（用户实测的抱怨正是这两条）。
 * 这一批把触发搬进主进程：
 *   · `resume`（powerMonitor）→ 唤醒后按策略上锁（suspend 不需要处理：
 *     休眠期间窗口本来就不可见，动作统一在唤醒这一侧做，省得两半逻辑各写一半）；
 *   · 系统空闲轮询（getSystemIdleTime）→ 空闲超过阈值上锁，回到活动自动重新武装；
 *   · 托盘还原：窗口隐藏时长超过阈值 → 由 index.js 走"先锁后显"（shouldLockOnRestore
 *     + waitPrepared）—— 顺序反过来就是用户看到的那次"主页面闪一下再跳锁屏"。
 *
 * 策略读的是 lock.json（lockStore.readLock().policy）——单一真源，设置页写、
 * 这里每次判定现读，改完立即生效，不引入第二份配置。
 *
 * 依赖全部注入（ipcMain / powerMonitor / readState / getWindow / assertTrusted），
 * 所以能用假对象在 node 里做单测（tests/lockTriggers.test.js）——不启动 Electron。
 */

const IDLE_POLL_MS = 30 * 1000
const PREPARE_TIMEOUT_MS = 400

/**
 * @param {{
 *   ipcMain: {handle:(ch:string, fn:Function)=>void},
 *   powerMonitor: {on:(ev:string, fn:Function)=>void, getSystemIdleTime:()=>number},
 *   assertTrusted?: (event:any)=>void,
 *   readState: () => { pinSet:boolean, policy:{startupLock:boolean, lockOnResume:boolean, idleMinutes:number} },
 *   getWindow: () => any
 * }} deps
 */
function createLockTriggers({ ipcMain, powerMonitor, assertTrusted, readState, getWindow }) {
  /** @type {ReturnType<typeof setInterval> | null} */
  let idleTimer = null
  /** 本轮"空闲已达标"是否已经请求过锁（防止每 30 秒重复推）；回到活动自动解除 */
  let idleArmed = false
  /** 等待渲染层"锁屏遮罩已就位"的回执（index.js 的还原编排用） */
  /** @type {Array<(v:any)=>void>} */
  let preparedResolvers = []

  ipcMain.handle('lock:prepared', (/** @type {any} */ event) => {
    if (assertTrusted) assertTrusted(event)
    const pending = preparedResolvers.slice()
    for (const r of pending) r(true)
    return { ok: true }
  })

  function policy() {
    return readState().policy
  }

  function pinSet() {
    return !!readState().pinSet
  }

  /** 请求渲染层显示锁屏。没设 PIN / 没窗口时返回 false（调用方无须处理）。 */
  function requestLock() {
    if (!pinSet()) return false
    const win = getWindow()
    if (!win || win.isDestroyed()) return false
    try {
      win.webContents.send('lock:requested')
      return true
    } catch (_) {
      return false
    }
  }

  /**
   * 等渲染层回执（锁屏遮罩已挂上 DOM）。超时返回 false —— 调用方照常 show()，
   * 宁可偶尔闪一帧，也不能因为渲染层卡住而让窗口打不开。
   */
  function waitPrepared(timeoutMs = PREPARE_TIMEOUT_MS) {
    if (!pinSet()) return Promise.resolve(false)
    return new Promise((resolve) => {
      let settled = false
      const finish = (/** @type {any} */ v) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        preparedResolvers = preparedResolvers.filter((r) => r !== finish)
        resolve(v)
      }
      const timer = setTimeout(() => finish(false), timeoutMs)
      preparedResolvers.push(finish)
    })
  }

  /**
   * 托盘还原时该不该先锁：窗口藏了 hiddenMs 毫秒，超过空闲阈值就锁。
   * 阈值与"离开锁定"是同一个设置（同一个语义：离开多久算离开）。
   */
  /** @param {any} hiddenMs */
  function shouldLockOnRestore(hiddenMs) {
    if (!pinSet()) return false
    const p = policy()
    if (!(p.idleMinutes > 0)) return false
    return Number(hiddenMs) >= p.idleMinutes * 60 * 1000
  }

  function start() {
    if (!powerMonitor) return

    powerMonitor.on('resume', () => {
      if (policy().lockOnResume) requestLock()
    })

    idleTimer = setInterval(() => {
      const p = policy()
      if (!(p.idleMinutes > 0)) {
        idleArmed = false
        return
      }
      let idle
      try {
        idle = powerMonitor.getSystemIdleTime()
      } catch (_) {
        return
      }
      if (idle >= p.idleMinutes * 60) {
        if (!idleArmed && requestLock()) idleArmed = true
      } else {
        idleArmed = false
      }
    }, IDLE_POLL_MS)
    // unref：别让这个轮询妨碍应用退出（与 updateController 的定时器同一纪律）
    if (typeof idleTimer.unref === 'function') idleTimer.unref()
  }

  function stop() {
    if (idleTimer) {
      clearInterval(idleTimer)
      idleTimer = null
    }
  }

  return { start, stop, requestLock, waitPrepared, shouldLockOnRestore }
}

module.exports = { createLockTriggers, IDLE_POLL_MS, PREPARE_TIMEOUT_MS }
