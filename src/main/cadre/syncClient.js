/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班内同步的客户端：向对端发起 pair / push / pull。只走局域网，不信任 TLS。
 *
 * `requestJson` 注入 http 模块可测；上层只给 host+port+路径+载荷，不拼 URL 字符串。
 */

const http = require('http')
const { deriveKey, encryptEnvelope, decryptEnvelope } = require('./syncCrypto')

const DEFAULT_TIMEOUT_MS = 8000

/**
 * @param {{
 *   host:string, port:number, pathname:string, payload?:any,
 *   timeoutMs?:number, http?:any
 * }} options
 * @returns {Promise<{ok:boolean, status?:number, reason?:string, body?:any}>}
 */
function requestJson(options) {
  const httpModule = options.http || http
  const host = String(options.host || '')
  const port = Number(options.port) || 0
  const timeoutMs = Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS
  if (!host || !port) return Promise.resolve({ ok: false, reason: '缺少对端地址' })

  const payload = options.payload === undefined ? {} : options.payload
  const token = payload && payload.token
  const deviceId = payload && payload.deviceId
  // 有会话 token 就整包加密（B3-4）；pair / hello 这类握手阶段无 token，仍走明文。
  const key = token ? deriveKey(String(token)) : null
  const body = key
    ? Buffer.from(JSON.stringify({ deviceId, ...encryptEnvelope(key, payload) }), 'utf8')
    : Buffer.from(JSON.stringify(payload), 'utf8')

  return new Promise(resolve => {
    let settled = false
    const finish = (/** @type {any} */ value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const req = httpModule.request(
      { host, port, path: options.pathname, method: 'POST', timeout: timeoutMs,
        headers: { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length } },
      (/** @type {any} */ res) => {
        /** @type {Buffer[]} */
        const chunks = []
        res.on('data', (/** @type {Buffer} */ chunk) => chunks.push(chunk))
        res.on('end', () => {
          const raw = Buffer.concat(chunks)
          let parsed
          try {
            if (key && raw.length) {
              parsed = decryptEnvelope(key, JSON.parse(raw.toString('utf8')))
            } else {
              parsed = JSON.parse(raw.toString('utf8'))
            }
          } catch (_) {
            finish({ ok: false, status: res.statusCode, reason: '对端返回的不是有效 JSON' })
            return
          }
          finish({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, body: parsed })
        })
      }
    )
    req.on('timeout', () => { req.destroy(); finish({ ok: false, reason: '连接超时' }) })
    req.on('error', (/** @type {any} */ error) => {
      finish({ ok: false, reason: (error && error.message) || String(error) })
    })
    req.end(body)
  })
}

/** 节点向中枢配对：输入配对码，换回 token 与中枢身份。 */
/** @param {any} options */
function pairWith(options) {
  return requestJson({ ...options, pathname: '/pair' })
}

/** 把本机操作推给对端，返回 ack 与冲突。 */
/** @param {any} options */
function pushTo(options) {
  return requestJson({ ...options, pathname: '/push' })
}

/** 入班前打招呼：拿到中枢的 classId 与身份，决定怎么建工作区。 */
/** @param {any} options */
function hello(options) {
  return requestJson({ ...options, pathname: '/hello' })
}

/** 按游标向对端拉增量操作。 */
/** @param {any} options */
function pullFrom(options) {
  return requestJson({ ...options, pathname: '/pull' })
}

/** 拉对端的附件清单（按 sha256 去重后的元数据）。 */
/** @param {any} options */
function listAttachments(options) {
  return requestJson({ ...options, pathname: '/attachments/list' })
}

/** 按 sha256 取单个附件字节（base64）。 */
/** @param {any} options */
function getAttachment(options) {
  return requestJson({ ...options, pathname: '/attachments/get' })
}

/** 取附件大小（分块前先 stat）。 */
/** @param {any} options */
function statAttachment(options) {
  return requestJson({ ...options, pathname: '/attachments/stat' })
}

/** 按偏移取附件的一段字节（base64）。 */
/** @param {any} options */
function getAttachmentChunk(options) {
  return requestJson({ ...options, pathname: '/attachments/chunk' })
}

module.exports = {
  requestJson, pairWith, hello, pushTo, pullFrom,
  listAttachments, getAttachment, statAttachment, getAttachmentChunk
}
