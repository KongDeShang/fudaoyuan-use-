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
  encryptBinaryChunk, decryptBinaryChunk, signChunkContext
} = require('./syncCrypto')
const { normalizeOwnerRefs } = require('../../shared/syncManifest.mjs')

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
 *   sha256:string, offset:number, length:number, totalBytes?:number, chunkSize?:number,
 *   fileId?:string, ownerType?:string, ownerId?:string, name?:string, ext?:string,
 *   timeoutMs?:number, http?:any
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
    totalBytes: Number(options.totalBytes) || 0,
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
    'x-ew-total': String(context.totalBytes),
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

/** @param {any} options @param {{offset?:number,length?:number,totalBytes?:number}} range */
function blobRequest(options, range = {}) {
  const name = String(options.name || '')
  const ownerRefs = normalizeOwnerRefs({
    ownerType: options.ownerType,
    ownerId: options.ownerId,
    ownerRefs: options.ownerRefs
  })
  const ownerRefsJson = ownerRefs.length ? JSON.stringify(ownerRefs) : ''
  const context = {
    classId: String(options.classId || ''),
    deviceId: String(options.deviceId || ''),
    sha256: String(options.sha256 || '').toLowerCase(),
    offset: Number(range.offset) || 0,
    length: Number(range.length) || 0,
    totalBytes: Number(range.totalBytes) || 0,
    chunkSize: Number(options.chunkSize) || 0,
    fileId: String(options.fileId || ''),
    ownerType: ownerRefs[0]?.ownerType || '',
    ownerId: ownerRefs[0]?.ownerId || '',
    ownerRefsJson,
    name,
    ext: String(options.ext || ''),
    nonce: crypto.randomBytes(12).toString('hex')
  }
  if (!options.token || !context.deviceId || !context.classId || !/^[0-9a-f]{64}$/.test(context.sha256)
    || !context.totalBytes) {
    return { ok: false, reason: '附件请求参数不完整' }
  }
  const key = keyCache.get(String(options.token))
  return {
    ok: true,
    context,
    key,
    headers: {
      'x-ew-device-id': context.deviceId,
      'x-ew-class-id': context.classId,
      'x-ew-sha256': context.sha256,
      'x-ew-offset': String(context.offset),
      'x-ew-length': String(context.length),
      'x-ew-total': String(context.totalBytes),
      'x-ew-chunk-size': String(context.chunkSize),
      'x-ew-file-id': context.fileId,
      'x-ew-owner-type': context.ownerType,
      'x-ew-owner-id': context.ownerId,
      'x-ew-owner-refs-b64': ownerRefs.length
        ? Buffer.from(ownerRefsJson, 'utf8').toString('base64url')
        : '',
      'x-ew-name-b64': Buffer.from(context.name, 'utf8').toString('base64url'),
      'x-ew-ext': context.ext,
      'x-ew-nonce': context.nonce,
      'x-ew-signature': signChunkContext(key, context)
    }
  }
}

/** @param {any} options */
function getBlobRemoteState(options) {
  const prepared = blobRequest(options, { totalBytes: options.totalBytes })
  if (!prepared.ok) return Promise.resolve(prepared)
  const httpModule = options.http || http
  return new Promise((resolve) => {
    const req = httpModule.request({
      host: String(options.host || ''),
      port: Number(options.port) || 0,
      path: '/v2/blobs/state',
      method: 'GET',
      timeout: Number(options.timeoutMs) || 15000,
      agent: httpModule === http ? keepAliveAgent : undefined,
      headers: prepared.headers
    }, (/** @type {any} */ res) => {
      const chunks = /** @type {Buffer[]} */ ([])
      res.on('data', (/** @type {Buffer} */ chunk) => chunks.push(chunk))
      res.on('end', () => {
        const raw = Buffer.concat(chunks)
        if (res.statusCode !== 200) {
          resolve({ ok: false, status: res.statusCode, reason: `HTTP ${res.statusCode}` })
          return
        }
        try {
          resolve({
            ok: true,
            status: 200,
            body: decryptEnvelope(prepared.key, JSON.parse(raw.toString('utf8')))
          })
        } catch (_) {
          resolve({ ok: false, reason: '附件状态响应无效' })
        }
      })
    })
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, reason: '连接超时' }) })
    req.on('error', (/** @type {any} */ error) => resolve({ ok: false, reason: (error && error.message) || String(error) }))
    req.end()
  })
}

/** @param {any} options */
function uploadBlobChunk(options) {
  const prepared = blobRequest(options, {
    offset: options.offset,
    length: options.data.length,
    totalBytes: options.totalBytes
  })
  if (!prepared.ok) return Promise.resolve(prepared)
  const packet = encryptBinaryChunk(prepared.key, options.data, {
    ...prepared.context,
    direction: 'request'
  })
  const httpModule = options.http || http
  return new Promise((resolve) => {
    const req = httpModule.request({
      host: String(options.host || ''),
      port: Number(options.port) || 0,
      path: '/v2/blobs/chunk',
      method: 'POST',
      timeout: Number(options.timeoutMs) || 30000,
      agent: httpModule === http ? keepAliveAgent : undefined,
      headers: {
        ...prepared.headers,
        'content-type': 'application/octet-stream',
        'content-length': String(packet.length)
      }
    }, (/** @type {any} */ res) => {
      const chunks = /** @type {Buffer[]} */ ([])
      res.on('data', (/** @type {Buffer} */ chunk) => chunks.push(chunk))
      res.on('end', () => {
        const raw = Buffer.concat(chunks)
        if (res.statusCode !== 200) {
          resolve({ ok: false, status: res.statusCode, reason: `HTTP ${res.statusCode}` })
          return
        }
        try {
          resolve({
            ok: true,
            status: 200,
            body: decryptEnvelope(prepared.key, JSON.parse(raw.toString('utf8')))
          })
        } catch (_) {
          resolve({ ok: false, reason: '上传响应无效' })
        }
      })
    })
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, reason: '连接超时' }) })
    req.on('error', (/** @type {any} */ error) => resolve({ ok: false, reason: (error && error.message) || String(error) }))
    req.end(packet)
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

/** A-3b-2：副节点向主节点发起接管申请。 */
/** @param {any} options */
function requestNodeRole(options) {
  return requestJson({ ...options, pathname: '/node-role/request' })
}

/** A-3b-2：申请方轮询申请状态。 */
/** @param {any} options */
function getNodeRoleState(options) {
  return requestJson({ ...options, pathname: '/node-role/state' })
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

/** @param {any} options */
function downloadSmallBlobs(options) {
  return requestJson({ ...options, pathname: '/v2/blobs/batch-download' })
}

/** @param {any} options */
function uploadSmallBlobs(options) {
  return requestJson({ ...options, pathname: '/v2/blobs/batch-upload' })
}

module.exports = {
  requestJson, pairWith, hello, pushTo, pullFrom,
  requestNodeRole, getNodeRoleState,
  listAttachments, getAttachment, statAttachment, getAttachmentChunk,
  getBlobChunkBinary, getBlobRemoteState, uploadBlobChunk,
  downloadSmallBlobs, uploadSmallBlobs, forgetSessionKey
}
