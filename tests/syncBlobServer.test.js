import { describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  deriveKey, signChunkContext, decryptBinaryChunk
} = require('../src/main/cadre/syncCrypto.js')
const {
  createBlobChunkHandler, createBlobUploadHandlers, createReplayGuard, createRequestLimiter
} = require('../src/main/cadre/syncBlobServer.js')

function context(overrides = {}) {
  return {
    classId: 'cls_1',
    deviceId: 'dev-a',
    sha256: 'a'.repeat(64),
    offset: 2,
    length: 3,
    totalBytes: 5,
    nonce: 'nonce-1',
    ...overrides
  }
}

function deps(overrides = {}) {
  return {
    getClassId: () => 'cls_1',
    getSessionToken: () => 'session-token',
    authorize: () => ({ ok: true }),
    readAttachmentChunk: vi.fn(() => ({
      ok: true,
      offset: 2,
      bytes: 3,
      total: 5,
      data: Buffer.from([2, 3, 4]).toString('base64')
    })),
    ...overrides
  }
}

function headersFor(ctx, token = 'session-token') {
  const ownerRefs = Array.isArray(ctx.ownerRefs) && ctx.ownerRefs.length
    ? ctx.ownerRefs
    : (ctx.ownerType && ctx.ownerId ? [{ ownerType: ctx.ownerType, ownerId: ctx.ownerId }] : [])
  const signed = {
    ...ctx,
    ownerRefsJson: ownerRefs.length ? JSON.stringify(ownerRefs) : String(ctx.ownerRefsJson || '')
  }
  return {
    'x-ew-device-id': ctx.deviceId,
    'x-ew-class-id': ctx.classId,
    'x-ew-sha256': ctx.sha256,
    'x-ew-offset': String(ctx.offset),
    'x-ew-length': String(ctx.length),
    'x-ew-total': String(ctx.totalBytes),
    'x-ew-chunk-size': String(ctx.chunkSize || 0),
    'x-ew-file-id': String(ctx.fileId || ''),
    'x-ew-owner-type': String(ctx.ownerType || ''),
    'x-ew-owner-id': String(ctx.ownerId || ''),
    'x-ew-owner-refs-b64': ownerRefs.length ? Buffer.from(JSON.stringify(ownerRefs), 'utf8').toString('base64url') : '',
    'x-ew-name-b64': ctx.name ? Buffer.from(String(ctx.name), 'utf8').toString('base64url') : '',
    'x-ew-ext': String(ctx.ext || ''),
    'x-ew-nonce': ctx.nonce,
    'x-ew-signature': signChunkContext(deriveKey(token), signed)
  }
}

