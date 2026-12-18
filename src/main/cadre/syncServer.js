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
const crypto = require('crypto')
const {
  deriveKey, encryptEnvelope, decryptEnvelope, createSessionKeyCache
} = require('./syncCrypto')
const { normalizeOwnerRefs, pageManifest } = require('../../shared/syncManifest.mjs')
const { blobTransferCapabilities } = require('../../shared/blobTransferMode')
const { createBlobChunkHandler, createBlobUploadHandlers } = require('./syncBlobServer')

const MAX_BINARY_UPLOAD_BYTES = 4 * 1024 * 1024 + 4096
const MAX_SMALL_BLOB_BYTES = 256 * 1024
const MAX_SMALL_BLOB_ITEMS = 200
/** L-4：单次推送条数上限（渲染层一次 applyBatch 的合理规模）。 */
const MAX_PUSH_OPERATIONS = 500
const CORE_PROTOCOL_VERSION = 1

/** @param {any} v @returns {string} */
function text(v) {
  return String(v == null ? '' : v)
}

/** @param {any} value */
function protocolMajor(value) {
  const raw = String(value == null ? '' : value).trim()
  const major = Number.parseInt(raw.split('.')[0], 10)
  return Number.isFinite(major) ? major : 0
}

/**
 * 纯路由：把一次 HTTP 请求映射成响应。`deps` 提供业务事实。
 *
 * @param {{
 *   getIdentity: ()=> {deviceId:string, name?:string, isMonitor?:boolean},
 *   getClassId: ()=> string|null,
 *   getHead?: ()=> {count:number, updatedAt:string, lastOperationId:string},
 *   getActivity?: ()=> {active:boolean},
 *   pair: (body:any)=> Promise<any>|any,
 *   authorize: (body:any)=> Promise<any>|any,
 *   getSessionToken: (deviceId:string)=> string|null,
 *   requestNodeRole?: (input:any)=> Promise<any>|any,
 *   nodeRoleState?: (deviceId:string)=> Promise<any>|any,
 *   applyOperations: (operations:any[], sourceDeviceId:string)=> Promise<any>|any,
 *   operationsSince: (cursors:Record<string, number>)=> Promise<any>|any,
 *   operationsSincePage?: (cursors:Record<string, number>, options?:any)=> Promise<any>|any,
 *   recordServed?: (deviceId:string, served:Record<string, number>)=>any,
 *   listAttachments: ()=> Promise<any>|any,
 *   readAttachment: (sha256:string)=> Promise<any>|any,
 *   statAttachment?: (sha256:string)=> Promise<any>|any,
 *   readAttachmentChunk?: (sha256:string, offset:number, length:number)=> Promise<any>|any,
 *   getBlobState?: (sha256:string)=>any,
 *   writeBlobChunk?: (input:any)=>Promise<any>|any,
 *   registerBlobMetadata?: (input:any)=>Promise<any>|any,
 *   getBlobTransferMode?: ()=>string
 * }} deps
 * @param {{method?:string, url?:string, body?:any}} req
 * @returns {Promise<{status:number, body:any}>}
 */
