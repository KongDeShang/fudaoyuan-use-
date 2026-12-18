import { describe, it, expect } from 'vitest'
import {
  createStaticVault,
  unlockStaticVault,
  rewrapStaticVault,
  encryptCollection,
  decryptCollection,
  isStaticVault,
  isEncryptedCollection,
  STATIC_SENSITIVE_COLLECTIONS,
  MIN_PASSWORD_LENGTH
} from '../src/renderer/src/utils/staticCrypto'

const PASSWORD = 'a-strong-passphrase'
const NEW_PASSWORD = 'another-passphrase'

const COLLECTION = [
  { id: 'psy_1', studentName: '张伟', note: '需持续关注' },
  { id: 'fin_1', studentName: '李娜', amount: '3000' }
]

describe('静态加密（B4-1 · ADR-013）', () => {
  it('敏感集合清单只含心理/谈话/处分/资助/家长联系', () => {
    expect(STATIC_SENSITIVE_COLLECTIONS).toEqual(['psych', 'talks', 'discipline', 'finance', 'pcontact'])
  })

  it('vault 是自描述 JSON，能被识别并跨 JSON 往返', async () => {
    const { vault } = await createStaticVault(PASSWORD)
    expect(isStaticVault(vault)).toBe(true)
    expect(isStaticVault(JSON.parse(JSON.stringify(vault)))).toBe(true)
    expect(isStaticVault(null)).toBe(false)
    expect(isStaticVault({})).toBe(false)
  })

  it('开启 → 解锁 → 加密 → 解密，数据完全一致', async () => {
    const { vault, key } = await createStaticVault(PASSWORD)
    const envelope = await encryptCollection(key, COLLECTION)
    expect(isEncryptedCollection(envelope)).toBe(true)
    expect(JSON.stringify(envelope)).not.toContain('张伟')

    const restoredKey = await unlockStaticVault(JSON.parse(JSON.stringify(vault)), PASSWORD)
    expect(await decryptCollection(restoredKey, envelope)).toEqual(COLLECTION)
  })

  it('口令错误时解锁抛错，而不是返回垃圾', async () => {
    const { vault } = await createStaticVault(PASSWORD)
    await expect(unlockStaticVault(vault, 'wrong-pass')).rejects.toThrow(/口令错误/)
  })

  it('改口令后旧口令失效、新口令可解锁同一份 DEK 密文', async () => {
    const { vault, key } = await createStaticVault(PASSWORD)
    const envelope = await encryptCollection(key, COLLECTION)
    const rewrapped = await rewrapStaticVault(vault, key, NEW_PASSWORD)

    await expect(unlockStaticVault(rewrapped, PASSWORD)).rejects.toThrow(/口令错误/)
    const key2 = await unlockStaticVault(rewrapped, NEW_PASSWORD)
    expect(await decryptCollection(key2, envelope)).toEqual(COLLECTION)
  })

  it('密文被篡改时解密抛错（GCM 认证）', async () => {
    const { vault, key } = await createStaticVault(PASSWORD)
    const envelope = await encryptCollection(key, COLLECTION)
    const tampered = { ...envelope, ciphertext: 'A'.repeat(envelope.ciphertext.length) }
    const dek = await unlockStaticVault(vault, PASSWORD)
    await expect(decryptCollection(dek, tampered)).rejects.toThrow()
  })

  it('口令过短时拒绝开启', async () => {
    await expect(createStaticVault('short')).rejects.toThrow(new RegExp(`至少 ${MIN_PASSWORD_LENGTH} 位`))
  })
})

  it('畸形 vault 的迭代次数超大时，在派生密钥前拒绝（防 PBKDF2 卡死）', async () => {
    const { vault } = await createStaticVault(PASSWORD)
    const malicious = JSON.parse(JSON.stringify(vault))
    malicious.kdf.iterations = Math.pow(10, 12)
    await expect(unlockStaticVault(malicious, PASSWORD)).rejects.toThrow(/迭代次数不在可接受范围/)
  })

  it('畸形 vault 的盐是超大 base64 时，同样在派生前拒绝', async () => {
    const { vault } = await createStaticVault(PASSWORD)
    const malicious = JSON.parse(JSON.stringify(vault))
    // 数百字节的盐（上限 64 字节），先解 base64 再卡长度
    malicious.kdf.salt = 'A'.repeat(200)
    await expect(unlockStaticVault(malicious, PASSWORD)).rejects.toThrow(/盐长度异常/)
  })
