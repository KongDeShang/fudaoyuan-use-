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
const crypto = require('crypto')
const {
  createSessionKeyCache, encryptEnvelope, decryptEnvelope,
  decryptBinaryChunk, signChunkContext
} = require('./syncCrypto')

const DEFAULT_TIMEOUT_MS = 8000
const keyCache = createSessionKeyCache()
const keepAliveAgent = new http.Agent({ keepAlive: true, maxSockets: 6, maxFreeSockets: 2, scheduling: 'lifo' })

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
  const key = token ? keyCache.get(String(token)) : null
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
        agent: httpModule === http ? keepAliveAgent : undefined,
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

/**
 * v2 二进制附件分块。鉴权参数在签名头中，token 不上线。
 * @param {{
 *   host:string, port:number, deviceId:string, classId:string, token:string,
 *   sha256:string, offset:number, length:number, timeoutMs?:number, http?:any
 * }} options
 */
function getBlobChunkBinary(options) {
  const httpModule = options.http || http
  const host = String(options.host || '')
  const port = Number(options.port) || 0
  const sha256 = String(options.sha256 || '').toLowerCase()
  const offset = Number(options.offset)
  const length = Number(options.length)
  const context = {
    classId: String(options.classId || ''),
    deviceId: String(options.deviceId || ''),
    sha256,
    offset,
    length,
    nonce: crypto.randomBytes(12).toString('hex')
  }
  if (!host || !port || !options.token || !context.deviceId || !context.classId
    || !/^[0-9a-f]{64}$/.test(sha256) || !Number.isInteger(offset) || offset < 0
    || !Number.isInteger(length) || length <= 0) {
    return Promise.resolve({ ok: false, reason: '分块请求参数不完整' })
  }
  const key = keyCache.get(String(options.token))
  const headers = {
    accept: 'application/octet-stream',
    'x-ew-device-id': context.deviceId,
    'x-ew-class-id': context.classId,
    'x-ew-sha256': sha256,
    'x-ew-offset': String(offset),
    'x-ew-length': String(length),
    'x-ew-nonce': context.nonce,
    'x-ew-signature': signChunkContext(key, context)
  }
  return new Promise((resolve) => {
    let settled = false
    const finish = (/** @type {any} */ value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const req = httpModule.request({
      host,
      port,
      path: '/v2/blobs/chunk',
      method: 'GET',
      timeout: Number(options.timeoutMs) || 30000,
      agent: httpModule === http ? keepAliveAgent : undefined,
      headers
    }, (/** @type {any} */ res) => {
      const chunks = /** @type {Buffer[]} */ ([])
      res.on('data', (/** @type {Buffer} */ chunk) => chunks.push(chunk))
      res.on('end', () => {
        const raw = Buffer.concat(chunks)
        if (res.statusCode !== 200) {
          let reason = `HTTP ${res.statusCode}`
          try { reason = JSON.parse(raw.toString('utf8')).reason || reason } catch (_) {}
          finish({ ok: false, status: res.statusCode, reason })
          return
        }
        try {
          const data = decryptBinaryChunk(key, raw, { ...context, direction: 'response' })
          const chunkSha = crypto.createHash('sha256').update(data).digest('hex')
          const expectedSha = String(res.headers['x-ew-chunk-sha256'] || '')
          if (expectedSha && chunkSha !== expectedSha) {
            finish({ ok: false, status: 422, reason: '分块校验失败' })
            return
          }
          finish({
            ok: true,
            status: 200,
            data,
            offset: Number(res.headers['x-ew-offset']),
            bytes: Number(res.headers['x-ew-bytes']),
            total: Number(res.headers['x-ew-total']),
            chunkSha256: chunkSha
          })
        } catch (_) {
          finish({ ok: false, status: res.statusCode, reason: '分块解密失败' })
        }
      })
    })
    req.on('timeout', () => { req.destroy(); finish({ ok: false, reason: '连接超时' }) })
    req.on('error', (/** @type {any} */ error) => finish({ ok: false, reason: (error && error.message) || String(error) }))
    req.end()
  })
}

/** @param {string} token */
function forgetSessionKey(token) {
  return keyCache.delete(String(token || ''))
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
  listAttachments, getAttachment, statAttachment, getAttachmentChunk,
  getBlobChunkBinary, forgetSessionKey
}
