/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 网络请求轨迹日志（network-diagnostics.jsonl）。
 *
 * 解决什么问题："AI 说连不上" / "授权校验失败" / "更新检查没反应" 这类反馈，
 * 光看错误码分不清是 DNS、TLS、超时、401 还是代理返回 502。这里只记**事实**：
 * 什么时候、请求了哪个端点、走到哪一阶段、耗时多少、返回什么状态。
 *
 * 刻意不记：
 *   · 请求/响应正文（里面必然有学生数据）；
 *   · 请求头（Authorization 就是凭据）；
 *   · 完整 URL 的查询串与路径参数 —— 路径按白名单保留已知段，其余替换成 :segment，
 *     查询串整个丢掉。这样"哪个接口挂了"看得见，"查的是哪个学生"看不见。
 *
 * 端点形如 `https://host/:segment/:segment` 时不要惊讶：那不是日志坏了，
 * 是上游把学生 id 放在了路径里，白名单外的段被替换掉了。
 */

const path = require('node:path')
const { createJsonlLog } = require('./jsonl-log')

const FILE_NAME = 'network-diagnostics.jsonl'
const DEFAULT_MAX_ENTRIES = 240
const DEFAULT_MAX_BYTES = 512 * 1024
const MAX_ENDPOINT_LENGTH = 280
const PHASES = new Set(['started', 'request_sent', 'response', 'completed', 'failed', 'aborted'])

const SAFE_PATH_SEGMENTS = new Set([
  'api', 'v1', 'v2', 'health', 'products', 'orders', 'licenses', 'activate', 'redeem',
  'refresh', 'deactivate', 'devices', 'updates', 'latest', 'feed', 'telemetry', 'events',
  'backups', 'sync', 'push', 'pull', 'conflicts', 'resolve', 'attachments', 'chunk',
  'complete', 'downloads', 'preview', 'stable', 'beta', 'ai', 'chat', 'completions',
  'messages', 'responses', 'transcribe', 'audio', 'source', 'models', 'verify', 'login',
  'logout', 'account', 'support', 'feedback', 'diagnostics', 'manifest', 'workspace'
])

/** @param {any} value */
function text(value) {
  return String(value == null ? '' : value).trim()
}

/** @param {any} length */
function randomHex(length) {
  const bytes = new Uint8Array(Math.max(4, Number(length) || 8))
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
}

/** @param {any} [prefix] */
function createRequestId(prefix) {
  return `${text(prefix) || 'req'}_${Date.now().toString(36)}_${randomHex(8)}`.slice(0, 96)
}

/** @param {any} value */
function hashText(value) {
  let hash = 2166136261
  for (const character of text(value)) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/** 外部传进来的 request_id 不信任：只接受自家前缀，其余散列成 external_xxxxxxxx */
/** @param {any} value */
function sanitizeRequestId(value) {
  const raw = text(value)
  if (!raw) return createRequestId()
  if (/^(?:req|srv|edu)_[a-z0-9_-]{4,90}$/i.test(raw)) return raw.slice(0, 96)
  return `external_${hashText(raw)}`
}

/** @param {any} value */
function sanitizeOperation(value) {
  return (text(value) || 'network.request').replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 80)
}

/** @param {any} value */
function sanitizeComponent(value) {
  return (text(value) || 'client').replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 40)
}

/** @param {any} value */
function safePathSegment(value) {
  let decoded = text(value)
  try {
    decoded = decodeURIComponent(decoded)
  } catch (_) {
    // 非法百分号编码：按原样判断
  }
  if (!decoded) return ''
  if (SAFE_PATH_SEGMENTS.has(decoded.toLowerCase())) return decoded.toLowerCase()
  if (/^v?\d+(?:\.\d+){1,3}$/i.test(decoded)) return decoded
  if (/^[a-z0-9_-]{1,12}$/i.test(decoded) && /^(?:x64|arm64|universal|json|yml|yaml|dmg|zip|exe|html)$/i.test(decoded)) {
    return decoded.toLowerCase()
  }
  return ':segment'
}

/** @param {any} value */
function sanitizeUrl(value) {
  const raw = text(value)
  if (!raw) return ''
  let parsed
  let absolute
  try {
    absolute = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(raw)
    parsed = new URL(raw, 'https://edu.local')
  } catch (_) {
    return '/:invalid'
  }
  const path = `/${String(parsed.pathname || '/')
    .split('/')
    .filter(Boolean)
    .map(safePathSegment)
    .join('/')}`.replace(/\/+/g, '/')
  const origin = parsed.protocol === 'file:' ? 'file://' : absolute ? `${parsed.protocol}//${parsed.host}` : ''
  return `${origin}${path === '/' ? '/' : path}`.slice(0, MAX_ENDPOINT_LENGTH)
}

