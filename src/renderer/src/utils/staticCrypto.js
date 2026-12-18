/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 敏感集合本地静态加密（B4-1 · ADR-013）。
 *
 * 信封式密钥管理：口令 → PBKDF2 派生 KEK → 包裹随机 DEK → DEK 加解密敏感集合。
 * 改口令只重包裹 DEK，不重加密数据；口令错误与密文被改写都表现为解密失败（GCM 认证）。
 *
 * 底层原语（PBKDF2/AES-GCM/base64）复用 utils/crypto.js，保证与备份加密同源。
 * 本模块只做纯密码学，不碰 Vue store / IndexedDB —— 加解密收口在持久化层。
 */

import {
  isCryptoAvailable,
  MIN_PASSWORD_LENGTH,
  MIN_ITERATIONS,
  MAX_ITERATIONS,
  MAX_SALT_BYTES,
  randomBytes,
  toBase64,
  fromBase64,
  deriveKey
} from './crypto'

/** 需要整集合静态加密的敏感集合（ADR-013）。 */
export const STATIC_SENSITIVE_COLLECTIONS = ['psych', 'talks', 'discipline', 'finance', 'pcontact']

const VAULT_MAGIC = 'edu-workbench-vault'
const ENC_MAGIC = 'edu-workbench-at-rest'
const FORMAT = 1
const KDF_ITERATIONS = 600000
const SALT_BYTES = 16
const IV_BYTES = 12
const VERIFY_TEXT = 'edu-workbench-vault-verify'

/**
 * @param {CryptoKey} key
 * @param {Uint8Array} ivBytes
 * @param {Uint8Array} ciphertextBytes
 */
async function decryptText(key, ivBytes, ciphertextBytes) {
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: /** @type {any} */ (ivBytes) },
      key,
      /** @type {any} */ (ciphertextBytes)
    )
  )
}

/** 生成随机 DEK（AES-GCM 256）。 */
function generateDek() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
}

/** @param {CryptoKey} dek @param {CryptoKey} kek */
async function wrapDek(dek, kek) {
  const raw = await crypto.subtle.exportKey('raw', dek)
  const iv = randomBytes(IV_BYTES)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: /** @type {any} */ (iv) }, kek, raw)
  return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) }
}

/** @param {any} vault @param {CryptoKey} kek */
async function unwrapDek(vault, kek) {
  const iv = fromBase64(vault.wrap.iv)
  const ciphertext = fromBase64(vault.wrap.ciphertext)
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: /** @type {any} */ (iv) }, kek, ciphertext)
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
}

/** 判断一个对象是不是本模块产出的 vault。 */
/** @param {any} data */
export function isStaticVault(data) {
  return !!data && typeof data === 'object' && data.magic === VAULT_MAGIC
}

/** 判断一个值是不是已加密的集合信封。 */
/** @param {any} value */
export function isEncryptedCollection(value) {
  return !!value && typeof value === 'object' && value.__eduEnc === ENC_MAGIC
}

/**
 * 开启加密：生成 vault + 返回内存中的 DEK。
 * @param {string} passphrase
 * @returns {Promise<{vault:Object, key:CryptoKey}>}
 */
export async function createStaticVault(passphrase) {
  assertCryptoAndPassphrase(passphrase)
  const salt = randomBytes(SALT_BYTES)
  const kek = await deriveKey(passphrase, salt, KDF_ITERATIONS)
  const dek = await generateDek()
  const wrap = await wrapDek(dek, kek)
  const verifierIv = randomBytes(IV_BYTES)
  const verifier = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: verifierIv },
    dek,
    new TextEncoder().encode(VERIFY_TEXT)
  )
  return {
    key: dek,
    vault: {
      magic: VAULT_MAGIC,
      format: FORMAT,
      enabled: true,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITERATIONS, salt: toBase64(salt) },
      wrap,
      verifier: { iv: toBase64(verifierIv), ciphertext: toBase64(new Uint8Array(verifier)) }
    }
  }
}

/**
 * 解锁：口令 → KEK → 解出 DEK，并用校验文验证 DEK。
 * @param {any} vault
 * @param {string} passphrase
 * @returns {Promise<CryptoKey>} 内存中的 DEK；口令错误抛错
 */