describe('二进制附件分块服务', () => {
  it('验签、鉴权后返回可解密二进制块，不出现 Base64 JSON', async () => {
    const ctx = context()
    const handler = createBlobChunkHandler({ deps: deps(), replayGuard: createReplayGuard() })
    const result = await handler(headersFor(ctx))
    expect(result.status).toBe(200)
    expect(result.body).toBeInstanceOf(Buffer)
    expect(result.headers['content-type']).toBe('application/octet-stream')
    const plain = decryptBinaryChunk(deriveKey('session-token'), result.body, {
      ...ctx,
      direction: 'response'
    })
    expect(plain).toEqual(Buffer.from([2, 3, 4]))
    expect(result.headers['x-ew-total']).toBe('5')
  })

  it('签名错误、设备撤销、同 nonce 重放都会拒绝', async () => {
    const ctx = context()
    const guard = createReplayGuard()
    const handler = createBlobChunkHandler({ deps: deps(), replayGuard: guard })
    expect((await handler({ ...headersFor(ctx), 'x-ew-signature': '00' })).status).toBe(401)
    expect((await handler(headersFor(ctx))).status).toBe(200)
    expect((await handler(headersFor(ctx))).status).toBe(409)

    const revoked = createBlobChunkHandler({
      deps: deps({ authorize: () => ({ ok: false, reason: '设备已移除' }) }),
      replayGuard: createReplayGuard()
    })
    expect((await revoked(headersFor(context({ nonce: 'nonce-2' })))).status).toBe(401)
  })

  it('每设备请求频率超过窗口上限时返回 429', async () => {
    const handler = createBlobChunkHandler({
      deps: deps(),
      replayGuard: createReplayGuard(),
      requestLimiter: createRequestLimiter(10_000, 1)
    })
    expect((await handler(headersFor(context({ nonce: 'n1' })))).status).toBe(200)
    expect((await handler(headersFor(context({ nonce: 'n2' })))).status).toBe(429)
  })

  it('上传分块拒绝越界、未对齐和字节长度不符', async () => {
    const writeBlobChunk = vi.fn(async () => ({ ok: true, committed: false }))
    const upload = createBlobUploadHandlers({
      deps: deps({ getBlobState: () => null, writeBlobChunk }),
      replayGuard: createReplayGuard()
    })
    const base = {
      classId: 'cls_1',
      deviceId: 'dev-a',
      sha256: 'a'.repeat(64),
      totalBytes: 10,
      chunkSize: 4,
      fileId: 'att-1',
      ownerType: 'honor',
      ownerId: 'h1',
      name: '材料.txt',
      ext: 'txt'
    }
    const packetFor = (ctx) => encryptUploadPacket(ctx, Buffer.alloc(ctx.length, 1))
    expect((await upload.chunk(headersFor({ ...base, offset: 8, length: 3, nonce: 'u1' }), packetFor({ ...base, offset: 8, length: 3 }))).status).toBe(422)
    expect((await upload.chunk(headersFor({ ...base, offset: 2, length: 4, nonce: 'u2' }), packetFor({ ...base, offset: 2, length: 4 }))).status).toBe(422)
    expect((await upload.chunk(headersFor({ ...base, offset: 0, length: 3, nonce: 'u3' }), packetFor({ ...base, offset: 0, length: 3 }))).status).toBe(422)
    expect(writeBlobChunk).not.toHaveBeenCalled()
  })

  it('上传元数据使用 UTF-8 安全头，中文文件名可正确解码并进入落档', async () => {
    const writeBlobChunk = vi.fn(async () => ({ ok: true, committed: true, bytesTotal: 4 }))
    const upload = createBlobUploadHandlers({
      deps: deps({ getBlobState: () => null, writeBlobChunk }),
      replayGuard: createReplayGuard()
    })
    const ctx = {
      classId: 'cls_1',
      deviceId: 'dev-a',
      sha256: 'b'.repeat(64),
      offset: 0,
      length: 4,
      totalBytes: 4,
      chunkSize: 4,
      fileId: 'att-cn',
      ownerType: 'honor',
      ownerId: 'h1',
      name: '资助材料.pdf',
      ext: 'pdf',
      nonce: 'cn-1'
    }
    const result = await upload.chunk(headersFor(ctx), encryptUploadPacket(ctx, Buffer.from('test')))
    expect(result.status).toBe(200)
    expect(writeBlobChunk).toHaveBeenCalledWith(expect.objectContaining({
      name: '资助材料.pdf',
      chunkSize: 4,
      data: Buffer.from('test')
    }))
  })

  it('同内容多归属在一个上传会话中全部落档', async () => {
    const writeBlobChunk = vi.fn(async () => ({ ok: true, committed: true, bytesTotal: 4 }))
    const upload = createBlobUploadHandlers({
      deps: deps({ getBlobState: () => null, writeBlobChunk }),
      replayGuard: createReplayGuard()
    })
    const ctx = {
      classId: 'cls_1',
      deviceId: 'dev-a',
      sha256: 'c'.repeat(64),
      offset: 0,
      length: 4,
      totalBytes: 4,
      chunkSize: 4,
      fileId: 'att-shared',
      ownerType: 'honor',
      ownerId: 'h1',
      ownerRefs: [
        { ownerType: 'honor', ownerId: 'h1' },
        { ownerType: 'student', ownerId: 's1' }
      ],
      name: 'shared.txt',
      ext: 'txt',
      nonce: 'shared-1'
    }
    const result = await upload.chunk(headersFor(ctx), encryptUploadPacket(ctx, Buffer.from('test')))
    expect(result.status).toBe(200)
    expect(writeBlobChunk).toHaveBeenCalledWith(expect.objectContaining({
      ownerRefs: [
        { ownerType: 'honor', ownerId: 'h1' },
        { ownerType: 'student', ownerId: 's1' }
      ]
    }))
  })
})

function encryptUploadPacket(ctx, data) {
  const { encryptBinaryChunk } = require('../src/main/cadre/syncCrypto.js')
  const ownerRefs = Array.isArray(ctx.ownerRefs) && ctx.ownerRefs.length
    ? ctx.ownerRefs
    : (ctx.ownerType && ctx.ownerId ? [{ ownerType: ctx.ownerType, ownerId: ctx.ownerId }] : [])
  return encryptBinaryChunk(deriveKey('session-token'), data, {
    ...ctx,
    ownerRefsJson: ownerRefs.length ? JSON.stringify(ownerRefs) : '',
    direction: 'request'
  })
}
