/**
 * 自动检查的**开关与节流**（批次八 · 10b）。
 *
 * 把三件事收在一处：
 *   ① 什么时候该武装主进程那个钟（有没有开了自动检查的源、档位够不够）
 *   ② 钟响了之后跑哪些源（到期的那几个）
 *   ③ 同一时刻只跑一轮（抓取是异步的，钟一分钟一次，一次抓不完就会叠起来）
 *
 * 为什么不直接写在 App.vue 里：这三件事都要能被单独验。写在组件里，
 * "基础版不武装钟"只能靠打开界面看，而它恰恰是那种**看不太出来**的错 ——
 * 基础版的用户会看到界面上一切正常，只是学校公告悄悄不再被检查了。
 */
import { scheduleFeeds, onFeedTick } from '../ebridge'
import { runDueChecks, runAllChecks } from './runCheck'
import { validateRule } from './extract'

/**
 * 有没有"值得为之开钟"的源：开了自动检查**且**规则完整。
 *
 * 规则不完整的源不算 —— 它在 isDue 里也会被挡掉（那边同样调 validateRule），
 * 两处口径必须一致。这里单独判一次是为了不因为一条半成品源就白开一个钟。
 */
export function hasAutoSources(sources) {
  return (Array.isArray(sources) ? sources : []).some((s) => s && s.enabled && validateRule(s).ok)
}

/**
 * 造一个自动检查器。
 *
 * @param {object} o
 * @param {object} o.store            应用 store（读 feedSources，写 feedItems）
 * @param {Function} o.canAutoFetch   档位够不够（标准版+ 才 true）。基础版是
 *                                    `level:'manual'`：定时器不武装，「立即检查」照旧可用
 * @param {Function} [o.onSummary]    一轮跑完的回调，收 (summary, reason) ——
 *                                    reason ∈ 'arm'|'tick'|'manual'。分得开是因为
 *                                    **手动点的**那一次界面当场就把结果显示出来了，
 *                                    这时再弹一条提示等于同一件事说两遍。
 * @param {Function} [o.onError]      出错回调（不该发生，真发生了要看得见）
 * @param {number} [o.runOnArm]        武装时立刻先跑一轮（默认 true）。见下面说明。
 */
export function createFeedAutoCheck({ store, canAutoFetch, onSummary, onError, runOnArm = true }) {
  let unsubscribe = () => {}
  let running = false
  let armed = false
  let started = false

  /** 现在该不该有钟在走 */
  function shouldArm() {
    return !!canAutoFetch?.() && hasAutoSources(store.feedSources)
  }

  /**
   * 跑一轮。**同一时刻只有一轮**。
   *
   * 名单分两种，这是整条链上唯一的岔路：
   *   · `reason === 'manual'`（用户点了「立即检查」）→ 所有配好了的源，
   *     不看间隔也不看 enabled。按钮写着"立即"，就不该回一句"还没到期"。
   *   · 其余（心跳 / 刚武装）→ 只跑到期的，克制地不去锤别人的服务器。
   *
   * 重入守卫是必须的：一次抓取要几秒（网络），而心跳一分钟一次 —— 一个源
   * 配了 6 小时（最短档）本来不会重叠，但用户手点「立即检查」时可以叠在心跳上，
   * 那就等于对同一个地址同时发两次请求，还可能把同一批新条目算两遍。
   */
  async function run(reason = 'tick') {
    if (running) return null
    running = true
    try {
      const summary = reason === 'manual'
        ? await runAllChecks(store, Date.now())
        : await runDueChecks(store, Date.now())
      if (summary.ran && onSummary) onSummary(summary, reason)
      return summary
    } catch (err) {
      // 内部已经按颗兜住了失败，走到这里说明是更外层的错。
      // 不吞：吞掉的话"自动检查再也没跑过"就成了一个没有任何痕迹的事实。
      if (onError) onError(err)
      return null
    } finally {
      running = false
    }
  }

  /**
   * 重新算一次该不该有钟，并把结论同步给主进程。
   *
   * 源一变（新增 / 删除 / 改地址 / 拨开关）就要调它。**注意 disarm 是无条件的**：
   * 最后一条自动源被删掉、或者用户把开关关掉之后，钟必须停下来，
   * 否则它会一直每 60 秒推一次心跳，渲染层每次醒来发现没有到期的源又睡回去。
   */
  async function refresh() {
    const want = shouldArm()
    if (want === armed) return armed
    const r = await scheduleFeeds({ enabled: want })
    // 主进程说没武装上（web 模式、通道缺失）就照它说的记 —— 记成 true 会让界面
    // 显示"自动检查已开启"而实际上没有钟，正是这个功能最不该有的那种谎。
    armed = !!(r && r.armed)
    if (armed && runOnArm) run('arm')
    return armed
  }

  /** 订阅心跳并武装。调用方（App.vue）在挂载时调一次 */
  function start() {
    if (started) return
    started = true
    unsubscribe = onFeedTick(() => { run('tick') })
    refresh()
  }

  /** 退订并解除武装 */
  function stop() {
    started = false
    unsubscribe()
    unsubscribe = () => {}
    if (armed) {
      armed = false
      scheduleFeeds({ enabled: false }).catch(() => {})
    }
  }

  /** 「立即检查」：不看档位、不等心跳、不管间隔，用户点了一次就现在跑 */
  function checkNow() {
    return run('manual')
  }

  return { start, stop, refresh, checkNow, run, isArmed: () => armed, isRunning: () => running }
}