export async function unlockStaticVault(vault, passphrase) {
  assertCryptoAvailable()
  if (!isStaticVault(vault) || !vault.wrap || !vault.kdf?.salt || !vault.kdf?.iterations) {
    throw new Error('数据加密凭据结构不完整')
  }
  // KDF 参数闸门（与 crypto.validateEnvelope 同源常量）：vault 也可来自导入的
  // 备份/迁移文件，iterations 是解密端从文件里读出来的。不设上界时，一份把
  // iterations 写成 1e12 的畸形 vault 会让解锁卡死在不可中断的 PBKDF2 里，
  // 应用等同于被一个文件打死。盐长同样卡上界，防 base64 解出内存炸弹。
  const iterations = Number(vault.kdf.iterations)
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    throw new Error(`加密数据的迭代次数不在可接受范围（${MIN_ITERATIONS}–${MAX_ITERATIONS}）：${vault.kdf.iterations}`)
  }
  let salt
  try {
    salt = fromBase64(vault.kdf.salt)
  } catch (err) {
    throw new Error('加密数据的盐不是有效的 base64', { cause: err })
  }
  if (salt.length > MAX_SALT_BYTES) {
    throw new Error(`加密数据的盐长度异常（${salt.length} 字节）`)
  }
  const kek = await deriveKey(String(passphrase ?? ''), salt, iterations)
  let dek
  try {
    dek = await unwrapDek(vault, kek)
  } catch (err) {
    throw new Error('口令错误，无法解锁本机加密数据', { cause: err })
  }
  // 用校验文确认 DEK 正确（wrap 能解开已基本证明口令对，校验是第二道防线）。
  try {
    const text = await decryptText(dek, fromBase64(vault.verifier.iv), fromBase64(vault.verifier.ciphertext))
    if (text !== VERIFY_TEXT) throw new Error('校验失败')
  } catch (err) {
    throw new Error('口令错误，无法解锁本机加密数据', { cause: err })
  }
  return dek
}

/**
 * 改口令：用当前 DEK 重新包裹到新口令派生的 KEK 下。
 * @param {any} vault
 * @param {CryptoKey} dek 当前会话已解锁的 DEK
 * @param {string} newPassphrase
 * @returns {Promise<Object>} 新 vault
 */
export async function rewrapStaticVault(vault, dek, newPassphrase) {
  assertCryptoAndPassphrase(newPassphrase)
  if (!isStaticVault(vault)) throw new Error('数据加密凭据结构不完整')
  const salt = randomBytes(SALT_BYTES)
  const kek = await deriveKey(newPassphrase, salt, KDF_ITERATIONS)
  const wrap = await wrapDek(dek, kek)
  return { ...vault, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITERATIONS, salt: toBase64(salt) }, wrap }
}

/**
 * 加密一个集合（JSON.stringify 后 AES-GCM）。
 * @param {CryptoKey} dek
 * @param {any} value
 * @returns {Promise<Object>} 信封 { __eduEnc, iv, ciphertext }
 */
export async function encryptCollection(dek, value) {
  const iv = randomBytes(IV_BYTES)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    dek,
    new TextEncoder().encode(JSON.stringify(value))
  )
  return { __eduEnc: ENC_MAGIC, iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) }
}

/**
 * 解密一个集合信封。
 * @param {CryptoKey} dek
 * @param {any} envelope
 * @returns {Promise<any>} 还原出的集合值
 */
export async function decryptCollection(dek, envelope) {
  if (!isEncryptedCollection(envelope)) throw new Error('不是合法的加密数据')
  const text = await decryptText(dek, fromBase64(envelope.iv), fromBase64(envelope.ciphertext))
  try {
    return JSON.parse(text)
  } catch (err) {
    throw new Error('加密数据内容不是合法的 JSON（数据可能已被改动）', { cause: err })
  }
}

function assertCryptoAvailable() {
  if (!isCryptoAvailable()) throw new Error('当前环境不支持加密（WebCrypto 不可用）')
}

/** @param {string} passphrase */
function assertCryptoAndPassphrase(passphrase) {
  assertCryptoAvailable()
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`数据口令至少 ${MIN_PASSWORD_LENGTH} 位`)
  }
}

// 导出仅用于测试与持久化层复用（保持与 crypto.js 一致的调用口径）。
export { MIN_PASSWORD_LENGTH }