async function routeRequest(deps, req) {
  const method = String((req && req.method) || 'GET').toUpperCase()
  const url = String((req && req.url) || '/')
  const pathname = url.split('?')[0].replace(/\/+$/, '') || '/'
  const body = req && req.body && typeof req.body === 'object' ? req.body : {}
  const transferMode = typeof deps.getBlobTransferMode === 'function'
    ? deps.getBlobTransferMode()
    : 'preview'
  if (pathname.startsWith('/v2/blobs/') && blobTransferCapabilities(transferMode).blobProtocol < 2) {
    return { status: 404, body: { ok: false, reason: '本端附件传输 v2 已关闭' } }
  }

  if (method === 'GET' && pathname === '/health') {
    return { status: 200, body: { ok: true, deviceId: deps.getIdentity().deviceId } }
  }

  if (method === 'POST' && pathname === '/hello') {
    const classId = deps.getClassId()
    if (body.classId && classId && body.classId !== classId) {
      return {
        status: 409,
        body: {
          ok: false,
          code: 'CLASS_MISMATCH',
          reason: '不同班级，拒绝连接：这台电脑的班级编号与对方不一致，请在本机「班内协作」里重新加入本班',
          classId,
          requestedClassId: text(body.classId)
        }
      }
    }
    // 缺省视作 v1，兼容旧客户端；明确带主版本时只接受相同主版本。
    const requestedProtocol = body.protocolVersion == null ? 1 : body.protocolVersion
    if (protocolMajor(requestedProtocol) !== CORE_PROTOCOL_VERSION) {
      return {
        status: 409,
        body: {
          ok: false,
          reason: '同步协议版本不兼容，请先更新另一台电脑',
          protocolVersion: CORE_PROTOCOL_VERSION,
          requestedProtocolVersion: requestedProtocol
        }
      }
    }
    const peer = deps.getIdentity()
    const capabilities = blobTransferCapabilities(transferMode)
    return {
      status: 200,
      body: {
        ok: true,
        peer,
        protocolVersion: CORE_PROTOCOL_VERSION,
        classId: classId || null,
        head: typeof deps.getHead === 'function' ? deps.getHead() : null,
        activity: typeof deps.getActivity === 'function' ? deps.getActivity() : { active: false },
        blobTransferMode: capabilities.mode,
        protocolVersions: capabilities.protocolVersions,
        blobProtocol: capabilities.blobProtocol,
        capabilities: capabilities.capabilities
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
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
    const operations = Array.isArray(body.operations) ? body.operations : []
    // L-4：单批上限 500 条，超出让发送方分批——否则渲染层 15s 超时会把整批判失败。
    if (operations.length > MAX_PUSH_OPERATIONS) {
      return {
        status: 413,
        body: {
          ok: false,
          code: 'PAGE_REQUIRED',
          reason: `单次最多推送 ${MAX_PUSH_OPERATIONS} 条，请分批推送`
        }
      }
    }
    const applied = await deps.applyOperations(operations, text(body.deviceId))
    // L-3：渲染层还没就绪时不要把「暂时不能应用」当成「数据有问题」，
    // 回 503 让对端退避重试，而不是 400 永久失败。
    if (applied && applied.ok === false && applied.code === 'renderer-not-ready') {
      return { status: 503, body: { ok: false, code: 'RENDERER_NOT_READY', reason: applied.reason || '对方界面还没准备好，请稍后重试' } }
    }
    return {
      status: 200,
      body: {
        ok: true,
        applied: applied.applied,
        ack: applied.operationIds || [],
        // S-3：被跳过的操作必须回给发送方，让它标已处理并进「未能同步」清单。
        skipped: Array.isArray(applied.skipped) ? applied.skipped : [],
        conflicts: applied.conflicts
      }
    }
  }

  if (method === 'POST' && pathname === '/pull') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
    const cursors = body.cursors && typeof body.cursors === 'object' ? body.cursors : {}
    const limit = Math.max(1, Math.min(500, Number(body.limit) || 300))
    const maxBytes = Math.max(16 * 1024, Number(body.maxBytes) || 512 * 1024)
    /** S-2：本页服务出去的最大序号按来源设备记账，供裁剪判定。 */
    const noteServed = (/** @type {any[]} */ operations) => {
      if (typeof deps.recordServed !== 'function') return
      /** @type {Record<string, number>} */
      const served = {}
      for (const operation of operations) {
        const origin = text(operation && operation.deviceId)
        const sequence = Number(operation && operation.sequence) || 0
        if (!origin || !sequence) continue
        served[origin] = Math.max(served[origin] || 0, sequence)
      }
      if (Object.keys(served).length) deps.recordServed(text(body.deviceId), served)
    }
    if (typeof deps.operationsSincePage === 'function') {
      const result = await deps.operationsSincePage(cursors, { limit, maxBytes })
      const operations = Array.isArray(result?.operations) ? result.operations : []
      noteServed(operations)
      return {
        status: 200,
        body: {
          ok: true,
          operations,
          hasMore: result?.hasMore === true,
          pageBytes: Number(result?.pageBytes) || 0
        }
      }
    }
    const operations = await deps.operationsSince(cursors)
    const page = []
    let bytes = 0
    for (const operation of Array.isArray(operations) ? operations : []) {
      const nextBytes = Buffer.byteLength(JSON.stringify(operation), 'utf8')
      if (page.length && bytes + nextBytes > maxBytes) break
      page.push(operation)
      bytes += nextBytes
      if (page.length >= limit) break
    }
    noteServed(page)
    return {
      status: 200,
      body: { ok: true, operations: page, hasMore: page.length < operations.length, pageBytes: bytes }
    }
  }

  if (method === 'POST' && pathname === '/node-role/request') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
    if (typeof deps.requestNodeRole !== 'function') {
      return { status: 501, body: { ok: false, reason: '本端不支持主节点接管' } }
    }
    const result = await deps.requestNodeRole({
      fromDeviceId: text(body.deviceId),
      fromName: text(body.name)
    })
    if (!result || result.ok === false) {
      return { status: 400, body: { ok: false, reason: (result && result.reason) || '申请失败' } }
    }
    return { status: 200, body: { ok: true, request: result.request, existing: result.existing === true } }
  }

  if (method === 'POST' && pathname === '/node-role/state') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
    if (typeof deps.nodeRoleState !== 'function') {
      return { status: 501, body: { ok: false, reason: '本端不支持主节点接管' } }
    }
    const request = await deps.nodeRoleState(text(body.deviceId))
    return { status: 200, body: { ok: true, request: request || null } }
  }

  if (method === 'POST' && pathname === '/v2/blobs/batch-download') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
    const items = Array.isArray(body.items) ? body.items.slice(0, MAX_SMALL_BLOB_ITEMS) : []
    const files = []
    const failed = []
    for (const item of items) {
      const sha256 = text(item?.sha256).toLowerCase()
      if (!/^[0-9a-f]{64}$/.test(sha256)) {
        failed.push({ sha256, reason: '附件 SHA 非法' })
        continue
      }
      const file = await deps.readAttachment(sha256)
      if (!file || file.ok !== true || !file.data) {
        failed.push({ sha256, reason: file?.reason || '附件不存在' })
        continue
      }
      const data = Buffer.from(String(file.data), 'base64')
      if (!data.length || data.length > MAX_SMALL_BLOB_BYTES) {
        failed.push({ sha256, reason: '文件超过小附件批量上限' })
        continue
      }
      files.push({
        sha256,
        bytes: data.length,
        name: text(item?.name || file.name),
        ext: text(item?.ext),
        ownerRefs: normalizeOwnerRefs(item),
        data: data.toString('base64')
      })
    }
    return { status: 200, body: { ok: true, files, failed } }
  }

  if (method === 'POST' && pathname === '/v2/blobs/batch-upload') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
    const items = Array.isArray(body.items) ? body.items.slice(0, MAX_SMALL_BLOB_ITEMS) : []
    const uploaded = []
    const failed = []
    for (const item of items) {
      const sha256 = text(item?.sha256).toLowerCase()
      if (!/^[0-9a-f]{64}$/.test(sha256)) {
        failed.push({ sha256, reason: '附件 SHA 非法' })
        continue
      }
      const data = Buffer.from(String(item?.data || ''), 'base64')
      if (!data.length || data.length > MAX_SMALL_BLOB_BYTES) {
        failed.push({ sha256, reason: '文件超过小附件批量上限' })
        continue
      }
      const actual = crypto.createHash('sha256').update(data).digest('hex')
      if (actual !== sha256) {
        failed.push({ sha256, reason: '附件 SHA 校验失败' })
        continue
      }
      const current = typeof deps.getBlobState === 'function' ? deps.getBlobState(sha256) : null
      if (current && current.status !== 'committed') {
        failed.push({ sha256, reason: 'RESUME_REQUIRED' })
        continue
      }
      const ownerRefs = normalizeOwnerRefs(item)
      const result = current?.status === 'committed'
        ? { ok: true, committed: true }
        : await deps.writeBlobChunk?.({
            sha256,
            totalBytes: data.length,
            chunkSize: data.length,
            offset: 0,
            sourceDeviceId: text(body.deviceId),
            fileId: text(item?.fileId),
            ownerType: ownerRefs[0]?.ownerType || '',
            ownerId: ownerRefs[0]?.ownerId || '',
            ownerRefs,
            name: text(item?.name),
            ext: text(item?.ext),
            data
          })
      if (!result || result.ok !== true || result.committed !== true) {
        failed.push({ sha256, reason: result?.reason || '批量落档失败' })
        continue
      }
      await deps.registerBlobMetadata?.({
        sha256,
        totalBytes: data.length,
        fileId: text(item?.fileId),
        ownerType: ownerRefs[0]?.ownerType || '',
        ownerId: ownerRefs[0]?.ownerId || '',
        ownerRefs,
        name: text(item?.name),
        ext: text(item?.ext),
        sourceDeviceId: text(body.deviceId)
      })
      uploaded.push({ sha256, bytes: data.length })
    }
    return { status: 200, body: { ok: failed.length === 0, uploaded, failed } }
  }

  if (method === 'POST' && pathname === '/attachments/list') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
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
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
    const item = await deps.readAttachment(text(body.sha256))
    if (!item || item.ok !== true) {
      return { status: 404, body: { ok: false, reason: (item && item.reason) || '附件不存在' } }
    }
    return { status: 200, body: item }
  }

  if (method === 'POST' && pathname === '/attachments/stat') {
    const auth = await deps.authorize(body)
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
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
    if (!auth.ok) return { status: 401, body: { ok: false, reason: auth.reason, code: auth.code || '' } }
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
  const transferMode = typeof options.deps.getBlobTransferMode === 'function'
    ? options.deps.getBlobTransferMode()
    : 'preview'
  const v2Enabled = blobTransferCapabilities(transferMode).blobProtocol >= 2
  const handleBlobChunk = createBlobChunkHandler({ deps: options.deps, keyCache: blobKeyCache })
  const blobUpload = createBlobUploadHandlers({ deps: options.deps, keyCache: blobKeyCache })

  const server = serverModule.createServer(async (/** @type {any} */ req, /** @type {any} */ res) => {
    /** @type {Buffer|null} */
    let responseKey = null
    try {
      const pathname = String(req.url || '').split('?')[0].replace(/\/+$/, '') || '/'
      if (!v2Enabled && pathname.startsWith('/v2/blobs/')) {
        const payload = Buffer.from(JSON.stringify({ ok: false, reason: '本端附件传输 v2 已关闭' }), 'utf8')
        res.writeHead(404, {
          'content-type': 'application/json; charset=utf-8',
          'content-length': String(payload.length)
        })
        res.end(payload)
        return
      }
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

module.exports = { routeRequest, readJsonBody, readRawBody, createSyncServer, CORE_PROTOCOL_VERSION }
