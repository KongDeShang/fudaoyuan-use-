import { describe, it, expect } from 'vitest'
import {
  encryptBackup,
  decryptBackup,
  isEncryptedBackup,
  isCryptoAvailable,
  validateEnvelope,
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

/**
 * 信封参数同样是输入。
 *
 * 这些值**来自文件**：解密端打开一份备份，就按文件说的迭代次数去算密钥。
 * 加密强度靠 GCM 保证，但"要不要开始算"必须自己说了算 ——
 * 一份 iterations 写成 1e12 的文件会让界面在 PBKDF2 里卡死，
 * 同步、不可中断、没有进度，用户唯一的出路是强杀进程。
 */
describe('加密信封的参数闸门', () => {
  async function envelope(overrides = {}, kdfOverrides = {}) {
    const env = await encryptBackup(SAMPLE, PASSWORD)
    return { ...env, ...overrides, kdf: { ...env.kdf, ...kdfOverrides } }
  }

  it('迭代次数离谱就直接拒，不开始算（这条是防卡死，不是防破解）', async () => {
    await expect(decryptBackup(await envelope({}, { iterations: 1e12 }), PASSWORD))
      .rejects.toThrow(/迭代次数不在可接受范围/)
    await expect(decryptBackup(await envelope({}, { iterations: 1 }), PASSWORD))
      .rejects.toThrow(/迭代次数不在可接受范围/)
    await expect(decryptBackup(await envelope({}, { iterations: 'abc' }), PASSWORD))
      .rejects.toThrow(/迭代次数不在可接受范围/)
  })

  it('区间内的"别的次数"照样能解 —— 卡的是范围，不是"必须等于 600000"', async () => {
    // 用另一个合法次数（这里 20000）真加一份密再解：证明闸门放行的是区间，
    // 所以将来把 KDF_ITERATIONS 调高时，旧文件不会被这一层挡住。
    const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    async function encryptWith(iterations) {
      const salt = crypto.getRandomValues(new Uint8Array(16))
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const material = await crypto.subtle.importKey(
        'raw', new TextEncoder().encode(PASSWORD), 'PBKDF2', false, ['deriveKey']
      )
      const key = await crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']
      )
      const ct = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(SAMPLE))
      )
      return {
        magic: 'edu-workbench-encrypted',
        format: 1,
        kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64(salt) },
        cipher: { name: 'AES-GCM', iv: b64(iv) },
        ciphertext: b64(ct)
      }
    }

    const env = await encryptWith(20000)
    const restored = await decryptBackup(env, PASSWORD)
    expect(restored).toEqual(SAMPLE)
  })

  it('盐与 IV 的长度也卡住（base64 解出一个巨大"盐"同样是内存炸弹）', async () => {
    await expect(decryptBackup(await envelope({}, { salt: btoa('x'.repeat(200)) }), PASSWORD))
      .rejects.toThrow(/盐长度异常/)
    await expect(decryptBackup(await envelope({ cipher: { name: 'AES-GCM', iv: btoa('short') } }), PASSWORD))
      .rejects.toThrow(/IV 长度异常/)
    await expect(decryptBackup(await envelope({}, { salt: '不是 base64!!' }), PASSWORD))
      .rejects.toThrow(/不是有效的 base64/)
  })

  it('算法对不上时给出的是"算法不支持"，而不是误导人的"口令错误"', async () => {
    expect((await validateEnvelope(await envelope({}, { hash: 'SHA-1' }))).error).toMatch(/不支持的哈希算法/)
    expect((await validateEnvelope(await envelope({ cipher: { name: 'AES-CBC', iv: 'AAAAAAAAAAAAAAAA' } }))).error)
      .toMatch(/不支持的加密算法/)
    expect((await validateEnvelope(await envelope({}, { name: 'scrypt' }))).error).toMatch(/不支持的密钥派生算法/)
  })

  it('正常信封通过校验，并把解好的盐 / IV 交出来（省掉第二处 base64 解码）', async () => {
    const r = validateEnvelope(await encryptBackup(SAMPLE, PASSWORD))
    expect(r.ok).toBe(true)
    expect(r.salt.length).toBe(16)
    expect(r.iv.length).toBe(12)
    expect(r.iterations).toBeGreaterThanOrEqual(100000)
  })
})
