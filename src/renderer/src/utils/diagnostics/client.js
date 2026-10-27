/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 诊断链路 · 渲染层客户端。
 *
 * 设计上只有一件事：把"渲染层发生了什么"交给主进程，由主进程统一脱敏、落盘。
 * 为什么不在渲染层脱敏：
 *   · 脱敏规则只能有一份。渲染层每个调用点自己洗一遍，早晚有一个点忘了
 *     （审计 S3 就是这么漏的：txt 那条路漏洗，而报告正文还印着"可安全发送"）；
 *   · 渲染层拿到的是原始 error.message，主进程拿到的是**同一份**输入，
 *     在唯一的地方洗、在唯一的地方写，责任边界才清楚。
 *
 * 与现有 rendererErrors.js 的关系：
 *   那个模块已经装了 window.error / unhandledrejection / Vue errorHandler，
 *   并保留最近 50 条。这里**不重复挂钩子**，只订阅它的新条目，转发给主进程。
 *   两套缓冲同时存在是刻意的：rendererErrors 用于"当前会话里出过什么错"，
 *   主进程日志用于"这台机器上出过什么错"（跨重启）。
 *
 * 桥：`window.electronAPI.diag`（preload 里新增，见 src/main/diag/README.md）。
 * 没有桥（网页版 / 单测）时退化为内存环形缓冲，绝不抛错。
 */

import { subscribeErrors } from '../rendererErrors'

const RING_MAX = 50
const SESSION_ID = `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`

/** @type {any[]} */
let ring = []
/** @type {{ getRoute: (() => string) | null, getVersion: (() => string) | null }} */
let contextProvider = { getRoute: null, getVersion: null }
/** @type {(() => void) | null} */
let unsubscribe = null
let installed = false

function bridge() {
  if (typeof window === 'undefined') return null
  const api = window.electronAPI
  return api && api.diag ? api.diag : null
}

function detectPlatform() {
  if (typeof window === 'undefined') return 'unknown'
  const api = window.electronAPI
  if (api && api.isElectron) return api.platform === 'darwin' ? 'darwin' : 'win32'
  return 'browser'
}

/**
 * 采集上下文。只收"环境"层面的信息，不收任何业务数据。
 * getRoute / getVersion 由调用方注入（避免这里 import vue-router / 打包常量）。
 *
 * @param {Record<string, any>} [overrides]
 */
export function captureContext(overrides) {
  const nav = /** @type {any} */ (typeof navigator !== 'undefined' ? navigator : {})
  const screenValue = typeof screen !== 'undefined' ? screen : null
  const timezone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    } catch (_) {
      return ''
    }
  })()
  const route = (() => {
    try {
      if (typeof contextProvider.getRoute === 'function') return String(contextProvider.getRoute() || '')
      if (typeof location !== 'undefined') return String(location.hash || location.pathname || '')
    } catch (_) {
      // 路由不可用（首帧、测试）
    }
    return ''
  })()
  const version = (() => {
    try {
      return typeof contextProvider.getVersion === 'function' ? String(contextProvider.getVersion() || '') : ''
    } catch (_) {
      return ''
    }
  })()
  return {
    feature: 'ui',
    operation: 'unknown',
    route,
    app_version: version,
    platform: detectPlatform(),
    arch: (nav.userAgentData && nav.userAgentData.architecture) || '',
    locale: nav.language || '',
    timezone,
    viewport: screenValue ? `${screenValue.width}x${screenValue.height}` : '',
    online: typeof nav.onLine === 'boolean' ? nav.onLine : undefined,
    session_id: SESSION_ID,
    ...(overrides || {})
  }
}

/**
 * 记一条错误。
 *
 * @param {{source?: string, message?: string, stack?: string, where?: string, time?: string, code?: string}} entry
 * @param {Record<string, any>} [extra] 额外上下文（feature / operation / route …）
 * @returns {Promise<{report_id?: string, report?: any, duplicated?: boolean} | null>}
 */
