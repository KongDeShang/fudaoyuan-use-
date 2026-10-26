import { describe, expect, it } from 'vitest'
import { encryptBackupNode, decryptBackupNode, isEncryptedEnvelope } from '../src/main/backupCrypto.js'

describe('主进程备份加密（backupCrypto）', () => {
  it('加密→解密往返一致', () => {
    const data = { students: [{ id: 's1', name: '张三' }], settings: { userName: '王老师' } }
    const envelope = encryptBackupNode(data, 'password-123')
    expect(isEncryptedEnvelope(envelope)).toBe(true)
    const out = decryptBackupNode(envelope, 'password-123')
    expect(out).toEqual(data)
  })

  it('口令错误抛异常，不返回数据', () => {
    const envelope = encryptBackupNode({ a: 1 }, 'correct-password')
    expect(() => decryptBackupNode(envelope, 'wrong-password')).toThrow()
  })

  it('信封格式与渲染层 WebCrypto 约定一致（magic/kdf/cipher 字段）', () => {
    const envelope = encryptBackupNode({ a: 1 }, 'password-123')
    expect(envelope.magic).toBe('edu-workbench-encrypted')
    expect(envelope.kdf.name).toBe('PBKDF2')
    expect(envelope.kdf.hash).toBe('SHA-256')
    expect(envelope.cipher.name).toBe('AES-GCM')
    expect(typeof envelope.ciphertext).toBe('string')
    expect(envelope.ciphertext.length).toBeGreaterThan(0)
  })

  it('与渲染层 decryptBackup 交叉解密（WebCrypto 可用时）', async () => {
    if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
      // 测试环境无 WebCrypto 时跳过交叉验证，主进程往返已覆盖核心
      return
    }
    const { decryptBackup } = await import('../src/renderer/src/utils/crypto.js')
    const data = { students: [{ id: 's1', name: '张三' }] }
    const envelope = encryptBackupNode(data, 'password-123')
    const out = await decryptBackup(envelope, 'password-123')
    expect(out).toEqual(data)
  })
})
