/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 结构化错误报告（诊断链路的核心契约）。
 *
 * 与现有 diagnostics.js 的分工：
 *   · diagnostics.js 是**给人读的 txt**：环境、目录占用、最近错误，贴进聊天窗口；
 *   · 这里是**给机器聚合的 JSON**：错误码 + 稳定指纹 + 上下文，用于"同一个 bug
 *     出现几次、在哪台机器、从哪个页面"。两者并存，不是替换关系。
 *
 * 三条纪律：
 *   1. 白名单出字段。输入可以来自渲染层（不可信），输出只含这里列出的键；
 *      没列出的字段不会因为"顺手带过来"而落进日志。
 *   2. 所有自由文本过 redactText；栈只留前 12 行。
 *   3. 指纹只由"码 + 功能 + 操作 + 路由 + 脱敏后消息"决定 —— 时间、机器、会话
 *      都不进指纹，否则永远聚不到一起。
 *
 * 设计来源：同类产品里"错误现场"可复制、可导出、可自动上报的那套约定。
 * 本文件是按其契约重写、并接到本项目现有脱敏层上的实现，不是逐行搬用。
 */

const {
  MAX_TEXT,
  MAX_STACK_LINES,
  bounded,
  redactText,
  safeLabel,
  safeId,
  safePlatform,
  safeVersion,
  safeViewport,
  extractCode,
  fingerprint
} = require('./redact')

const REPORT_FORMAT = 'edu-error-report-1'
const REPORT_VERSION = 1

/**
 * 任何被 throw 的东西 → {name, message, stack, status, server_message}。
 *
 * @param {any} input
 * @returns {{name:string, message:string, stack:string, status:number, server_message:string}}
 */
function errorValue(input) {
  if (input instanceof Error) {
    const value = /** @type {any} */ (input)
    return {
      name: String(value.name || 'Error'),
      message: String(value.message || ''),
      stack: String(value.stack || ''),
      status: Number(value.status || value.statusCode) || 0,
      server_message: String(value.server_message || value.serverMessage || '')
    }
  }
  if (input && typeof input === 'object') {
    return {
      name: String(input.name || 'Error'),
      message: String(input.message || ''),
      stack: String(input.stack || ''),
      status: Number(input.status || input.statusCode) || 0,
      server_message: String(input.server_message || input.serverMessage || '')
    }
  }
  return { name: 'Error', message: String(input == null ? '' : input), stack: '', status: 0, server_message: '' }
}

/** @param {any} value */
function safeStatus(value) {
  const status = Number(value)
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0
}

/** @param {any} value */
function safeStack(value) {
  return String(value || '')
    .split(/\r?\n/)
    .slice(0, MAX_STACK_LINES)
    .map((line) => redactText(line, 360))
    .filter(Boolean)
    .join('\n')
}

/** 错误链（cause）最多 3 层：再深的信息量很低，反而把报告撑长 */
/** @param {any} input */
function safeCauses(input) {
  const causes = []
  let current = input && typeof input === 'object' ? input.cause : null
  for (let depth = 0; current && depth < 3; depth += 1) {
    const value = errorValue(current)
    causes.push({
      name: safeLabel(value.name, 80) || 'Error',
      code: extractCode(value) || 'UNCLASSIFIED_ERROR',
      message: redactText(value.message, 500)
    })
    current = current && typeof current === 'object' ? current.cause : null
  }
  return causes
}

/**
 * 上下文白名单。渲染层可以传很多，这里只收这些。
 *
 * 故意**不收**：学生 id/姓名/学号、业务记录内容、附件路径、模型 Key、
 * 工作区绝对路径（相对路径也不收 —— 目录名可能就是班级名）。
 *
 * @param {any} context
 * @returns {Record<string, any>}
 */
function normalizeContext(context) {
  const value = context && typeof context === 'object' ? context : {}
  return {
    feature: safeLabel(value.feature, 80),
    operation: safeLabel(value.operation, 96),
    route: safeLabel(value.route, 96),
    app_version: safeVersion(value.app_version || value.appVersion),
    platform: safePlatform(value.platform),
    arch: safeLabel(value.arch, 24),
    locale: safeLabel(value.locale || value.language, 24),
    timezone: safeLabel(value.timezone, 64),
    viewport: safeViewport(value.viewport),
    online: value.online === true ? 'online' : value.online === false ? 'offline' : 'unknown',
    session_id: safeLabel(value.session_id || value.sessionId, 128),
    request_id: safeLabel(value.request_id || value.requestId, 128),
    build_channel: safeLabel(value.build_channel || value.channel, 32)
  }
}

/**
 * 生成一份报告。
 *
 * @param {any} input 错误对象，或渲染层交来的 `{name,message,stack,code,...}`
 * @param {Record<string, any>} [context] 上下文（见 normalizeContext）
 * @param {{now?: Date, reportId?: string, createdAt?: string}} [options]
 */
