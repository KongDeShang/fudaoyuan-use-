// @ts-check

const crypto = require('crypto')
const zlib = require('zlib')

/**
 * 局域网同步的载荷加密（B3-4）。
 *
 * 配对时中枢为节点签发随机会话 token（两端各持一份），这里用 scrypt 把它派生
 * 成 AES-256-GCM 密钥，对每次 push / pull / 附件的请求与响应体做加密。
 * 握手阶段（/hello /pair）与发现仍走明文：配对码短时有效、只用于首次配对。
 */

const SALT = Buffer.from('edu-workbench-cadre-sync-v1', 'utf8')
const CHUNK_MAGIC = Buffer.from('EWB1', 'utf8')

/**
 * 由会话 token 派生 32 字节 AES 密钥。
 * @param {string} token
 * @returns {Buffer}
 */
function deriveKey(token) {
  return crypto.scryptSync(String(token || ''), SALT, 32)
}

/**
 * 会话密钥缓存；scrypt 只在新会话第一次请求时执行。
 * @param {(token:string)=>Buffer} [derive]
 */
function createSessionKeyCache(derive = deriveKey) {
  const keys = new Map()
  return {
    /** @param {string} token */
    get(token) {
      const keyId = String(token || '')
      if (!keyId) return null
      let key = keys.get(keyId)
      if (!key) {
        key = derive(keyId)
        keys.set(keyId, key)
      }
      return key
    },
    /** @param {string} token */
    delete(token) {
      return keys.delete(String(token || ''))
    },
    clear() {
      keys.clear()
    }
  }
}

/** @param {any} context */
function chunkAad(context) {
  return Buffer.from(JSON.stringify([
    String(context.classId || ''),
    String(context.deviceId || ''),
    String(context.sha256 || '').toLowerCase(),
    Number(context.offset) || 0,
    Number(context.length) || 0,
    Number(context.totalBytes) || 0,
    Number(context.chunkSize) || 0,
    String(context.fileId || ''),
    String(context.ownerType || ''),
    String(context.ownerId || ''),
    String(context.ownerRefsJson || ''),
    String(context.name || ''),
    String(context.ext || ''),
    String(context.nonce || ''),
    String(context.direction || '')
  ]), 'utf8')
}

/**
 * 二进制分块：magic + iv + tag + ciphertext。
 * @param {Buffer} key
 * @param {Buffer|Uint8Array} data
 * @param {any} context
 */
function encryptBinaryChunk(key, data, context) {
  const plaintext = Buffer.isBuffer(data) ? data : Buffer.from(/** @type {any} */ (data))
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(chunkAad(context))
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return Buffer.concat([CHUNK_MAGIC, iv, cipher.getAuthTag(), ciphertext])
}

/**
 * @param {Buffer} key
 * @param {Buffer|Uint8Array} packet
 * @param {any} context
 */
function decryptBinaryChunk(key, packet, context) {
  const buf = Buffer.isBuffer(packet) ? packet : Buffer.from(packet)
  if (buf.length < 32 || !buf.subarray(0, 4).equals(CHUNK_MAGIC)) throw new Error('二进制分块格式无效')
  const iv = buf.subarray(4, 16)
  const tag = buf.subarray(16, 32)
  const ciphertext = buf.subarray(32)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(chunkAad(context))
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

/**
 * @param {Buffer} key
 * @param {any} context
 */
function signChunkContext(key, context) {
  return crypto.createHmac('sha256', key)
    .update(chunkAad({ ...context, direction: 'request' }))
    .digest('hex')
}

/**
 * @param {Buffer} key
 * @param {any} context
 * @param {string} signature
 */
function verifyChunkContext(key, context, signature) {
  const expected = Buffer.from(signChunkContext(key, context), 'hex')
  let received
  try {
    received = Buffer.from(String(signature || ''), 'hex')
  } catch (_) {
    return false
  }
  return received.length === expected.length && crypto.timingSafeEqual(received, expected)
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
  const raw = Buffer.from(JSON.stringify(payload === undefined ? {} : payload), 'utf8')
  const compressed = raw.length >= 1024
  const plaintext = compressed ? zlib.brotliCompressSync(raw) : raw
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    v: 2,
    ...(compressed ? { z: 'br' } : {}),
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
  let plaintext = Buffer.concat([decipher.update(ct), decipher.final()])
  if (envelope.z === 'br') plaintext = zlib.brotliDecompressSync(plaintext)
  else if (envelope.z) throw new Error('不支持的压缩格式')
  return JSON.parse(plaintext.toString('utf8'))
}

module.exports = {
  CHUNK_MAGIC,
  deriveKey,
  createSessionKeyCache,
  encryptEnvelope,
  decryptEnvelope,
  encryptBinaryChunk,
  decryptBinaryChunk,
  signChunkContext,
  verifyChunkContext
}
