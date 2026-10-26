import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { deriveKey, encryptEnvelope, decryptEnvelope } = require('../src/main/cadre/syncCrypto.js')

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
})
