/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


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
import { scheduleFeeds, onFeedTick, onNetChanged } from '../ebridge'
import { runDueChecks, runAllChecks } from './runCheck'
import { validateRule } from './extract'

/**
 * 有没有"值得为之开钟"的源：开了自动检查**且**规则完整。
 *
 * 规则不完整的源不算 —— 它在 isDue 里也会被挡掉（那边同样调 validateRule），
 * 两处口径必须一致。这里单独判一次是为了不因为一条半成品源就白开一个钟。
 */
/** @param {any[]} sources */
export function hasAutoSources(sources) {
  return (Array.isArray(sources) ? sources : []).some((s) => s && s.enabled && validateRule(s).ok)
}

/**
 * 造一个自动检查器。
 *
 * @param {object} o
 * @param {Record<string, any>} o.store appStore（要读 feedSources）            应用 store（读 feedSources，写 feedItems）
 * @param {Function} o.canAutoFetch   档位够不够（标准版+ 才 true）。基础版是
 *                                    `level:'manual'`：定时器不武装，「立即检查」照旧可用
 * @param {Function} [o.onSummary]    一轮跑完的回调，收 (summary, reason) ——
 *                                    reason ∈ 'arm'|'tick'|'manual'。分得开是因为
 *                                    **手动点的**那一次界面当场就把结果显示出来了，
 *                                    这时再弹一条提示等于同一件事说两遍。
 * @param {Function} [o.onError]      出错回调（不该发生，真发生了要看得见）
 * @param {boolean} [o.runOnArm]       武装时立刻先跑一轮（默认 true）。见下面说明。
 *   （这里原先写的是 `{number}` —— 类型与默认值 `true` 对不上，是类型检查指出来的。）
 * @param {Function} [o.netEnabled]   现在是「连接外部网络」开着吗（批次八 · 8B）。
 *   ⚠️ 说明**不能紧跟着以「开头**：TS 7 的 JSDoc 扫描器在「带方括号的参数名」之后
 *   遇到全角左括号会报 `TS1127 Invalid character`（字节是干净的 UTF-8，纯粹是它的扫描规则）。
 *   前面那行空出来的字数不是排版，就是为了绕开它。
 *                                    默认恒真 = 不管，没接开关的调用方行为不变。
 * @param {Function} [o.ensureNet]    用户刚点了「立即检查」时先问一次开关。
 *                                    默认恒真。**后台路径绝不许调它**（见 run）。
 */
export function createFeedAutoCheck({
  store,
  canAutoFetch,
  onSummary,
  onError,
  runOnArm = true,
  netEnabled = () => true,
  ensureNet = async () => true
}) {
  let unsubscribe = () => {}
  let running = false
  let armed = false
  let started = false
  /**
   * 最近一次"因为外部网络关着而跳过"的时刻（0 = 没跳过）。
   *
   * 存在的理由是**资讯页那句说明**：开关关着时自动检查会停下来，如果界面
   * 什么都不说，用户看到的就是"自动检查开着，但永远不抓"——一个没有任何
   * 解释的不工作。有这个标记，页面就能说清"是外部网络关着，去打开就好"。
   */
  let lastSkip = 0
  /** 退订 net:changed（开关一打开就补跑一轮，见 start） */
  let offNet = () => {}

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
    // ⚠️ `running = true` 必须在**任何 await 之前**。
    // 「连接外部网络」那一步要 `await ensureNet()`（弹窗、IPC），只要它在
    // `running = true` 前面，守卫就漏了：用户连点两下「立即检查」，第一下
    // 停在弹窗上、第二下看到 running 仍是 false，于是对同一个地址同时发两次
    // 请求，还可能把同一批新条目算两遍。下面那个 finally 覆盖所有提前返回。
    running = true
    try {
      // 「连接外部网络」关着时的两条岔路（批次八 · 8B）。
      //
      // 判据是 **reason**，不是"谁调的"：手动那一次是用户当场按的按钮，
      // 问一句、允许「只这一次」都合情合理；后台那两次（心跳、刚武装）没有人
      // 在旁边看着，弹出模态框既打扰又可能一直挂着，所以一律**跳过**。
      //
      // 跳过时**不写 lastChecked** —— 于是开关一打开，那些源仍然是"到期"的，
      // 下一轮就全部补上。写进去的话它们会平白等一个检查间隔。
      if (reason === 'manual') {
        if (!(await ensureNet('feed'))) return null
      } else if (!netEnabled()) {
        lastSkip = Date.now()
        return null
      }
      lastSkip = 0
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
    // 开关一打开就补跑一轮（批次八 · 8B）：关着的那段时间里心跳一直在跳过，
    // 而 `lastChecked` 没被动过 —— 所以这一轮会把欠下的检查一次性补上，
    // 而不是让用户白等一个检查间隔。
    offNet = onNetChanged(() => {
      if (netEnabled()) run('tick')
    })
    refresh()
  }

  /** 退订并解除武装 */
  function stop() {
    started = false
    unsubscribe()
    unsubscribe = () => {}
    offNet()
    offNet = () => {}
    if (armed) {
      armed = false
      scheduleFeeds({ enabled: false }).catch(() => {})
    }
  }

  /** 「立即检查」：不看档位、不等心跳、不管间隔，用户点了一次就现在跑 */
  function checkNow() {
    return run('manual')
  }

  return {
    start,
    stop,
    refresh,
    checkNow,
    run,
    isArmed: () => armed,
    isRunning: () => running,
    /** 最近一次因为外部网络关着而跳过的时刻（0 = 没跳过）。资讯页那句说明用它。 */
    lastSkipAt: () => lastSkip
  }
}
