/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const crypto = require('crypto')
const { normalizeOwnerRefs } = require('../../shared/syncManifest.mjs')
const {
  createSessionKeyCache,
  encryptEnvelope,
  encryptBinaryChunk,
  decryptBinaryChunk,
  verifyChunkContext
} = require('./syncCrypto')

/** @param {number} ttlMs @param {number} maxEntries */
function createReplayGuard(ttlMs = 5 * 60 * 1000, maxEntries = 2000) {
  /** @type {Map<string, Map<string, number>>} */
  const byDevice = new Map()
  return {
    /** @param {string} deviceId @param {string} nonce */
    accept(deviceId, nonce) {
      const key = String(deviceId || '')
      const value = String(nonce || '')
      if (!key || !value) return false
      const now = Date.now()
      let entries = byDevice.get(key)
      if (!entries) {
        entries = new Map()
        byDevice.set(key, entries)
      }
      for (const [item, at] of entries) {
        if (now - at <= ttlMs) break
        entries.delete(item)
      }
      if (entries.has(value)) return false
      entries.set(value, now)
      while (entries.size > maxEntries) entries.delete(String(entries.keys().next().value))
      return true
    }
  }
}

/** @param {number} windowMs @param {number} maxRequests */
function createRequestLimiter(windowMs = 10_000, maxRequests = 120) {
  /** @type {Map<string, number[]>} */
  const byDevice = new Map()
  return {
    /** @param {string} deviceId */
    accept(deviceId) {
      const key = String(deviceId || '')
      const current = Date.now()
      const recent = (byDevice.get(key) || []).filter((at) => current - at < windowMs)
      if (recent.length >= maxRequests) {
        byDevice.set(key, recent)
        return false
      }
      recent.push(current)
      byDevice.set(key, recent)
      return true
    }
  }
}

/** @param {Record<string, any>} headers @param {string} name */
function header(headers, name) {
  const key = String(name || '').toLowerCase()
  return String(headers && (headers[key] || headers[key.toUpperCase()]) || '').trim()
}

/** @param {Record<string, any>} headers */
function contextFromHeaders(headers) {
  const encodedName = header(headers, 'x-ew-name-b64')
  let name = header(headers, 'x-ew-name')
  if (encodedName) {
    try {
      name = Buffer.from(encodedName, 'base64url').toString('utf8')
    } catch (_) {
      name = ''
    }
  }
  const ownerType = header(headers, 'x-ew-owner-type')
  const ownerId = header(headers, 'x-ew-owner-id')
  /** @type {Array<{ownerType:string,ownerId:string}>} */
  let ownerRefs = []
  const encodedOwnerRefs = header(headers, 'x-ew-owner-refs-b64')
  if (encodedOwnerRefs) {
    try {
      ownerRefs = normalizeOwnerRefs(JSON.parse(Buffer.from(encodedOwnerRefs, 'base64url').toString('utf8')))
    } catch (_) {
      ownerRefs = []
    }
  }
  if (!ownerRefs.length) ownerRefs = normalizeOwnerRefs({ ownerType, ownerId })
  return {
    deviceId: header(headers, 'x-ew-device-id'),
    classId: header(headers, 'x-ew-class-id'),
    sha256: header(headers, 'x-ew-sha256').toLowerCase(),
    offset: Number(header(headers, 'x-ew-offset')),
    length: Number(header(headers, 'x-ew-length')),
    totalBytes: Number(header(headers, 'x-ew-total')),
    chunkSize: Number(header(headers, 'x-ew-chunk-size')),
    fileId: header(headers, 'x-ew-file-id'),
    ownerType: ownerRefs[0]?.ownerType || ownerType,
    ownerId: ownerRefs[0]?.ownerId || ownerId,
    ownerRefs,
    ownerRefsJson: ownerRefs.length ? JSON.stringify(ownerRefs) : '',
    name,
    ext: header(headers, 'x-ew-ext'),
    nonce: header(headers, 'x-ew-nonce'),
    signature: header(headers, 'x-ew-signature')
  }
}

/**
 * @param {{deps:any, keyCache?:any, replayGuard?:any, requestLimiter?:any}} options
 */
