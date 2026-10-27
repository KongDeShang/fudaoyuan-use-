/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 启动性能轨迹（startup-performance.jsonl）。
 *
 * 为什么单独一类日志：用户说的"打开很慢"几乎都不是 bug，而是某个集合太大、
 * 某次迁移在重跑、或磁盘在同步。错误日志里看不到这些 —— 它们不抛异常。
 * 这里把启动拆成阶段（stage）与操作（operation），每段带耗时，事后再看
 * 一眼就知道慢在哪一段。
 *
 * 只记耗时与计数，不记内容：`records` 是"这个集合有多少条"，不是"有哪些条"。
 */

const path = require('node:path')
const { createJsonlLog } = require('./jsonl-log')
const { bounded, redactText } = require('./redact')

const FILE_NAME = 'startup-performance.jsonl'
const LINE_FORMAT = 'edu-startup-performance-log-1'
const TRACE_FORMAT = 'edu-startup-trace-1'
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024

/** @param {any} value */
function number(value) {
  return Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0
}

/** 细节只允许计数与短标识，不允许任何数组/对象透传 */
/** @param {any} input */
function sanitizeDetails(input) {
  const value = /** @type {Record<string, any>} */ (input && typeof input === 'object' && !Array.isArray(input) ? input : {})
  /** @type {Record<string, any>} */
  const output = {}
  for (const key of ['collection', 'category', 'error_code']) {
    if (value[key] != null && value[key] !== '') output[key] = bounded(value[key], 120)
  }
  for (const key of ['records', 'bytes', 'collections', 'items', 'pending']) {
    if (Number.isFinite(Number(value[key]))) output[key] = number(value[key])
  }
  return output
}

/** @param {any} input */
function sanitizeRow(input) {
  const value = input && typeof input === 'object' ? input : {}
  return {
    id: bounded(value.id, 120),
    label: redactText(value.label, 120),
    status: bounded(value.status, 24),
    duration_ms: number(value.duration_ms),
    details: sanitizeDetails(value.details)
  }
}

/**
 * 一条启动轨迹 → 可落盘形状。渲染层/主进程都可以交过来，白名单收口在这里。
 */
/** @param {any} input */
function sanitizeTrace(input) {
  const value = input && typeof input === 'object' ? input : {}
  const rows = (/** @type {any} */ source) => (Array.isArray(source) ? source : []).slice(0, 120).map(sanitizeRow)
  return {
    format: TRACE_FORMAT,
    trace_id: bounded(value.trace_id, 128),
    session_id: bounded(value.session_id, 128),
    recorded_at: bounded(value.recorded_at, 40) || new Date().toISOString(),
    app_version: bounded(value.app_version, 48),
    platform: bounded(value.platform, 32),
    status: bounded(value.status, 24),
    elapsed_ms: number(value.elapsed_ms),
    slow_threshold_ms: number(value.slow_threshold_ms),
    stalled_threshold_ms: number(value.stalled_threshold_ms),
    current_stage: bounded(value.current_stage, 120),
    current_stage_label: redactText(value.current_stage_label, 120),
    phases: rows(value.phases),
    operations: rows(value.operations),
    details: sanitizeDetails(value.details)
  }
}

/**
 * @param {{directory: string, maxBytes?: number, fs?: any, path?: any}} options
 */
function createStartupLog(options) {
  const opts = /** @type {Record<string, any>} */ (options || {})
  const log = createJsonlLog({
    directory: opts.directory,
    fileName: FILE_NAME,
    maxBytes: opts.maxBytes || DEFAULT_MAX_BYTES,
    fs: opts.fs,
    path: opts.path
  })

  /** @param {any} trace */
  function record(trace) {
    const safe = sanitizeTrace(trace)
    log.append({ format: LINE_FORMAT, recorded_at: new Date().toISOString(), trace: safe })
    return safe
  }

  async function read() {
    const rows = await log.read()
    return rows.filter((row) => row && row.format === LINE_FORMAT && row.trace).map((row) => row.trace)
  }

  return {
    record,
    read,
    clear: log.clear,
    flush: log.flush,
    ensure: log.ensure,
    location: log.location,
    health: log.health,
    sanitizeTrace
  }
}

module.exports = {
  FILE_NAME,
  LINE_FORMAT,
  TRACE_FORMAT,
  DEFAULT_MAX_BYTES,
  sanitizeTrace,
  createStartupLog,
  startupLogDirectory(/** @type {any} */ userDataDir) {
    return path.join(String(userDataDir || ''), 'diagnostics', 'logs', '问题诊断日志')
  }
}
