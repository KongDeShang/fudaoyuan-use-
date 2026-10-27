/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 采集的**时钟**（批次八 · 10b）。
 *
 * ── 为什么钟摆摆在这里，而不是渲染层 ────────────────────────────────
 * 渲染进程的定时器会被 Chromium 节流：窗口一进后台，`setInterval` 最多
 * 一分钟一次；再久一点（Chrome 的 intensive throttling）能拖到一个小时一次。
 * 而"每天检查一次学校公告页"这件事，恰恰全发生在窗口不在前台的时候 ——
 * 用户开着这个应用去干别的，一天里没人会盯着它看。
 * 主进程的定时器不节流，所以钟摆在这里。
 *
 * ── 但这里**不做任何采集** ──────────────────────────────────────────
 * 它只发一个"到点了"，然后渲染层去决定哪些源该跑、抓回来的页面怎么解析。
 * 理由与 10a 那条一致：解析要真的 DOMParser / CSS 选择器，主进程这边没有；
 * 而"哪个源到期了"要读源自己的 lastChecked / intervalDays，那些数据在渲染层。
 * 两边各管自己有的东西，这条通道上跑的只有一个时间戳。
 *
 * ── 为什么是"每分钟一次"而不是"睡到下一个到期时刻" ──────────────────
 * 睡到点（setTimeout 到 lastChecked + intervalDays）看着更省，但它有三个坑：
 *   ① 每次源配置变化都要重算并重新武装，漏一次就是"定时器悄悄不响了"；
 *   ② 系统休眠唤醒后时钟跳跃，算好的时长会变成错的；
 *   ③ Node 的 setTimeout 超过 2^31-1 毫秒（约 24.8 天）会立刻触发 ——
 *      一个"每 30 天"的间隔正好踩在这条线上。
 * 每分钟醒来扫一遍"有没有到期的"，误差上限一分钟 —— 对一天一次的检查无意义，
 * 而上面三个坑一个都不用碰。醒来时没有到期的源，代价是一次空跑的 IPC 消息。
 */

/** 心跳间隔。一分钟足够准，也不至于让渲染层一直醒着 */
const TICK_MS = 60000

/**
 * 注册 `feeds:schedule` 与心跳。
 *
 * 武装 / 解除由渲染层说了算：它知道有没有开启自动检查的源、档位够不够
 * （基础版是"手动"档，不该有钟在走）。主进程这边只存一个布尔。
 *
 * @param {object} o
 * @param {{handle:(channel:string, fn:Function)=>void}} o.ipcMain 只需要 handle（理由同 feedbackIpc）
 * @param {Function} o.assertTrusted 来源校验（与其它通道共用那一份）
 * @param {Function} [o.getWindow] 取要推送的窗口；返回空则这一拍不发
 * @param {number} [o.tickMs] 测试用：把心跳间隔调小
 */
function registerFeedsSchedule({ ipcMain, assertTrusted, getWindow, tickMs = TICK_MS }) {
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null

  // 定时器**只在需要时存在**。用一个永远在跑、只是里面 if 一下的定时器更简单，
  // 但那意味着应用从启动到退出每秒都醒一次、只为看一眼开关 —— 而这个开关
  // 绝大多数时间是关的（基础版全部、标准版里没配源的）。
  function stop() {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  function start() {
    stop()
    timer = setInterval(() => {
      const win = getWindow ? getWindow() : null
      // 窗口没了就自己停下：继续空转没有意义，而且进程退出时定时器还可能
      // 拖住不让 Node 的事件循环结束
      if (!win || win.isDestroyed()) {
        stop()
        return
      }
      win.webContents.send('feeds:tick', { at: Date.now() })
    }, tickMs)
    // 定时器不该拖住进程退出
    if (timer.unref) timer.unref()
  }

  ipcMain.handle('feeds:schedule', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event, 'feeds:schedule')
    const p = payload || {}
    if (p.enabled) start()
    else stop()
    return { ok: true, armed: !!timer }
  })

  return { start, stop, isArmed: () => !!timer }
}

/** 心跳间隔也导出：渲染层要按它算"下一次大概什么时候"，测试也要用 */
module.exports = { registerFeedsSchedule, TICK_MS }
