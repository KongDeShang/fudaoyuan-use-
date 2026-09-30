import { describe, it, expect } from 'vitest'
import {
  encryptBackup,
  decryptBackup,
  isEncryptedBackup,
  isCryptoAvailable,
  MIN_PASSWORD_LENGTH
} from '../src/renderer/src/utils/crypto'

/** 一份形状接近真实备份包的数据（含学生 PII 字段） */
const PASSWORD = 'a-strong-passphrase'
const SAMPLE = {
  version: '1.0.0',
  exportedAt: '2026-09-30T00:00:00.000Z',
  students: [
    { id: 'stu_1', name: '张伟', studentNo: '20220101', idCard: '130102200401011234' }
  ],
  psych: [{ id: 'psy_1', studentName: '张伟', level: 'L1', note: '需持续关注' }],
  settings: { counselor: '孔德尚' }
}

describe('备份加密', () => {
  it('运行环境支持 WebCrypto', () => {
    expect(isCryptoAvailable()).toBe(true)
  })

  it('加解密往返后数据完全一致', async () => {
    const envelope = await encryptBackup(SAMPLE, PASSWORD)
    const restored = await decryptBackup(envelope, PASSWORD)
    expect(restored).toEqual(SAMPLE)
  })

  it('信封是自描述 JSON，且能被 isEncryptedBackup 识别', async () => {
    const envelope = await encryptBackup(SAMPLE, PASSWORD)
    expect(isEncryptedBackup(envelope)).toBe(true)
    expect(isEncryptedBackup(JSON.parse(JSON.stringify(envelope)))).toBe(true)

    const roundTripped = JSON.parse(JSON.stringify(envelope))
    await expect(decryptBackup(roundTripped, PASSWORD)).resolves.toEqual(SAMPLE)
  })

  it('明文备份不会被误判为加密备份', () => {
    expect(isEncryptedBackup(SAMPLE)).toBe(false)
    expect(isEncryptedBackup(null)).toBe(false)
    expect(isEncryptedBackup([])).toBe(false)
  })

  it('口令错误时抛错，而不是返回垃圾数据', async () => {
    const envelope = await encryptBackup(SAMPLE, PASSWORD)
    await expect(decryptBackup(envelope, 'wrong-passphrase')).rejects.toThrow()
  })

  it('密文被篡改时抛错（GCM 认证标签生效）', async () => {
    const envelope = await encryptBackup(SAMPLE, PASSWORD)
    const bytes = atob(envelope.ciphertext)
    // 翻转最后一个字符对应的位，破坏认证标签
    const tampered = bytes.slice(0, -1) + String.fromCharCode(bytes.charCodeAt(bytes.length - 1) ^ 0x01)
    await expect(
      decryptBackup({ ...envelope, ciphertext: btoa(tampered) }, PASSWORD)
    ).rejects.toThrow()
  })

  it('每次导出的盐与 IV 都不同，同样的数据产生不同密文', async () => {
    const a = await encryptBackup(SAMPLE, PASSWORD)
    const b = await encryptBackup(SAMPLE, PASSWORD)
    expect(a.kdf.salt).not.toBe(b.kdf.salt)
    expect(a.cipher.iv).not.toBe(b.cipher.iv)
    expect(a.ciphertext).not.toBe(b.ciphertext)
  })

  it('口令过短时拒绝加密', async () => {
    const short = 'x'.repeat(MIN_PASSWORD_LENGTH - 1)
    await expect(encryptBackup(SAMPLE, short)).rejects.toThrow()
  })

  it('信封里写明 KDF 参数，便于日后调高迭代次数仍能解开旧文件', async () => {
    const envelope = await encryptBackup(SAMPLE, PASSWORD)
    expect(envelope.kdf.name).toBe('PBKDF2')
    expect(envelope.kdf.hash).toBe('SHA-256')
    expect(envelope.kdf.iterations).toBeGreaterThanOrEqual(100000)
    expect(envelope.cipher.name).toBe('AES-GCM')
    expect(envelope.format).toBe(1)
  })

  it('结构不完整的信封不会静默通过', async () => {
    await expect(decryptBackup({ magic: 'edu-workbench-encrypted' }, PASSWORD)).rejects.toThrow()
  })

  it('明文里不含原始敏感字段', async () => {
    const envelope = await encryptBackup(SAMPLE, PASSWORD)
    const serialized = JSON.stringify(envelope)
    expect(serialized).not.toContain('130102200401011234')
    expect(serialized).not.toContain('张伟')
    expect(serialized).not.toContain('需持续关注')
  })
})
