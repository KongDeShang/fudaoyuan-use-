/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 诊断套件（主进程侧入口）。
 *
 * 组装三件事：
 *   · errorRegistry —— 内存里最近 20 条结构化报告（去抖合并同指纹）；
 *   · errorLog      —— 全部报告追加到 error-evidence.jsonl；
 *   · networkLog / startupLog —— 网络与启动轨迹。
 *
 * 与现有模块的关系（**新增，不替换**）：
 *   · crashGuard.js     只管致命错误（未捕获异常 / 进程崩溃），写 crash-reports/；
 *   · diagnostics.js    只管导出时那份给人读的 txt；
 *   · diagnosticPackage 只管 zip；
 *   · 这里补上"每一条业务错误都留结构化痕迹"这一层，并给渲染层一个可靠出口。
 *
 * 目录统一落在 `userData/diagnostics/logs/`：
 *   feedbackIpc 的附件白名单只放行 `userData/diagnostics/`，所以把日志放进它的子目录，
 *   "附上诊断日志"就不需要再开新的放行口（也就不会有人顺手放行整个 userData）。
 */

const path = require('node:path')
const { createReport, normalizeReport, createRegistry, formatReportText, errorValue } = require('./error-report')
const { createErrorEvidenceLog } = require('./error-evidence-log')
const { createJsonlLog } = require('./jsonl-log')
const { createNetworkLog, sanitizeEvent } = require('./network-log')
const { createStartupLog } = require('./startup-log')
const { redactText, safeLabel, extractCode } = require('./redact')

/**
 * @param {{userDataDir: string, now?: () => Date, assertTrusted?: (event: any) => void}} options
 */
function createDiagnostics(options) {
  const opts = /** @type {Record<string, any>} */ (options || {})
  const userDataDir = String(opts.userDataDir || '')
  const clock = typeof opts.now === 'function' ? opts.now : () => new Date()
  const logsRoot = path.join(userDataDir, 'diagnostics', 'logs')
  const evidenceDir = path.join(logsRoot, '问题诊断日志')

  const registry = createRegistry({ max: 20, dedupeMs: 8000 })
  const errorLog = createErrorEvidenceLog({ directory: evidenceDir })
  const startupLog = createStartupLog({ directory: evidenceDir })
  const networkLog = createNetworkLog({ userDataDir })
  /* 非错误事件（慢保存、降级、重试…）单独一份文件：
     它们不是错误，塞进 error-evidence.jsonl 会让"这个版本有几个坑"的统计失真。 */
  const eventLog = createJsonlLog({ directory: evidenceDir, fileName: 'diagnostic-events.jsonl', maxBytes: 1024 * 1024 })

  /**
   * 记录一条错误（主进程自己调用，或经 IPC 由渲染层调用）。
   *
   * @param {any} payload 错误对象或 `{name,message,stack,code,context}`
   * @param {Record<string, any>} [context]
   * @returns {{report_id: string, report: any, duplicated: boolean}}
   */
  function recordError(payload, context) {
    const mergedContext = context || (payload && typeof payload === 'object' ? payload.context : null)
    const report = payload && payload.format === 'edu-error-report-1'
      ? normalizeReport(payload)
      : createReport(payload, mergedContext, { now: clock() })
    const stored = registry.record(report)
    errorLog.record(stored)
    return {
      report_id: stored.report_id,
      report: stored,
      duplicated: Number(stored.error && stored.error.occurrence_count) > 1
    }
  }

  /** 渲染层要"复制错误现场"时用：不落盘，只排版 */
  /** @param {any} payload @param {any} context */
  function formatError(payload, context) {
    const report = payload && payload.format === 'edu-error-report-1'
      ? normalizeReport(payload)
      : createReport(payload, context || (payload && payload.context), { now: clock() })
    return formatReportText(report)
  }

  /** 一条非错误事件（慢保存、降级、重试…） */
  const eventLines = []
  /** @param {any} event */
  function recordEvent(event) {
    const value = event && typeof event === 'object' ? event : {}
    const row = {
      recorded_at: clock().toISOString(),
      level: ['debug', 'info', 'warn', 'error'].includes(String(value.level || '')) ? String(value.level) : 'info',
      feature: safeLabel(value.feature, 80),
      operation: safeLabel(value.operation || value.event, 96),
      code: safeLabel(extractCode(value) || value.code, 96),
      message: redactText(value.message, 800),
      duration_ms: Number.isFinite(Number(value.duration_ms)) ? Math.max(0, Math.round(Number(value.duration_ms))) : null
    }
    eventLines.unshift(row)
    if (eventLines.length > 200) eventLines.length = 200
    eventLog.append(row)
    return row
  }

  /** 一次性导出（诊断包/反馈附件用） */
  async function exportBundle() {
    await Promise.all([errorLog.flush(), networkLog.flush(), startupLog.flush(), eventLog.flush()])
    return {
      kind: 'edu.diagnostics.evidence',
      schema_version: 1,
      exported_at: clock().toISOString(),
      session_reports: registry.list(),
      error_evidence: await errorLog.read(),
      network: await networkLog.snapshot(),
      startup: await startupLog.read(),
      events: await eventLog.read(),
      files: {
        error_evidence: errorLog.location(),
        network: networkLog.location(),
        startup: startupLog.location(),
        events: eventLog.location()
      }
    }
  }

  async function clear() {
    registry.clear()
    eventLines.length = 0
    await Promise.all([errorLog.clear(), networkLog.clear(), startupLog.clear(), eventLog.clear()])
    return true
  }

  return {
    recordError,
    formatError,
    recordEvent,
    recordNetwork: networkLog.record,
    recordStartup: startupLog.record,
    exportBundle,
    clear,
    summary: () => ({
      session_reports: registry.size(),
      error_log: errorLog.health(),
      network: networkLog.health(),
      startup: startupLog.health(),
      events: eventLog.health()
    }),
    location: () => ({
      root: logsRoot,
      evidence: errorLog.location(),
      network: networkLog.location(),
      startup: startupLog.location(),
      events: eventLog.location()
    }),
    /* 底层实例留给测试与特殊场景 */
    registry,
    errorLog,
    networkLog,
    startupLog
  }
}

