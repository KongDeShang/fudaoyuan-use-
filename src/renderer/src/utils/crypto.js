/**
 * 备份加密 —— AES-256-GCM + PBKDF2-SHA256，全部走 WebCrypto，无第三方依赖、可离线运行。
 *
 * 为什么需要：导出的明文备份里含学号、身份证号、心理摸排、处分记录、家庭困难认定
 * 这类学生个人敏感信息，而备份文件的常见去向是 U 盘、微信、网盘。
 *
 * 设计要点：
 *   - 口令派生用 PBKDF2-SHA256 + 随机盐（每次导出都新生成），迭代次数写进信封，
 *     以后可以调高而不破坏旧文件的可解密性。
 *   - AES-GCM 自带认证标签，因此**口令错和文件被改写都表现为解密失败**，
 *     不需要额外 HMAC，也不会出现"解密出一堆垃圾"这种静默错误。
 *   - 信封是自描述的普通 JSON，解密端只看 magic 字段判断是不是加密备份。
 */

const MAGIC = 'edu-workbench-encrypted'
const FORMAT = 1

/** OWASP 对 PBKDF2-HMAC-SHA256 的推荐值。迭代次数写进信封，可随硬件升级调高。 */
const KDF_ITERATIONS = 600000
const SALT_BYTES = 16
const IV_BYTES = 12
/** 备份口令保护的是学生隐私数据，不接受弱口令。 */
export const MIN_PASSWORD_LENGTH = 8

function toBase64(bytes) {
  let s = ''
  const view = new Uint8Array(bytes)
  for (let i = 0; i < view.length; i++) s += String.fromCharCode(view[i])
  return btoa(s)
}

function fromBase64(str) {
  const bin = atob(str)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** WebCrypto 只在安全上下文可用；file:// 与 localhost 都算，但要有兜底提示。 */
export function isCryptoAvailable() {
  return typeof crypto !== 'undefined' && !!crypto.subtle && !!crypto.getRandomValues
}

function randomBytes(n) {
  const buf = new Uint8Array(n)
  crypto.getRandomValues(buf)
  return buf
}

async function deriveKey(password, salt, iterations) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

/** 判断一个已解析的 JSON 对象是不是本模块产出的加密备份信封。 */
export function isEncryptedBackup(data) {
  return !!data && typeof data === 'object' && data.magic === MAGIC
}

/**
 * 加密备份数据。
 * @param {Object} data - buildBackupPayload() 的产物
 * @param {string} password
 * @returns {Promise<Object>} 自描述的加密信封，可直接 JSON.stringify 存盘
 */
export async function encryptBackup(data, password) {
  if (!isCryptoAvailable()) {
    throw new Error('当前环境不支持加密（WebCrypto 不可用）')
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`备份口令至少 ${MIN_PASSWORD_LENGTH} 位`)
  }

  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const key = await deriveKey(password, salt, KDF_ITERATIONS)

  const plaintext = new TextEncoder().encode(JSON.stringify(data))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)

  return {
    magic: MAGIC,
    format: FORMAT,
    exportedAt: new Date().toISOString(),
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: KDF_ITERATIONS,
      salt: toBase64(salt)
    },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    ciphertext: toBase64(ciphertext)
  }
}

/**
 * 解密备份。口令错误或文件被篡改都会抛错（GCM 认证标签校验失败）。
 * @param {Object} envelope - isEncryptedBackup() 通过的对象
 * @param {string} password
 * @returns {Promise<Object>} 还原出的备份数据
 */
export async function decryptBackup(envelope, password) {
  if (!isCryptoAvailable()) {
    throw new Error('当前环境不支持解密（WebCrypto 不可用）')
  }
  if (!isEncryptedBackup(envelope)) {
    throw new Error('不是加密备份文件')
  }
  const { kdf, cipher, ciphertext } = envelope
  if (!kdf?.salt || !kdf?.iterations || !cipher?.iv || !ciphertext) {
    throw new Error('加密备份文件结构不完整')
  }

  const key = await deriveKey(
    String(password ?? ''),
    fromBase64(kdf.salt),
    kdf.iterations
  )

  let plain
  try {
    plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(cipher.iv) },
      key,
      fromBase64(ciphertext)
    )
  } catch (err) {
    // GCM 校验失败：无法区分口令错和文件损坏，两者都指向同一句提示。
    // 原始错误挂在 cause 上，便于排查"真的是口令错"还是"信封字段畸形"。
    throw new Error('口令错误，或备份文件已损坏', { cause: err })
  }

  return JSON.parse(new TextDecoder().decode(plain))
}