function createBlobChunkHandler({
  deps,
  keyCache = createSessionKeyCache(),
  replayGuard = createReplayGuard(),
  requestLimiter = createRequestLimiter()
}) {
  /** @param {Record<string, any>} headers @param {{allowEmptyRange?:boolean}} [options] */
  async function authorize(headers, options = {}) {
    const context = contextFromHeaders(headers)
    const allowEmptyRange = options.allowEmptyRange === true
    if (!context.deviceId || !context.classId || !/^[0-9a-f]{64}$/i.test(context.sha256)
      || !Number.isInteger(context.offset) || context.offset < 0
      || !Number.isInteger(context.length) || (!allowEmptyRange && context.length <= 0)
      || !Number.isInteger(context.totalBytes) || context.totalBytes <= 0
      || !context.nonce || !context.signature) {
      return { ok: false, status: 400, body: { ok: false, reason: '分块请求参数不完整' } }
    }
    const currentClass = String(deps.getClassId() || '')
    if (!currentClass || currentClass !== context.classId) {
      return { ok: false, status: 409, body: { ok: false, reason: '不同班级，拒绝访问' } }
    }
    const token = deps.getSessionToken(context.deviceId)
    if (!token) return { ok: false, status: 401, body: { ok: false, reason: '设备未配对' } }
    const key = keyCache.get(token)
    if (!verifyChunkContext(key, context, context.signature)) {
      return { ok: false, status: 401, body: { ok: false, reason: '分块签名无效' } }
    }
    if (!requestLimiter.accept(context.deviceId)) {
      return { ok: false, status: 429, body: { ok: false, reason: '请求过于频繁' } }
    }
    const auth = await deps.authorize({
      deviceId: context.deviceId,
      classId: context.classId,
      token,
      sha256: context.sha256
    })
    if (!auth || auth.ok !== true) {
      return { ok: false, status: 401, body: { ok: false, reason: auth?.reason || '设备已撤销' } }
    }
    if (!replayGuard.accept(context.deviceId, context.nonce)) {
      return { ok: false, status: 409, body: { ok: false, reason: '重复的分块请求' } }
    }
    return { ok: true, context, key, token }
  }

  /** @param {Record<string, any>} headers */
  return async function handleBlobChunk(headers) {
    const authorized = await authorize(headers)
    if (!authorized.ok) return authorized
    const { context, key } = /** @type {any} */ (authorized)
    const chunk = await deps.readAttachmentChunk(context.sha256, context.offset, context.length)
    if (!chunk || chunk.ok !== true || !chunk.data) {
      return { status: 404, body: { ok: false, reason: chunk?.reason || '附件分块不存在' } }
    }
    const plain = Buffer.from(String(chunk.data), 'base64')
    if (plain.length !== Number(chunk.bytes || plain.length)) {
      return { status: 422, body: { ok: false, reason: '分块长度不符' } }
    }
    const body = encryptBinaryChunk(key, plain, { ...context, direction: 'response' })
    return {
      status: 200,
      headers: {
        'content-type': 'application/octet-stream',
        'content-length': String(body.length),
        'x-ew-offset': String(chunk.offset),
        'x-ew-bytes': String(plain.length),
        'x-ew-total': String(chunk.total || 0),
        'x-ew-chunk-sha256': crypto.createHash('sha256').update(plain).digest('hex')
      },
      body
    }
  }
}

/**
 * @param {{deps:any, keyCache?:any, replayGuard?:any, requestLimiter?:any}} options
 */