function createReport(input, context, options) {
  const opts = options || {}
  const error = errorValue(input)
  const safeMessage = redactText(error.message || error, MAX_TEXT)
  const code = extractCode(input) || extractCode(error) || 'UNCLASSIFIED_ERROR'
  const causes = safeCauses(input)
  const safeContext = normalizeContext(context)
  const createdAt = bounded(opts.createdAt, 40) || (opts.now || new Date()).toISOString()

  return {
    format: REPORT_FORMAT,
    schema_version: REPORT_VERSION,
    report_id: safeId(opts.reportId, 'err'),
    created_at: createdAt,
    error: {
      name: safeLabel(error.name, 80) || 'Error',
      code,
      message: safeMessage,
      fingerprint: fingerprint(code, safeContext, safeMessage),
      occurrence_count: 1,
      last_seen_at: createdAt,
      cause_code: causes.length ? causes[0].code : '',
      cause_message: causes.length ? causes[0].message : '',
      http_status: safeStatus(error.status),
      server_message: redactText(error.server_message, 600),
      stack: safeStack(error.stack),
      causes
    },
    context: safeContext
  }
}

/**
 * 把"已经是报告形状"的输入重新过一遍白名单。
 *
 * 用途：渲染层交上来的、磁盘上读回来的、以及未来从旧版本迁移的报告 ——
 * 都不能假设它已经干净。保留合法的 report_id / created_at / occurrence_count。
 *
 * @param {any} input
 */
function normalizeReport(input) {
  const value = input && typeof input === 'object' ? input : {}
  const report = createReport(value.error || value, value.context, {
    reportId: value.report_id,
    createdAt: value.created_at
  })
  const occurrence = Number(value.error && value.error.occurrence_count)
  if (Number.isFinite(occurrence) && occurrence > 1) {
    report.error.occurrence_count = Math.min(9999, Math.round(occurrence))
  }
  report.error.last_seen_at = bounded(value.error && value.error.last_seen_at, 40) || report.created_at
  return report
}

/**
 * 短时间内的同指纹重复 → 合并计数。
 *
 * 为什么按指纹而不是 report_id：一次模板报错会连刷几十条，同一个 id 不会重复，
 * 但指纹相同。合并窗口取 8 秒（比一次渲染抖动长、比用户重试短）。
 */
/** @param {any} options */
function createRegistry(options) {
  const opts = options || {}
  const max = Math.max(1, Number(opts.max) || 20)
  const dedupeMs = Math.max(0, Number(opts.dedupeMs) || 8000)
  /** @type {any[]} */
  let recent = []

  /** @param {any} report */
  function record(report) {
    const now = Date.now()
    const index = recent.findIndex((item) => {
      const age = now - Date.parse(item.created_at || 0)
      return item.error
        && report.error
        && item.error.fingerprint === report.error.fingerprint
        && age >= 0
        && age <= dedupeMs
    })
    if (index >= 0) {
      const previous = recent[index]
      const merged = {
        ...previous,
        error: {
          ...previous.error,
          occurrence_count: Math.max(1, Number(previous.error.occurrence_count) || 1) + 1,
          last_seen_at: new Date().toISOString()
        }
      }
      recent.splice(index, 1)
      recent.unshift(merged)
      return merged
    }
    recent.unshift(report)
    if (recent.length > max) recent = recent.slice(0, max)
    return report
  }

  return {
    record,
    list: () => recent.map((item) => ({ ...item, error: { ...item.error } })),
    clear: () => {
      recent = []
    },
    size: () => recent.length
  }
}

/**
 * 可复制/可粘贴的纯文本版（给"复制错误现场"按钮用）。
 *
 * 与 diagnostics.js 的区别：那条路是整机体检，这里是**单个故障**，
 * 所以必须有 report_id、错误码、指纹、调用位置。
 *
 * @param {any} input
 */
function formatReportText(input) {
  const report = input && input.format === REPORT_FORMAT ? normalizeReport(input) : createReport(input.error || input, input && input.context)
  const lines = [
    '辅导员工作平台 · 错误诊断',
    `报告编号: ${report.report_id}`,
    `发生时间(UTC): ${report.created_at}`,
    `应用版本: ${report.context.app_version}`,
    `平台: ${report.context.platform} ${report.context.arch}`.trim(),
    `功能: ${report.context.feature || 'unknown'}`,
    `操作: ${report.context.operation || 'unknown'}`,
    `页面: ${report.context.route || 'unknown'}`,
    `会话编号: ${report.context.session_id || '无'}`,
    `请求编号: ${report.context.request_id || '无'}`,
    `网络: ${report.context.online}`,
    `错误码: ${report.error.code}`,
    `指纹: ${report.error.fingerprint}`,
    `重复次数: ${report.error.occurrence_count}`,
    `错误类型: ${report.error.name}`,
    `错误信息: ${report.error.message || '无可用信息'}`
  ]
  if (report.error.http_status) lines.push(`HTTP 状态: ${report.error.http_status}`)
  if (report.error.server_message) lines.push(`服务端信息: ${report.error.server_message}`)
  if (report.error.causes.length) {
    lines.push('错误链:')
    report.error.causes.forEach((cause, index) => {
      lines.push(`${index + 1}. ${cause.code} | ${cause.message || cause.name}`)
    })
  }
  if (report.error.stack) lines.push('调用位置:', report.error.stack)
  lines.push('', '隐私说明: 本报告已自动脱敏，不含学生资料正文、附件内容或完整凭据。')
  return bounded(lines.join('\n'), 16000)
}

module.exports = {
  REPORT_FORMAT,
  REPORT_VERSION,
  createReport,
  normalizeReport,
  createRegistry,
  formatReportText,
  normalizeContext,
  errorValue
}
