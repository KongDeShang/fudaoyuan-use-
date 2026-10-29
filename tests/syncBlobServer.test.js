import { describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  deriveKey, signChunkContext, decryptBinaryChunk
} = require('../src/main/cadre/syncCrypto.js')
const {
  createBlobChunkHandler, createReplayGuard, createRequestLimiter
} = require('../src/main/cadre/syncBlobServer.js')

function context(overrides = {}) {
  return {
    classId: 'cls_1',
    deviceId: 'dev-a',
    sha256: 'a'.repeat(64),
    offset: 2,
    length: 3,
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
  return {
    'x-ew-device-id': ctx.deviceId,
    'x-ew-class-id': ctx.classId,
    'x-ew-sha256': ctx.sha256,
    'x-ew-offset': String(ctx.offset),
    'x-ew-length': String(ctx.length),
    'x-ew-nonce': ctx.nonce,
    'x-ew-signature': signChunkContext(deriveKey(token), ctx)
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
})
