/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const crypto = require('crypto')

/**
 * 主进程备份加密（F1）：Node crypto 实现的 AES-256-GCM + PBKDF2-HMAC-SHA256，
 * 信封格式与渲染层 `utils/crypto.js`（WebCrypto）**逐字段一致**，
 * 这样完整备份 ZIP 内加密的 backup.json 能被渲染层的老解密路径读回。
 */

const MAGIC = 'edu-workbench-encrypted'
const FORMAT = 1
const KDF_ITERATIONS = 600000
const SALT_BYTES = 16
const IV_BYTES = 12
const MIN_PASSWORD_LENGTH = 8

/** @param {Buffer} buf */
function b64(buf) {
  return Buffer.from(buf).toString('base64')
}

/** @param {string} s */
function unb64(s) {
  return Buffer.from(String(s || ''), 'base64')
}

/**
 * 加密一份数据，返回自描述信封（可直接 JSON.stringify 存盘）。
 * @param {any} data
 * @param {string} password
 */
function encryptBackupNode(data, password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`备份口令至少 ${MIN_PASSWORD_LENGTH} 位`)
  }
  const salt = crypto.randomBytes(SALT_BYTES)
  const iv = crypto.randomBytes(IV_BYTES)
  const key = crypto.pbkdf2Sync(password, salt, KDF_ITERATIONS, 32, 'sha256')
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const plaintext = Buffer.from(JSON.stringify(data), 'utf8')
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    magic: MAGIC,
    format: FORMAT,
    exportedAt: new Date().toISOString(),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITERATIONS, salt: b64(salt) },
    cipher: { name: 'AES-GCM', iv: b64(iv) },
    ciphertext: b64(Buffer.concat([ciphertext, tag]))
  }
}

/** 判断一个已解析的 JSON 是不是加密信封。
 * @param {any} data
 */
function isEncryptedEnvelope(data) {
  return !!data && typeof data === 'object' && data.magic === MAGIC
}

/**
 * 解密一份信封，返回原始数据。口令错误/结构非法抛异常。
 * @param {any} envelope
 * @param {string} password
 */
function decryptBackupNode(envelope, password) {
  if (!isEncryptedEnvelope(envelope)) throw new Error('不是加密备份')
  const iterations = Number(envelope.kdf && envelope.kdf.iterations)
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 5000000) {
    throw new Error('加密备份的迭代次数异常')
  }
  const salt = unb64(envelope.kdf.salt)
  const iv = unb64(envelope.cipher.iv)
  if (salt.length < SALT_BYTES || salt.length > 64) throw new Error('加密备份的盐长度异常')
  if (iv.length !== IV_BYTES) throw new Error('加密备份的 IV 长度异常')
  const key = crypto.pbkdf2Sync(String(password || ''), salt, iterations, 32, 'sha256')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  const blob = unb64(envelope.ciphertext)
  const tag = blob.subarray(blob.length - 16)
  const ciphertext = blob.subarray(0, blob.length - 16)
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return JSON.parse(plaintext.toString('utf8'))
}

module.exports = { encryptBackupNode, decryptBackupNode, isEncryptedEnvelope }
