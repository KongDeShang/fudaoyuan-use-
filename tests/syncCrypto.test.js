import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  deriveKey, encryptEnvelope, decryptEnvelope,
  createSessionKeyCache, encryptBinaryChunk, decryptBinaryChunk,
  signChunkContext, verifyChunkContext
} = require('../src/main/cadre/syncCrypto.js')

/**
 * B3-4 · 局域网同步载荷加密：AES-256-GCM + 会话 token 派生密钥。
 */

describe('同步载荷加密（AES-256-GCM）', () => {
  it('往返一致：加密后解密拿回原 payload', () => {
    const key = deriveKey('token-abc')
    const payload = { deviceId: 'd1', token: 'token-abc', operations: [{ recordId: 'r1', content: '敏感谈话内容' }] }
    const envelope = encryptEnvelope(key, payload)
    expect(envelope.v).toBe(2)
    expect(envelope.ct).not.toContain('敏感谈话内容')
    expect(decryptEnvelope(key, envelope)).toEqual(payload)
  })

  it('密钥不同解不开（不同 token 派生不同密钥）', () => {
    const payload = { a: 1 }
    const envelope = encryptEnvelope(deriveKey('token-a'), payload)
    expect(() => decryptEnvelope(deriveKey('token-b'), envelope)).toThrow()
  })

  it('密文被篡改时认证失败', () => {
    const key = deriveKey('token-a')
    const envelope = encryptEnvelope(key, { a: 1 })
    const ct = Buffer.from(envelope.ct, 'base64')
    ct[0] ^= 0xff
    expect(() => decryptEnvelope(key, { ...envelope, ct: ct.toString('base64') })).toThrow()
  })

  it('非 v2 信封直接拒绝', () => {
    expect(() => decryptEnvelope(deriveKey('k'), { v: 1 })).toThrow('不是加密信封')
  })

  it('较大的结构化载荷在加密前压缩，小载荷保持原始编码', () => {
    const key = deriveKey('token-compress')
    const large = { operations: Array.from({ length: 300 }, (_, index) => ({ index, text: 'repeat-repeat-repeat' })) }
    const envelope = encryptEnvelope(key, large)
    expect(envelope.z).toBe('br')
    expect(decryptEnvelope(key, envelope)).toEqual(large)
    expect(encryptEnvelope(key, { ok: true }).z).toBeUndefined()
  })

  it('会话密钥只派生一次，删除后重新派生', () => {
    let calls = 0
    const cache = createSessionKeyCache((token) => {
      calls += 1
      return deriveKey(token)
    })
    const first = cache.get('token')
    expect(cache.get('token')).toBe(first)
    expect(calls).toBe(1)
    cache.delete('token')
    cache.get('token')
    expect(calls).toBe(2)
  })

  it('二进制分块往返、AAD 绑定与篡改检测', () => {
    const key = deriveKey('token-v2')
    const context = {
      classId: 'cls_1',
      deviceId: 'dev-a',
      sha256: 'a'.repeat(64),
      offset: 2048,
      length: 5,
      nonce: 'request-nonce',
      direction: 'request'
    }
    const original = Buffer.from([1, 2, 3, 4, 5])
    const packet = encryptBinaryChunk(key, original, context)
    expect(packet.length).toBe(4 + 12 + 16 + original.length)
    expect(decryptBinaryChunk(key, packet, context).equals(original)).toBe(true)
    expect(() => decryptBinaryChunk(key, packet, { ...context, offset: 0 })).toThrow()
    packet[packet.length - 1] ^= 0xff
    expect(() => decryptBinaryChunk(key, packet, context)).toThrow()
  })

  it('二进制块请求签名可验证且拒绝被替换的 nonce', () => {
    const key = deriveKey('token-sign')
    const context = {
      classId: 'cls_1',
      deviceId: 'dev-a',
      sha256: 'a'.repeat(64),
      offset: 0,
      length: 5,
      nonce: 'nonce-1'
    }
    const signature = signChunkContext(key, context)
    expect(verifyChunkContext(key, context, signature)).toBe(true)
    expect(verifyChunkContext(key, { ...context, nonce: 'nonce-2' }, signature)).toBe(false)
  })
})
