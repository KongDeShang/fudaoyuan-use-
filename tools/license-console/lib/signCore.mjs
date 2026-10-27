/**
 * 签发内核：**复用** scripts/license-gen.mjs 的 makeCode，不另抄一份。
 *
 * ── 为什么强调"复用"而不是"实现一遍" ────────────────────────────
 * 档位清单现在有三处副本（`license.js` 的 `VALID_TIERS`、`featureFlags.js` 的
 * `TIER_IDS`、`license-gen.mjs` 的 `VALID_TIERS`），靠 `tests/tierDoc.test.js`
 * 按源码文本比对钉住一致。控制台再抄第四份，那条测试就盖不住它了 ——
 * 而"签发端少一档、验签端多一档"的后果是"造出来的码激活不了"，且不报错。
 *
 * 所以这里只做三件事：**校验业务规则 → 调 makeCode → 把签出来的码解回载荷**。
 * 最后一步是刻意的：台账里记的 `lic/tier/exp` 是从**真实签出的那串码**里解出来的，
 * 不是另存一份入参 —— 这样"台账记的"与"码里的"在结构上不可能不一致。
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
// 签发逻辑的唯一实现（见上）
import { makeCode, VALID_TIERS, VALID_PRODUCTS, segment } from '../../../scripts/license-gen.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(HERE, '..', '..', '..')

export const PUB_PATH = path.join(ROOT, 'src', 'main', 'license-public.pem')
export const PRIV_PATH = path.join(ROOT, 'scripts', 'license-keys', 'private.pem')

export const TIERS = VALID_TIERS
export const PRODUCTS = VALID_PRODUCTS
export const MAX_BATCH = 200

/**
 * 档位/产品的显示名（只给签发端界面与 CLI 用，不参与签发/验签）。
 *
 * 档位中文名以渲染层 `featureFlags.js` 的 `TIER_NAMES` 为唯一口径 —— 这里再写一份
 * 是因为主进程/Vue 模块在 Node 里 import 不了；`tests/tierDoc.test.js` 按源码文本
 * 钉住两处一致，防止界面卖「专业版」而验签端只认「标准版」。
 */
export const TIER_LABELS = Object.freeze({ basic: '基础版', standard: '标准版' })
export const PRODUCT_LABELS = Object.freeze({ counselor: '辅导员端', cadre: '班委端' })

/**
 * 可签发的档位。
 *
 * 基础版永久免费：客户端不激活就是基础版（`DEFAULT_TIER='basic'`），签一枚基础版码
 * 只会把试用中的标准版用户当场降级 —— 产品上没有「卖基础版」这件事。
 * 内核仍认 basic 的签名（历史码、降级、CLI 自测），只是网页签发端只签 standard。
 */
export const SIGNABLE_TIERS = Object.freeze(['standard'])

/** 签发页的档位/产品卡片文案（顺序即展示顺序；由 apiMeta 原样下发，界面不再手写） */
export const TIER_META = Object.freeze([
  { id: 'basic', name: TIER_LABELS.basic, desc: '永久免费 · 无需激活码', signable: false },
  { id: 'standard', name: TIER_LABELS.standard, desc: '标准档 · 含 AI（满血）', signable: true }
])

export const PRODUCT_META = Object.freeze([
  { id: 'counselor', name: PRODUCT_LABELS.counselor, desc: '辅导员工作台激活码' },
  { id: 'cadre', name: PRODUCT_LABELS.cadre, desc: '班干部工作台激活码（单班）' }
])

/* ────────────────────────── base64url ────────────────────────── */

function fromBase64Url(s) {
  const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/')
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
  return Buffer.from(b64 + pad, 'base64')
}

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 与客户端同一条规则：只去空白，**不能**删连字符（它是 base64url 的合法字符） */
export function normalizeCode(code) {
  return String(code || '').replace(/\s+/g, '')
}

/**
 * 从激活码里解出载荷。用**展开结果**而不是入参来填台账（见文件头）。
 * @returns {object} payload
 */
export function decodePayload(code) {
  const clean = normalizeCode(code)
  const dot = clean.indexOf('.')
  if (dot <= 0) throw new Error('激活码格式不正确（缺少分隔点）')
  return JSON.parse(fromBase64Url(clean.slice(0, dot)).toString('utf8'))
}

/* ────────────────────────── 业务校验 ────────────────────────── */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * 签发前的业务校验。`makeCode` 自己也会校验档位/日期格式/席位，
 * 这里补的是它**不判**的那几条（尤其是"别签出一枚出生就过期的码"）。
 */
