/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 网络请求轨迹（渲染层）。
 *
 * 记什么：端点（主进程按白名单清洗路径）、阶段、状态码、耗时、字节数、错误码。
 * 不记什么：请求/响应正文、请求头、查询串 —— 这三样里任何一样都可能带着
 * 学生数据或凭据。所以这里只报"事实"，清洗与落盘都在主进程。
 *
 * 两种用法，按侵入程度选：
 *   · `tracedFetch(url, opts, meta)`：只包这一次请求（推荐，AI / 授权 / 更新各走各的）；
 *   · `installNetworkTrace()`：包全局 fetch（排查"不知道谁在发请求"时用，
 *     上线版本不建议常开 —— 多一层包装就多一处可能与三方库不兼容）。
 */

import { recordDiagnosticEvent } from './client'

function bridge() {
  if (typeof window === 'undefined') return null
  const api = window.electronAPI
  return api && api.diag ? api.diag : null
}

/** @param {any} prefix */
function requestId(prefix) {
  return `${prefix || 'req'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

/** @param {any} value */
function byteLength(value) {
  if (value == null) return null
  try {
    if (typeof value === 'string') return new TextEncoder().encode(value).byteLength
    if (typeof ArrayBuffer !== 'undefined' && (value instanceof ArrayBuffer || ArrayBuffer.isView(value))) return value.byteLength
    if (typeof Blob !== 'undefined' && value instanceof Blob) return value.size
  } catch (_) {
    return null
  }
  return null
}

/** @param {any} response */
function contentLength(response) {
  try {
    const value = response && response.headers && response.headers.get('content-length')
    const size = Number(value)
    return Number.isFinite(size) && size >= 0 ? Math.round(size) : null
  } catch (_) {
    return null
  }
}

/** @param {any} event */
async function send(event) {
  const api = bridge()
  if (!api) return
  try {
    await api.network(event)
  } catch (_) {
    // 轨迹是尽力而为：记录失败不能影响请求本身
  }
}

/**
 * 包一次 fetch：开始、完成/失败各记一条。
 *
 * @param {string} url
 * @param {RequestInit} [options]
 * @param {{operation?: string, component?: string, fetchImpl?: Function}} [meta]
 */
export async function tracedFetch(url, options, meta) {
  const opts = meta || {}
  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : typeof fetch === 'function' ? fetch : null
  if (!fetchImpl) throw new Error('NETWORK_FETCH_UNAVAILABLE')
  const id = requestId('req')
  const started = Date.now()
  const base = {
    request_id: id,
    operation: opts.operation || 'network.request',
    component: opts.component || 'renderer',
    transport: 'fetch',
    endpoint: String(url || ''),
    request_bytes: byteLength(options && options.body)
  }
  await send({ ...base, phase: 'started' })
  try {
    const response = await fetchImpl(url, options)
    await send({
      ...base,
      phase: 'completed',
      status_code: response && response.status,
      duration_ms: Date.now() - started,
      response_bytes: contentLength(response)
    })
    // 非 2xx 也是一条事实：单独补一条 failed，便于按错误码聚合
    if (response && (response.status < 200 || response.status >= 400)) {
      await send({
        ...base,
        phase: 'failed',
        status_code: response.status,
        duration_ms: Date.now() - started,
        error_code: `HTTP_${response.status}`
      })
    }
    return response
  } catch (error) {
    await send({
      ...base,
      phase: 'failed',
      duration_ms: Date.now() - started,
      error_code: error && (error.code || error.name) ? String(error.code || error.name) : 'NETWORK_REQUEST_FAILED'
    })
    throw error
  }
}

/**
 * 包全局 fetch。返回卸载函数。
 *
 * @param {{fetchImpl?: Function, filter?: (url: string) => boolean}} [options]
 */
export function installNetworkTrace(options) {
  const opts = options || {}
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return () => {}
  const original = window.fetch
  const filter = typeof opts.filter === 'function' ? opts.filter : null
  const wrapped = (/** @type {any} */ input, /** @type {any} */ init) => {
    const url = typeof input === 'string' ? input : input && input.url ? String(input.url) : ''
    if (filter && !filter(url)) return original.call(window, input, init)
    return tracedFetch(url, init, { fetchImpl: original, operation: 'network.request', component: 'global-fetch' })
  }
  window.fetch = wrapped
  return () => {
    if (window.fetch === wrapped) window.fetch = original
  }
}

/** 让业务层可以在失败时补一条带错误码的记录（不重复 URL 清洗） */
export function recordNetworkFailure(/** @type {any} */ error, /** @type {any} */ meta) {
  const value = meta || {}
  return recordDiagnosticEvent({
    level: 'warn',
    feature: value.feature || 'network',
    operation: value.operation || 'network.request',
    code: String((error && (error.code || error.name)) || 'NETWORK_REQUEST_FAILED'),
    message: String((error && error.message) || error || '')
  }).catch(() => {})
}
