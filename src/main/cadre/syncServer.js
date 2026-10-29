/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班内同步的局域网 HTTP 传输（ADR-011）：hello / pair / push / pull。
 *
 * 路由 `routeRequest` 是纯函数，业务依赖全部注入，可脱离网络直接测；
 * `createSyncServer` 只负责把 node:http 的请求粘到同一个路由上。
 * 传输不经过公网：默认只绑 0.0.0.0 的局域网端口，且每一次数据交换都要
 * 重新校验 classId + token + 撤销状态，不信任上一次握手。
 */

const http = require('http')
const {
  deriveKey, encryptEnvelope, decryptEnvelope, createSessionKeyCache
} = require('./syncCrypto')
const { pageManifest } = require('../../shared/syncManifest')
const { createBlobChunkHandler, createBlobUploadHandlers } = require('./syncBlobServer')

const MAX_BINARY_UPLOAD_BYTES = 4 * 1024 * 1024 + 4096

/** @param {any} v @returns {string} */
function text(v) {
  return String(v == null ? '' : v)
}

/**
 * 纯路由：把一次 HTTP 请求映射成响应。`deps` 提供业务事实。
 *
 * @param {{
 *   getIdentity: ()=> {deviceId:string, name?:string, isMonitor?:boolean},
 *   getClassId: ()=> string|null,
 *   pair: (body:any)=> Promise<any>|any,
 *   authorize: (body:any)=> Promise<any>|any,
 *   getSessionToken: (deviceId:string)=> string|null,
 *   applyOperations: (operations:any[], sourceDeviceId:string)=> Promise<any>|any,
 *   operationsSince: (cursors:Record<string, number>)=> Promise<any>|any,
 *   listAttachments: ()=> Promise<any>|any,
 *   readAttachment: (sha256:string)=> Promise<any>|any,
 *   statAttachment?: (sha256:string)=> Promise<any>|any,
 *   readAttachmentChunk?: (sha256:string, offset:number, length:number)=> Promise<any>|any
 * }} deps
 * @param {{method?:string, url?:string, body?:any}} req
 * @returns {Promise<{status:number, body:any}>}
 */
async function routeRequest(deps, req) {
  const method = String((req && req.method) || 'GET').toUpperCase()
  const url = String((req && req.url) || '/')
  const pathname = url.split('?')[0].replace(/\/+$/, '') || '/'
  const body = req && req.body && typeof req.body === 'object' ? req.body : {}

  if (method === 'GET' && pathname === '/health') {
    return { status: 200, body: { ok: true, deviceId: deps.getIdentity().deviceId } }
  }

  if (method === 'POST' && pathname === '/hello') {
    const classId = deps.getClassId()
    if (body.classId && classId && body.classId !== classId) {
      return { status: 409, body: { ok: false, reason: '不同班级，拒绝连接' } }
    }
    const peer = deps.getIdentity()
    return {
      status: 200,
      body: {
        ok: true,
        peer,
        classId: classId || null,
        protocolVersions: [1, 2],
        capabilities: ['resume-v2', 'blob-offer-v2', 'background-sync-v2']
      }
    }
  }

  if (method === 'POST' && pathname === '/pair') {
    const result = await deps.pair(body)
    if (!result.ok) return { status: 401, body: { ok: false, reason: result.reason || '配对失败' } }
    return { status: 200, body: { ok: true, token: result.token, hub: result.hub } }
  }

  if (method === 'POST' && pathname === '/push') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason } }
    const operations = Array.isArray(body.operations) ? body.operations : []
    const applied = await deps.applyOperations(operations, text(body.deviceId))
    return {
      status: 200,
      body: {
        ok: true,
        applied: applied.applied,
        ack: applied.operationIds,
        conflicts: applied.conflicts
      }
    }
  }

  if (method === 'POST' && pathname === '/pull') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason } }
    const cursors = body.cursors && typeof body.cursors === 'object' ? body.cursors : {}
    const operations = await deps.operationsSince(cursors)
    const limit = Math.max(1, Math.min(500, Number(body.limit) || 300))
    const maxBytes = Math.max(16 * 1024, Number(body.maxBytes) || 512 * 1024)
    const page = []
    let bytes = 0
    for (const operation of Array.isArray(operations) ? operations : []) {
      const nextBytes = Buffer.byteLength(JSON.stringify(operation), 'utf8')
      if (page.length && bytes + nextBytes > maxBytes) break
      page.push(operation)
      bytes += nextBytes
      if (page.length >= limit) break
    }
    return {
      status: 200,
      body: { ok: true, operations: page, hasMore: page.length < operations.length, pageBytes: bytes }
    }
  }

  if (method === 'POST' && pathname === '/attachments/list') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason } }
    const manifest = await deps.listAttachments()
    const page = pageManifest(manifest, {
      cursor: Number(body.cursor) || 0,
      limit: Number(body.limit) || 200,
      maxBytes: Number(body.maxBytes) || 256 * 1024
    })
    return {
      status: 200,
      body: {
        ok: true,
        protocol: 2,
        entries: page.entries,
        manifest: page.entries,
        nextCursor: page.nextCursor,
        manifestVersion: page.manifestVersion
      }
    }
  }

  if (method === 'POST' && pathname === '/attachments/get') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason } }
    const item = await deps.readAttachment(text(body.sha256))
    if (!item || item.ok !== true) {
      return { status: 404, body: { ok: false, reason: (item && item.reason) || '附件不存在' } }
    }
    return { status: 200, body: item }
  }

  if (method === 'POST' && pathname === '/attachments/stat') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason } }
    if (typeof deps.statAttachment !== 'function') {
      return { status: 404, body: { ok: false, reason: '本端不支持附件 stat' } }
    }
    const item = await deps.statAttachment(text(body.sha256))
    if (!item || item.ok !== true) {
      return { status: 404, body: { ok: false, reason: (item && item.reason) || '附件不存在' } }
    }
    return { status: 200, body: item }
  }

  if (method === 'POST' && pathname === '/attachments/chunk') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason } }
    if (typeof deps.readAttachmentChunk !== 'function') {
      return { status: 404, body: { ok: false, reason: '本端不支持附件分块' } }
    }
    const chunk = await deps.readAttachmentChunk(text(body.sha256), Number(body.offset), Number(body.length))
    if (!chunk || chunk.ok !== true) {
      return { status: 404, body: { ok: false, reason: (chunk && chunk.reason) || '附件分块读取失败' } }
    }
    return { status: 200, body: chunk }
  }

  return { status: 404, body: { ok: false, reason: '未知端点' } }
}