export function validateIssue({ tier, exp, seat, count, product = 'counselor' }, today = new Date().toISOString().slice(0, 10)) {
  const errors = []
  if (!TIERS.includes(tier)) errors.push(`档位非法：${tier}（合法：${TIERS.join('/')}）`)
  if (!PRODUCTS.includes(product)) errors.push(`产品非法：${product}（合法：${PRODUCTS.join('/')}）`)
  if (!DATE_RE.test(String(exp || ''))) errors.push(`有效期格式应为 YYYY-MM-DD：${exp}`)
  else if (String(exp) < today) errors.push(`有效期 ${exp} 早于今天（${today}）—— 会签出一枚出生就过期的码`)
  if (!Number.isInteger(seat) || seat < 1) errors.push(`席位应为 ≥1 的整数：${seat}`)
  if (!Number.isInteger(count) || count < 1) errors.push(`数量应为 ≥1 的整数：${count}`)
  else if (count > MAX_BATCH) errors.push(`一次最多签 ${MAX_BATCH} 个（防止手误签出一大批）：${count}`)
  return { ok: errors.length === 0, errors }
}

/* ────────────────────────── 签发 ────────────────────────── */

/**
 * 签一枚（不写台账 —— 落账由调用方决定，这样"先看一遍要签什么"是可能的）。
 *
 * @returns {{code:string, payload:object, segmented:string}}
 */
export function issueOne({ tier, exp, seat, iss, nowIso, product = 'counselor' }) {
  const code = makeCode({ tier, exp, seat, iss, product })
  const payload = decodePayload(code)
  if (nowIso) payload.iat = nowIso // 仅测试用：makeCode 内部取的是当天
  return { code, payload, segmented: segment(code) }
}

/**
 * 批号：`B` + 日期 + 当日序号（`B20260214-001`）。
 * 序号由调用方从台账里数**当天已有的批次数**得到 —— 这里只负责拼，不负责去重。
 */
export function batchId(dateStr, seq) {
  const d = String(dateStr).replace(/-/g, '')
  return `B${d}-${String(seq).padStart(3, '0')}`
}

/* ────────────────────────── 验签（与客户端同一条路径） ────────────────────────── */

function publicKeyOf(pubPem) {
  return pubPem || fs.readFileSync(PUB_PATH, 'utf8')
}

/**
 * 用**随包公钥**验一枚码 —— 走的是与 license.js 完全相同的那条路径
 * （`crypto.verify('RSA-SHA256', 原始载荷字节, 公钥, 签名)`）。
 *
 * 控制台的"自检"就是靠它：签一批出来、逐枚验一遍。它保证的是
 * "我签的码在装了这个包的应用上能验过"，而不只是"我的代码自己觉得对"。
 */
export function verifyCode(code, pubPem) {
  const clean = normalizeCode(code)
  const dot = clean.indexOf('.')
  if (dot <= 0 || dot >= clean.length - 1) return { ok: false, reason: '激活码格式不正确' }
  let payloadBytes, payload
  try {
    payloadBytes = fromBase64Url(clean.slice(0, dot))
    payload = JSON.parse(payloadBytes.toString('utf8'))
  } catch (_) {
    return { ok: false, reason: '激活码内容无法解析（可能已损坏）' }
  }
  let valid
  try {
    valid = crypto.verify('RSA-SHA256', payloadBytes, publicKeyOf(pubPem), fromBase64Url(clean.slice(dot + 1)))
  } catch (e) {
    return { ok: false, reason: `签名校验失败：${(e && e.message) || e}` }
  }
  if (!valid) return { ok: false, reason: '激活码无效（签名不匹配）' }
  return { ok: true, payload }
}

/* ────────────────────────── 密钥状态 ────────────────────────── */

function fingerprintOf(pem) {
  const der = crypto.createPublicKey(pem).export({ type: 'spki', format: 'der' })
  return 'SHA256:' + crypto.createHash('sha256').update(der).digest('hex').slice(0, 16)
}

/**
 * 密钥现状：随包公钥的指纹，以及"本地私钥能不能签出它认的码"。
 *
 * `pairing: 'no-private'` 时**不是错误**（构建不需要私钥），但控制台不能签发 ——
 * 调用方要据此明确拒绝，而不是生成一堆没人能激活的码。
 */
export function keyInfo() {
  const pubPem = fs.existsSync(PUB_PATH) ? fs.readFileSync(PUB_PATH, 'utf8') : null
  const hasPriv = fs.existsSync(PRIV_PATH)
  const out = {
    pubPath: PUB_PATH,
    privPath: PRIV_PATH,
    hasPrivate: hasPriv,
    publicFingerprint: pubPem ? fingerprintOf(pubPem) : null,
    privateFingerprint: null,
    pairing: 'unknown'
  }
  if (!pubPem) { out.pairing = 'no-public'; return out }
  if (!hasPriv) { out.pairing = 'no-private'; return out }
  const privPem = fs.readFileSync(PRIV_PATH, 'utf8')
  try {
    out.privateFingerprint = fingerprintOf(privPem)
  } catch (_) {
    out.pairing = 'bad-private'
    return out
  }
  try {
    const probe = Buffer.from('license-console-pairing-check', 'utf8')
    const sig = crypto.sign('RSA-SHA256', probe, crypto.createPrivateKey(privPem))
    out.pairing = crypto.verify('RSA-SHA256', probe, pubPem, sig) ? 'ok' : 'mismatch'
  } catch (_) {
    out.pairing = 'mismatch'
  }
  return out
}

/** 导出给测试与 CLI 用 */
export { toBase64Url, fromBase64Url }