const GENERIC_ERROR_CODES = {
  TIMEOUT: 'NETWORK_TIMEOUT',
  TIMED_OUT: 'NETWORK_TIMEOUT',
  ETIMEDOUT: 'NETWORK_TIMEOUT',
  ABORT: 'NETWORK_TIMEOUT',
  ABORTED: 'NETWORK_TIMEOUT',
  ABORTERROR: 'NETWORK_TIMEOUT'
}

/** @param {any} value */
function sanitizeErrorCode(value) {
  const raw = text(value && typeof value === 'object' ? value.code || value.name : value).toUpperCase()
  if ((/** @type {Record<string, string>} */ (GENERIC_ERROR_CODES))[raw]) return (/** @type {Record<string, string>} */ (GENERIC_ERROR_CODES))[raw]
  if (/^[A-Z][A-Z0-9_]{2,80}$/.test(raw)) return raw
  const detail = text(value && typeof value === 'object' ? value.message : value).toUpperCase()
  if (/ABORT|TIMEOUT|TIMED OUT/.test(detail)) return 'NETWORK_TIMEOUT'
  if (/TLS|SSL|CERTIFICATE/.test(detail)) return 'NETWORK_TLS_FAILED'
  if (/DNS|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|NETWORK|FETCH FAILED/.test(detail)) return 'NETWORK_UNAVAILABLE'
  return 'NETWORK_REQUEST_FAILED'
}

/**
 * @param {any} value
 * @param {any} min
 * @param {any} max
 */
function finiteNumber(value, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < min || number > max) return null
  return Math.round(number)
}

/**
 * 任意一条网络事件 → 可落盘的白名单形状。
 * 不在白名单里的字段一律丢弃（渲染层不可信）。
 * @param {any} input
 */
function sanitizeEvent(input) {
  const value = input && typeof input === 'object' ? input : {}
  const phase = PHASES.has(text(value.phase)) ? text(value.phase) : 'failed'
  const event = /** @type {Record<string, any>} */ ({
    timestamp: text(value.timestamp) || new Date().toISOString(),
    request_id: sanitizeRequestId(value.request_id),
    operation: sanitizeOperation(value.operation),
    transport: sanitizeComponent(value.transport || 'fetch'),
    endpoint: sanitizeUrl(value.endpoint || value.url || value.path),
    phase
  })
  const status = finiteNumber(value.status_code, 100, 599)
  const duration = finiteNumber(value.duration_ms, 0, 24 * 60 * 60 * 1000)
  const requestBytes = finiteNumber(value.request_bytes, 0, 1024 * 1024 * 1024)
  const responseBytes = finiteNumber(value.response_bytes, 0, 1024 * 1024 * 1024)
  if (status != null) event.status_code = status
  if (duration != null) event.duration_ms = duration
  if (requestBytes != null) event.request_bytes = requestBytes
  if (responseBytes != null) event.response_bytes = responseBytes
  if (value.error_code || phase === 'failed' || phase === 'aborted') {
    event.error_code = sanitizeErrorCode(value.error_code || value.error || value)
  }
  if (value.component) event.component = sanitizeComponent(value.component)
  return event
}

/**
 * @param {{userDataDir: string, filePath?: string, maxEntries?: number, maxBytes?: number}} options
 */
function createNetworkLog(options) {
  const opts = /** @type {Record<string, any>} */ (options || {})
  const directory = opts.filePath ? path.dirname(opts.filePath) : path.join(String(opts.userDataDir || ''), 'diagnostics', 'logs')
  const log = createJsonlLog({
    directory,
    fileName: path.basename(String(opts.filePath || FILE_NAME)),
    maxBytes: opts.maxBytes || DEFAULT_MAX_BYTES
  })
  const maxEntries = Math.max(20, Math.min(1000, Number(opts.maxEntries) || DEFAULT_MAX_ENTRIES))

  /** @param {any} input */
  function record(input) {
    const event = sanitizeEvent(input)
    log.append(event)
    return event
  }

  async function snapshot() {
    const rows = await log.read()
    return rows.slice(-maxEntries)
  }

  return {
    record,
    snapshot,
    sanitizeEvent,
    clear: log.clear,
    flush: log.flush,
    ensure: log.ensure,
    location: log.location,
    health: log.health
  }
}

module.exports = {
  FILE_NAME,
  DEFAULT_MAX_ENTRIES,
  DEFAULT_MAX_BYTES,
  SAFE_PATH_SEGMENTS,
  sanitizeEvent,
  sanitizeUrl,
  createNetworkLog,
  createRequestId
}
