/* ==================================================
 * 班干部授权包 · 签名信任锚
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 授权包（.ewcadre.json）的 ECDSA P-256 签名信任锚。
 *
 * ── 为什么签名 ─────────────────────────────────────────────────
 * 授权包里带着可直接用于登录校验的凭据派生值，过去任何人都能用文本编辑器
 * 伪造一份「辅导员下发」的包。加上非对称签名后：辅导员端导出时用私钥签名，
 * 班干部端导入时用内置公钥验签，伪造或篡改的包直接被拒绝。
 *
 * ── 信任边界（要说清楚，不装强） ────────────────────────────────
 * 私钥硬编码在两端共享代码里（统一安装包本来就把两端渲染层都打进安装目录），
 * 所以这个签名防的是「随手伪造/篡改 JSON」，不防「解包提取私钥的攻击者」。
 * 授权包泄露本身是 bearer 凭据问题，靠「重新下发即作废旧凭据」收敛，
 * 见 cadreAccounts.js 头部注释与 docs/cadre-accounts.md。
 *
 * 本文件是纯函数 + WebCrypto，两端与单测共用同一套规则。
 */

/** 授权包签名字段版本；算法或密钥轮换时 +1，旧版本按「不支持」拒绝。 */
export const AUTHORIZATION_SIGNATURE_VERSION = 1
export const AUTHORIZATION_SIGNATURE_ALGO = 'ecdsa-p256-sha256'

/* 密钥对为一次性生成后固化（node:crypto generateKeyPairSync ec prime256v1）。
 * 更换密钥必须同时更新这里并重新下发全部授权包。 */
const TRUST_PRIVATE_KEY_PKCS8_B64 = 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgEJoof/4azbSbSR/BuZDyTsUGfojVWeUaNvoN2v66ySGhRANCAATpzlRAIBJO+Hq8fF5WOrjxsrgAecenuwY9M2lgzVH176pEEGdXI1v8X+aAQAP86t6+VY9Tf1Wifk+IpgBnjUNJ'
const TRUST_PUBLIC_KEY_SPKI_B64 = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE6c5UQCASTvh6vHxeVjq48bK4AHnHp7sGPTNpYM1R9e+qRBBnVyNb/F/mgEAD/OrevlWPU39Von5PiKYAZ41DSQ=='

/** @param {string} value */
function base64ToBytes(value) {
  const binary = atob(value)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i)
  return out
}

/** @param {Uint8Array} bytes */
function bytesToBase64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function assertWebCrypto() {
  if (!globalThis.crypto || !crypto.subtle) {
    throw new Error('当前环境不支持授权包签名（WebCrypto 不可用）')
  }
}

/**
 * 稳定序列化：对象键递归排序后拼接。签名双方对同一份数据
 * （写入端的对象、读入端 JSON.parse 的结果）必须得到完全一致的字符串。
 * @param {any} value
 * @returns {string}
 */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    const scalar = JSON.stringify(value)
    return scalar === undefined ? 'null' : scalar
  }
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
}

/** @returns {Promise<CryptoKey>} */
async function importSignKey() {
  assertWebCrypto()
  return crypto.subtle.importKey(
    'pkcs8',
    /** @type {any} */ (base64ToBytes(TRUST_PRIVATE_KEY_PKCS8_B64)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  )
}

/** @returns {Promise<CryptoKey>} */
async function importVerifyKey() {
  assertWebCrypto()
  return crypto.subtle.importKey(
    'spki',
    /** @type {any} */ (base64ToBytes(TRUST_PUBLIC_KEY_SPKI_B64)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  )
}

/**
 * 对授权包载荷签名（ECDSA P-256 + SHA-256），返回 base64 签名值。
 * 载荷是不含 signature / signatureVersion 字段的包对象。
 * @param {any} payload
 * @returns {Promise<string>}
 */
export async function signAuthorizationPayload(payload) {
  const key = await importSignKey()
  const data = new TextEncoder().encode(stableStringify(payload))
  const bits = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, data)
  return bytesToBase64(new Uint8Array(bits))
}

/**
 * 校验授权包签名。签名缺失、格式坏、或与载荷不一致一律 false。
 * @param {any} payload 不含签名字段的包载荷
 * @param {any} signature 签名值（base64）
 * @returns {Promise<boolean>}
 */
export async function verifyAuthorizationPayloadSignature(payload, signature) {
  const value = String(signature == null ? '' : signature)
  if (!value) return false
  try {
    const key = await importVerifyKey()
    const data = new TextEncoder().encode(stableStringify(payload))
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      /** @type {any} */ (base64ToBytes(value)),
      data
    )
  } catch (_) {
    return false
  }
}
