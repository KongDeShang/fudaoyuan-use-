// @ts-check

/**
 * 轻量性能采样（B5-1）：主进程周期记录内存水位到诊断日志。
 *
 * 只采 rss / heapUsed 两个数，频率低（默认 5 分钟）、不阻塞退出（timer.unref），
 * 是「远程排查卡顿时有个内存基线」用的，不是精确实时监控。
 */

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000

/** @returns {{feature:string, operation:string, level:string, code:string, message:string, duration_ms:null}} */
function memorySample() {
  const m = process.memoryUsage()
  return {
    feature: 'performance',
    operation: 'memory-sample',
    level: 'info',
    code: 'heap',
    message: `rss ${Math.round(m.rss / 1024 / 1024)}MB · heap ${Math.round(m.heapUsed / 1024 / 1024)}MB`,
    duration_ms: null
  }
}

/**
 * @param {(event:any)=>void} recordEvent
 * @param {{intervalMs?: number}} [options]
 */
function startPerfSampler(recordEvent, options = {}) {
  const record = typeof recordEvent === 'function' ? recordEvent : () => {}
  const intervalMs = Math.max(60 * 1000, Number(options.intervalMs) || DEFAULT_INTERVAL_MS)
  /** @type {ReturnType<typeof setInterval>|null} */
  let timer = null

  function sample() {
    try { record(memorySample()) } catch (_) { /* 采样失败不打断任何业务 */ }
  }

  function start() {
    sample()
    timer = setInterval(sample, intervalMs)
    if (timer && typeof timer.unref === 'function') timer.unref()
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  return { start, stop, sample }
}

module.exports = { startPerfSampler, memorySample }
