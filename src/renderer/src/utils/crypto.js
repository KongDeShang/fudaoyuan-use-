/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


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

/**
 * 可接受的迭代次数区间 —— **必须设上界**。
 *
 * 迭代次数是**解密端从文件里读出来的**：打开一份别人的备份，就按那份文件说的
 * 次数去烧 CPU。600000 次在这台机器上大约半秒，而一个把 iterations 写成
 * 1e12 的文件会让标签页卡死在 PBKDF2 里 —— 同步、不可中断、进度为零，
 * 用户看到的是"点了导入，界面就再也不动了"，强杀进程之外没有出路。
 * 解密是**在用户已经信任这份文件之后**才发生的事，所以这不是"防坏人拿到数据"，
 * 而是"别让一个畸形文件把应用变成砖头"。
 *
 * 上界取 500 万：比当前值高 8 倍，将来调高迭代次数不会误伤旧实现，
 * 而再往上就不是"更安全的备份"，是构造出来的负载。
 * 下界 10000 不是安全边界（弱化的只有那份文件自己的强度），只是把明显畸形的值挡掉。
 */
export const MIN_ITERATIONS = 10000
export const MAX_ITERATIONS = 5000000
/** 盐与 IV 的长度也要卡：base64 解出一个几百 MB 的"盐"同样是内存炸弹。 */
export const MAX_SALT_BYTES = 64

/** @param {any} bytes */
function toBase64(bytes) {
  let s = ''
  const view = new Uint8Array(bytes)
  for (let i = 0; i < view.length; i++) s += String.fromCharCode(view[i])
  return btoa(s)
}

/** @param {any} str */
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

/** @param {number} n */
function randomBytes(n) {
  const buf = new Uint8Array(n)
  crypto.getRandomValues(buf)
  return buf
}

/** @param {any} password @param {any} salt @param {any} iterations */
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
export function isEncryptedBackup(/** @type {any} */ data) {
  return !!data && typeof data === 'object' && data.magic === MAGIC
}

/**
 * 校验信封的算法与 KDF 参数，**在派生密钥之前**。
 *
 * 单列一个函数是为了让"参数是否可接受"成为可单独测试、可单独引用的规则 ——
 * 这里是"文件说什么就照做什么"的唯一一处，散在 decryptBackup 里就不会有人再检查。
 * 通过时顺手把 base64 解好返回，省掉解密端第二次解码与第二处 try/catch。
 *
 * @returns {{ok: true, iterations: number, salt: Uint8Array, iv: Uint8Array}
 *          | {ok: false, error: string}}
 */
/**
 * 信封参数闸门。返回写成带可选字段的**单一形状** —— 写成 ok 联合时，
 * 调用方 `checked.error` / `checked.iv` 都会因为「另一支没有这个字段」报错
 * （本项目的第三条类型化定式，理由见 modelQuery.validateQuery）。
 * @returns {{ok:boolean, error?:string, iterations?:number, salt?:any, iv?:any}}
 */
export function validateEnvelope(/** @type {any} */ envelope) {
  if (!isEncryptedBackup(envelope)) return { ok: false, error: '不是加密备份文件' }
  const { kdf, cipher, ciphertext } = envelope
  if (!kdf?.salt || !kdf?.iterations || !cipher?.iv || !ciphertext) {
    return { ok: false, error: '加密备份文件结构不完整' }
  }
  // 算法名必须是我们认的那两个：不认却继续走下去，只会得到一个
  // "口令错误，或文件已损坏"的误导提示（其实是算法对不上）。
  if (kdf.name && kdf.name !== 'PBKDF2') return { ok: false, error: `不支持的密钥派生算法：${kdf.name}` }
  if (kdf.hash && kdf.hash !== 'SHA-256') return { ok: false, error: `不支持的哈希算法：${kdf.hash}` }
  if (cipher.name && cipher.name !== 'AES-GCM') return { ok: false, error: `不支持的加密算法：${cipher.name}` }

  const iterations = Number(kdf.iterations)
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    return {
      ok: false,
      error: `加密备份的迭代次数不在可接受范围（${MIN_ITERATIONS}–${MAX_ITERATIONS}）：${kdf.iterations}`
    }
  }

  let salt
  let iv
  try {
    salt = fromBase64(kdf.salt)
    iv = fromBase64(cipher.iv)
  } catch (_) {
    return { ok: false, error: '加密备份的盐或 IV 不是有效的 base64' }
  }
  if (salt.length < SALT_BYTES || salt.length > MAX_SALT_BYTES) {
    return { ok: false, error: `加密备份的盐长度异常（${salt.length} 字节）` }
  }
  if (iv.length !== IV_BYTES) {
    return { ok: false, error: `加密备份的 IV 长度异常（${iv.length} 字节，应为 ${IV_BYTES}）` }
  }
  return { ok: true, iterations, salt, iv }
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
 * @param {any} envelope - isEncryptedBackup() 通过的对象
 * @param {string} password
 * @returns {Promise<Object>} 还原出的备份数据
 */
export async function decryptBackup(envelope, password) {
  if (!isCryptoAvailable()) {
    throw new Error('当前环境不支持解密（WebCrypto 不可用）')
  }
  // 参数先过闸：迭代次数上限、盐/IV 长度、算法名 —— 全在派生密钥之前判完，
  // 免得一个畸形信封变成一次烧满 CPU 的 PBKDF2（见 MIN_ITERATIONS 的说明）。
  const checked = validateEnvelope(envelope)
  if (!checked.ok) throw new Error(checked.error)
  const { iterations, salt, iv } = checked
  const ciphertext = envelope.ciphertext

  const key = await deriveKey(String(password ?? ''), salt, iterations)

  let plain
  try {
    plain = await crypto.subtle.decrypt(
      // `iv` 是 Uint8Array；TS 7 的 typed-array 泛型把它标成 `Uint8Array<ArrayBufferLike>`，
      // 而 WebCrypto 的入参要 `BufferSource`（buffer 必须是 ArrayBuffer 而非 SharedArrayBuffer）。
      // 运行时它就是普通 Uint8Array，这里照实转一下，不改行为。
      { name: 'AES-GCM', iv: /** @type {any} */ (iv) },
      key,
      fromBase64(ciphertext)
    )
  } catch (err) {
    // GCM 校验失败：无法区分口令错和文件损坏，两者都指向同一句提示。
    // 原始错误挂在 cause 上，便于排查"真的是口令错"还是"信封字段畸形"。
    throw new Error('口令错误，或备份文件已损坏', { cause: err })
  }

  // 解密成功只说明**这份密文是用这个口令加的**，不说明明文是什么形状：
  // 万一解开一段不是 JSON 的内容（改过的文件、别的程序按同格式写的），
  // `JSON.parse` 会抛英文原文，而调用方（backupFlow）是 `'解密失败：' + err.message` 直接显示的。
  let payload
  try {
    payload = JSON.parse(new TextDecoder().decode(plain))
  } catch (err) {
    throw new Error('备份内容不是合法的 JSON（文件可能被改过，或不是本应用导出的加密备份）', { cause: err })
  }
  return payload
}

/**
 * 供静态加密（utils/staticCrypto.js）复用的底层原语 —— 避免 PBKDF2/AES-GCM
 * 与 base64 约定在两处漂移。这里只暴露"无业务含义"的工具函数，不改备份语义。
 */
export { randomBytes, toBase64, fromBase64, deriveKey }
