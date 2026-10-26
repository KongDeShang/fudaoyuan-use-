// @ts-check

const crypto = require('crypto')

/**
 * 局域网同步的载荷加密（B3-4）。
 *
 * 配对时中枢为节点签发随机会话 token（两端各持一份），这里用 scrypt 把它派生
 * 成 AES-256-GCM 密钥，对每次 push / pull / 附件的请求与响应体做加密。
 * 握手阶段（/hello /pair）与发现仍走明文：配对码短时有效、只用于首次配对。
 */

const SALT = Buffer.from('edu-workbench-cadre-sync-v1', 'utf8')

/**
 * 由会话 token 派生 32 字节 AES 密钥。
 * @param {string} token
 * @returns {Buffer}
 */
function deriveKey(token) {
  return crypto.scryptSync(String(token || ''), SALT, 32)
}

/**
 * 把 payload 加密成信封（v2）：iv / ct / tag 均为 base64。
 * @param {Buffer} key
 * @param {any} payload
 * @returns {{v:number, iv:string, ct:string, tag:string}}
 */
function encryptEnvelope(key, payload) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const plaintext = Buffer.from(JSON.stringify(payload === undefined ? {} : payload), 'utf8')
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    v: 2,
    iv: iv.toString('base64'),
    ct: ct.toString('base64'),
    tag: tag.toString('base64')
  }
}

/**
 * 解出信封里的 payload；信封版本不符 / 认证失败都会抛错。
 * @param {Buffer} key
 * @param {any} envelope
 * @returns {any}
 */
function decryptEnvelope(key, envelope) {
  if (!envelope || envelope.v !== 2) throw new Error('不是加密信封')
  const iv = Buffer.from(String(envelope.iv || ''), 'base64')
  const ct = Buffer.from(String(envelope.ct || ''), 'base64')
  const tag = Buffer.from(String(envelope.tag || ''), 'base64')
  if (iv.length !== 12 || tag.length !== 16) throw new Error('加密信封字段不完整')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(ct), decipher.final()])
  return JSON.parse(plaintext.toString('utf8'))
}

module.exports = { deriveKey, encryptEnvelope, decryptEnvelope }
