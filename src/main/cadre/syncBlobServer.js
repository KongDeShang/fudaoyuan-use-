/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const crypto = require('crypto')
const {
  createSessionKeyCache,
  encryptBinaryChunk,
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
  return {
    deviceId: header(headers, 'x-ew-device-id'),
    classId: header(headers, 'x-ew-class-id'),
    sha256: header(headers, 'x-ew-sha256').toLowerCase(),
    offset: Number(header(headers, 'x-ew-offset')),
    length: Number(header(headers, 'x-ew-length')),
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
  /** @param {Record<string, any>} headers */
  return async function handleBlobChunk(headers) {
    const context = contextFromHeaders(headers)
    if (!context.deviceId || !context.classId || !/^[0-9a-f]{64}$/i.test(context.sha256)
      || !Number.isInteger(context.offset) || context.offset < 0
      || !Number.isInteger(context.length) || context.length <= 0
      || !context.nonce || !context.signature) {
      return { status: 400, body: { ok: false, reason: '分块请求参数不完整' } }
    }
    const currentClass = String(deps.getClassId() || '')
    if (!currentClass || currentClass !== context.classId) {
      return { status: 409, body: { ok: false, reason: '不同班级，拒绝读取' } }
    }
    const token = deps.getSessionToken(context.deviceId)
    if (!token) return { status: 401, body: { ok: false, reason: '设备未配对' } }
    const key = keyCache.get(token)
    if (!verifyChunkContext(key, context, context.signature)) {
      return { status: 401, body: { ok: false, reason: '分块签名无效' } }
    }
    if (!requestLimiter.accept(context.deviceId)) {
      return { status: 429, body: { ok: false, reason: '请求过于频繁' } }
    }
    const auth = await deps.authorize({
      deviceId: context.deviceId,
      classId: context.classId,
      token,
      sha256: context.sha256
    })
    if (!auth || auth.ok !== true) {
      return { status: 401, body: { ok: false, reason: auth?.reason || '设备已撤销' } }
    }
    if (!replayGuard.accept(context.deviceId, context.nonce)) {
      return { status: 409, body: { ok: false, reason: '重复的分块请求' } }
    }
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

module.exports = {
  createReplayGuard,
  createRequestLimiter,
  contextFromHeaders,
  createBlobChunkHandler
}