/**
 * 从 node:http 的 IncomingMessage 读 JSON body（限制大小）。
 * @param {any} req
 * @param {number} maxBytes
 * @returns {Promise<any>}
 */
function readJsonBody(req, maxBytes = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = []
    let size = 0
    req.on('data', (/** @type {Buffer} */ chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

/** @param {any} req @param {number} maxBytes */
function readRawBody(req, maxBytes = 4 * 1024 * 1024 + 64) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = []
    let size = 0
    req.on('data', (/** @type {Buffer} */ chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/**
 * 绑定局域网 HTTP 服务。`deps` 与 routeRequest 相同，`http` 可注入便于测试。
 *
 * @param {{
 *   deps: any,
 *   host?: string,
 *   port?: number,
 *   http?: any,
 *   onListening?: (address:any)=>void,
 *   onError?: (error:any)=>void
 * }} options
 */
function createSyncServer(options) {
  const serverModule = options.http || http
  const host = options.host || '0.0.0.0'
  const port = Number(options.port) || 0
  const blobKeyCache = createSessionKeyCache()
  const handleBlobChunk = createBlobChunkHandler({ deps: options.deps, keyCache: blobKeyCache })
  const blobUpload = createBlobUploadHandlers({ deps: options.deps, keyCache: blobKeyCache })

  const server = serverModule.createServer(async (/** @type {any} */ req, /** @type {any} */ res) => {
    /** @type {Buffer|null} */
    let responseKey = null
    try {
      const pathname = String(req.url || '').split('?')[0].replace(/\/+$/, '') || '/'
      if (req.method === 'GET' && pathname === '/v2/blobs/chunk') {
        const chunkResult = await handleBlobChunk(req.headers || {})
        if (Buffer.isBuffer(chunkResult.body)) {
          res.writeHead(chunkResult.status, /** @type {any} */ (chunkResult).headers || {})
          res.end(chunkResult.body)
        } else {
          const payload = Buffer.from(JSON.stringify(chunkResult.body), 'utf8')
          res.writeHead(chunkResult.status, {
            'content-type': 'application/json; charset=utf-8',
            'content-length': String(payload.length)
          })
          res.end(payload)
        }
        return
      }
      if (req.method === 'GET' && pathname === '/v2/blobs/state') {
        const stateResult = await blobUpload.state(req.headers || {})
        const payload = Buffer.from(JSON.stringify(stateResult.body), 'utf8')
        res.writeHead(stateResult.status, {
          'content-type': 'application/json; charset=utf-8',
          'content-length': String(payload.length)
        })
        res.end(payload)
        return
      }
      if (req.method === 'POST' && pathname === '/v2/blobs/chunk') {
        const packet = await readRawBody(req, MAX_BINARY_UPLOAD_BYTES)
        const uploadResult = await blobUpload.chunk(req.headers || {}, packet)
        const payload = Buffer.from(JSON.stringify(uploadResult.body), 'utf8')
        res.writeHead(uploadResult.status, {
          'content-type': 'application/json; charset=utf-8',
          'content-length': String(payload.length)
        })
        res.end(payload)
        return
      }
      let body = {}
      if (req.method === 'POST') {
        const raw = await readJsonBody(req)
        if (raw && raw.v === 2 && raw.deviceId) {
          // B3-4：加密请求按 deviceId 查会话 token 解密，认证在解密后仍由 routeRequest 走一遍。
          const token = options.deps.getSessionToken(String(raw.deviceId))
          if (!token) {
            res.writeHead(401, { 'content-type': 'application/json; charset=utf-8' })
            res.end(Buffer.from(JSON.stringify({ ok: false, reason: '设备未配对' }), 'utf8'))
            return
          }
          responseKey = deriveKey(String(token))
          body = decryptEnvelope(responseKey, raw)
        } else {
          body = raw
        }
      }
      const result = await routeRequest(options.deps, { method: req.method, url: req.url, body })
      const outBody = responseKey ? encryptEnvelope(responseKey, result.body) : result.body
      const payload = Buffer.from(JSON.stringify(outBody), 'utf8')
      res.writeHead(result.status, { 'content-type': 'application/json; charset=utf-8' })
      res.end(payload)
    } catch (error) {
      const message = (error && error.message) || String(error)
      const outBody = responseKey
        ? encryptEnvelope(responseKey, { ok: false, reason: message })
        : { ok: false, reason: message }
      const payload = Buffer.from(JSON.stringify(outBody), 'utf8')
      res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' })
      res.end(payload)
    }
  })

  return {
    server,
    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, host, () => {
          const address = server.address()
          if (options.onListening) options.onListening(address)
          resolve(address)
        })
      })
    },
    close() {
      return new Promise(resolve => server.close(() => resolve(null)))
    },
    forgetToken(/** @type {string} */ token) {
      return blobKeyCache.delete(token)
    }
  }
}

module.exports = { routeRequest, readJsonBody, readRawBody, createSyncServer }