function createBlobUploadHandlers({
  deps,
  keyCache = createSessionKeyCache(),
  replayGuard = createReplayGuard(),
  requestLimiter = createRequestLimiter()
}) {
  const authOptions = { keyCache, replayGuard, requestLimiter }

  /** @param {Record<string, any>} headers */
  async function state(headers) {
    const authorized = await authorizeBinary(deps, authOptions, headers, true)
    if (!authorized.ok) return authorized
    const auth = /** @type {any} */ (authorized)
    if (typeof deps.registerBlobMetadata === 'function') {
      await deps.registerBlobMetadata(auth.context)
    }
    const value = deps.getBlobState(auth.context.sha256)
    let committed = value?.status === 'committed'
    let bytes = Number(value?.totalBytes) || 0
    if (!committed && typeof deps.statAttachment === 'function') {
      const attachment = await deps.statAttachment(auth.context.sha256)
      if (attachment?.ok) {
        committed = true
        bytes = Number(attachment.bytes) || bytes
      }
    }
    return {
      status: 200,
      body: encryptEnvelope(auth.key, {
        ok: true,
        sha256: auth.context.sha256,
        totalBytes: auth.context.totalBytes,
        bytes,
        chunkSize: Number(value?.chunkSize) || Number(auth.context.chunkSize) || 0,
        verifiedOffsets: Array.isArray(value?.verifiedOffsets) ? value.verifiedOffsets : [],
        committed
      })
    }
  }

  /** @param {Record<string, any>} headers @param {Buffer} packet */
  async function chunk(headers, packet) {
    const authorized = await authorizeBinary(deps, authOptions, headers, false)
    if (!authorized.ok) return authorized
    const { context, key } = /** @type {any} */ (authorized)
    const chunkSize = Number(context.chunkSize)
    const expectedLength = chunkSize > 0 ? Math.min(chunkSize, context.totalBytes - context.offset) : -1
    if (!Number.isInteger(chunkSize) || chunkSize <= 0 || chunkSize > 4 * 1024 * 1024
      || context.offset % chunkSize !== 0 || context.offset + context.length > context.totalBytes
      || context.length !== expectedLength) {
      return { status: 422, body: { ok: false, reason: '上传分块越界、未对齐或长度不符' } }
    }
    let data
    try {
      data = decryptBinaryChunk(key, packet, { ...context, direction: 'request' })
    } catch (_) {
      return { status: 422, body: { ok: false, reason: '上传分块解密失败' } }
    }
    if (data.length !== context.length) {
      return { status: 422, body: { ok: false, reason: '上传分块长度不符' } }
    }
    const uploaded = await deps.writeBlobChunk({
      sha256: context.sha256,
      totalBytes: context.totalBytes,
      offset: context.offset,
      sourceDeviceId: context.deviceId,
      fileId: context.fileId,
      ownerType: context.ownerType,
      ownerId: context.ownerId,
      ownerRefs: context.ownerRefs,
      name: context.name,
      ext: context.ext,
      chunkSize: context.chunkSize,
      data
    })
    if (!uploaded || uploaded.ok !== true) {
      return { status: 422, body: { ok: false, reason: uploaded?.reason || '分块保存失败' } }
    }
    return {
      status: 200,
      body: encryptEnvelope(key, {
        ok: true,
        committed: uploaded.committed === true,
        bytesTotal: uploaded.bytesTotal,
        verifiedOffsets: uploaded.verifiedOffsets || []
      })
    }
  }

  return { state, chunk }
}

/** @param {any} deps @param {any} options @param {Record<string, any>} headers @param {boolean} allowEmptyRange */
async function authorizeBinary(deps, options, headers, allowEmptyRange) {
  // createBlobChunkHandler 暴露的核心校验与下载 handler 共用；通过一个零长度
  // 下载请求不可行时，下面的实现直接从相同规范解析并校验。
  const context = contextFromHeaders(headers)
  if (!context.deviceId || !context.classId || !/^[0-9a-f]{64}$/i.test(context.sha256)
    || !Number.isInteger(context.offset) || context.offset < 0
    || !Number.isInteger(context.length) || (!allowEmptyRange && context.length <= 0)
    || !Number.isInteger(context.totalBytes) || context.totalBytes <= 0
    || !context.nonce || !context.signature) {
    return { ok: false, status: 400, body: { ok: false, reason: '分块请求参数不完整' } }
  }
  if (!allowEmptyRange && (!context.fileId || !context.ownerType || !context.ownerId || !context.name)) {
    return { ok: false, status: 400, body: { ok: false, reason: '上传附件缺少元数据' } }
  }
  const currentClass = String(deps.getClassId() || '')
  if (!currentClass || currentClass !== context.classId) {
    return { ok: false, status: 409, body: { ok: false, reason: '不同班级，拒绝访问' } }
  }
  const token = deps.getSessionToken(context.deviceId)
  if (!token) return { ok: false, status: 401, body: { ok: false, reason: '设备未配对' } }
  const key = options.keyCache.get(token)
  if (!verifyChunkContext(key, context, context.signature)) {
    return { ok: false, status: 401, body: { ok: false, reason: '分块签名无效' } }
  }
  if (!options.requestLimiter.accept(context.deviceId)) {
    return { ok: false, status: 429, body: { ok: false, reason: '请求过于频繁' } }
  }
  const auth = await deps.authorize({
    deviceId: context.deviceId,
    classId: context.classId,
    token,
    sha256: context.sha256
  })
  if (!auth || auth.ok !== true) {
    return { ok: false, status: 401, body: { ok: false, reason: auth?.reason || '设备已撤销' } }
  }
  if (!options.replayGuard.accept(context.deviceId, context.nonce)) {
    return { ok: false, status: 409, body: { ok: false, reason: '重复的分块请求' } }
  }
  return { ok: true, context, key, token }
}

module.exports = {
  createReplayGuard,
  createRequestLimiter,
  contextFromHeaders,
  createBlobChunkHandler,
  createBlobUploadHandlers
}