export async function recordDiagnosticError(entry, extra) {
  const value = entry && typeof entry === 'object' ? entry : { message: String(entry == null ? '' : entry) }
  const payload = {
    name: 'Error',
    message: String(value.message || ''),
    stack: String(value.stack || ''),
    code: value.code || '',
    context: captureContext({
      feature: value.source || 'ui',
      operation: value.where || value.source || 'ui.error',
      ...(extra || {})
    })
  }

  // 本地先留一份：主进程不可用时（网页版）这是唯一副本
  ring.unshift({ ...payload, time: value.time || new Date().toISOString() })
  if (ring.length > RING_MAX) ring = ring.slice(0, RING_MAX)

  const api = bridge()
  if (!api) return null
  try {
    return await api.error(payload)
  } catch (_) {
    return null
  }
}

/** 记一条非错误事件（慢保存、降级、重试…）
 * @param {any} event
 */
export async function recordDiagnosticEvent(event) {
  const value = event && typeof event === 'object' ? event : {}
  const api = bridge()
  if (!api) return null
  try {
    return await api.event({ ...value, level: value.level || 'info' })
  } catch (_) {
    return null
  }
}

/**
 * 装订阅：把 rendererErrors 的新条目转发给主进程。
 * 返回卸载函数；重复调用是幂等的。
 *
 * @param {{getRoute?: () => string, getVersion?: () => string, onReport?: (result: any) => void}} [options]
 */
export function installDiagnostics(options) {
  const opts = options || {}
  contextProvider = {
    getRoute: typeof opts.getRoute === 'function' ? opts.getRoute : null,
    getVersion: typeof opts.getVersion === 'function' ? opts.getVersion : null
  }
  if (installed) return () => {}
  installed = true
  unsubscribe = subscribeErrors((/** @type {any} */ entry) => {
    recordDiagnosticError(entry)
      .then((result) => {
        if (result && typeof opts.onReport === 'function') {
          try {
            opts.onReport(result)
          } catch (_) {
            // 订阅者自己的异常不能再回到错误链路（会形成回环）
          }
        }
      })
      .catch(() => {})
  })
  return () => {
    if (unsubscribe) unsubscribe()
    unsubscribe = null
    installed = false
  }
}

/** 当前会话里最近的错误（渲染层副本，不含脱敏 —— 只用于界面判断，不要外发） */
export function getRecentDiagnosticErrors() {
  return ring.map((item) => ({ ...item }))
}

/** 摘要：优先问主进程（跨重启），没有桥时退化成本地计数 */
export async function getDiagnosticSummary() {
  const api = bridge()
  if (api) {
    try {
      return await api.summary()
    } catch (_) {
      // 落到本地
    }
  }
  return { session_reports: ring.length, bridge: false }
}

/** 把最近一条错误排版成可复制文本（排版在主进程做） */
export async function formatLatestDiagnosticError() {
  const api = bridge()
  if (api) {
    try {
      return await api.format({ payload: ring[0] || null })
    } catch (_) {
      return ''
    }
  }
  return ''
}

/** 导出完整证据包（JSON）；没有桥时导出本地副本 */
export async function exportDiagnosticEvidence() {
  const api = bridge()
  if (api) {
    try {
      return await api.export()
    } catch (_) {
      // 落到本地
    }
  }
  return {
    kind: 'edu.diagnostics.evidence',
    schema_version: 1,
    exported_at: new Date().toISOString(),
    session_reports: ring.slice(),
    bridge: false
  }
}

/** 日志目录（主进程给绝对路径） */
export async function getDiagnosticLocation() {
  const api = bridge()
  if (!api) return null
  try {
    return await api.location()
  } catch (_) {
    return null
  }
}

/** 在文件管理器中打开日志目录 */
export async function openDiagnosticLogFolder() {
  const location = await getDiagnosticLocation()
  const target = location && location.evidence && location.evidence.directory
  const api = typeof window !== 'undefined' ? window.electronAPI : null
  if (!target || !api || !api.app || typeof api.app.openPath !== 'function') return false
  try {
    const result = await api.app.openPath(target)
    return !result || result.ok !== false
  } catch (_) {
    return false
  }
}

/** 清空本机诊断记录（主进程三份日志 + 内存） */
export async function clearDiagnosticEvidence() {
  ring = []
  const api = bridge()
  if (!api) return true
  try {
    return await api.clear()
  } catch (_) {
    return false
  }
}

export const DIAGNOSTIC_SESSION_ID = SESSION_ID