/**
 * 注册 IPC。通道前缀 `diag:`。
 *
 * 契约（渲染层侧，见 src/renderer/src/utils/diagnostics/client.js）：
 *   diag:error            {payload, context} → {report_id, report, duplicated}
 *   diag:error-format     {payload, context} → string（可直接复制）
 *   diag:event            {level, feature, operation, code, message, duration_ms}
 *   diag:network          event → sanitized event
 *   diag:network-snapshot → event[]
 *   diag:startup          trace → sanitized trace
 *   diag:summary          → summary()
 *   diag:location         → location()
 *   diag:export           → bundle
 *   diag:clear            → true
 *
 * @param {{ipcMain: any, kit: ReturnType<typeof createDiagnostics>, assertTrusted?: (event: any) => void}} options
 */
function registerDiagnosticsIpc(options) {
  const opts = /** @type {Record<string, any>} */ (options || {})
  const ipcMain = opts.ipcMain
  const kit = opts.kit
  if (!ipcMain || !kit) throw new Error('DIAGNOSTICS_IPC_OPTIONS_REQUIRED')
  const trusted = typeof opts.assertTrusted === 'function' ? opts.assertTrusted : () => {}
  const handle = (/** @type {any} */ channel, /** @type {any} */ fn) => {
    ipcMain.handle(channel, async (/** @type {any} */ event, /** @type {any[]} */ ...args) => {
      trusted(event)
      return fn(...args)
    })
  }

  handle('diag:error', (/** @type {any} */ input) => {
    const value = input && typeof input === 'object' ? input : {}
    return kit.recordError(value.payload || value, value.context)
  })
  handle('diag:error-format', (/** @type {any} */ input) => {
    const value = input && typeof input === 'object' ? input : {}
    return kit.formatError(value.payload || value, value.context)
  })
  handle('diag:event', (/** @type {any} */ input) => kit.recordEvent(input))
  handle('diag:network', (/** @type {any} */ input) => kit.recordNetwork(input))
  handle('diag:network-snapshot', () => kit.networkLog.snapshot())
  handle('diag:startup', (/** @type {any} */ input) => kit.recordStartup(input))
  handle('diag:summary', () => kit.summary())
  handle('diag:location', () => kit.location())
  handle('diag:export', () => kit.exportBundle())
  handle('diag:clear', () => kit.clear())

  return kit
}

module.exports = {
  createDiagnostics,
  registerDiagnosticsIpc,
  // 便于主进程其他模块直接生成/排版报告（无需持有 kit）
  createReport,
  normalizeReport,
  formatReportText,
  errorValue,
  sanitizeEvent
}
