/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 离线激活码验证（1.1）
 *
 * 主进程唯一权威：验签、写授权、查状态都在这里。
 * 渲染层只从 IPC 问结果 —— 它拿到的"已激活/档位/到期"是主进程算完的结论，
 * 不是一个可以被手改的字符串。localStorage 里那份档位偏好（tierStore）
 * 只是**界面记忆**，真正生效以这里为准。
 *
 * 验签流程（纯函数，node 可测）：
 *   1. 去除空格/连字符，按 "." 拆 payload 与签名
 *   2. base64url → JSON → 结构校验（lic/tier/exp/seat/iss/iat/ver）
 *   3. crypto.verify('RSA-SHA256') 验签（内置公钥 license-public.pem）
 *   4. 业务校验：tier 合法 / exp 未过（按自然日）/ seat ≥1
 *
 * 授权落盘：userData/license.json —— 不进 IndexedDB（不随备份走），
 * 卸载重装（NSIS deleteAppDataOnUninstall:false）授权保留。
 *
 * 设备绑定（1.2 加固）：激活时把本机设备指纹与分量摘要写进 license.json；
 * 之后每次查状态都校验"是否仍是当初激活的那台机器"，不一致即按未激活处理，
 * 堵住"把已激活的 userData 目录拷到别的电脑直接生效"这条路。判定走 deviceId.js
 * 的 sameDevice（宽松容错，避免换网卡/改主机名这类"没换机"被误杀）。
 */

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { deviceIdentity, sameDevice } = require('./deviceId')
const { loadRevokedIds, normalizeLicId } = require('./startup/revoked')
const { trialStatus } = require('./trial')
// 授权凭据走原子写（与备份同一套次序：临时文件 → fsync → rename）
const { writeJsonAtomic } = require('./atomicWrite')

const LICENSE_FILE = 'license.json'
/**
 * 合法档位。**必须与渲染层 `features/featureFlags.js` 的 `TIER_IDS` 逐字相同**：
 * 这里管"激活码里允许出现哪个档位"，那边管"界面上有哪些档位" —— 两处一分家，
 * 就会出现"界面里卖着旗舰版、验签说档位非法"这种谁也说不通的状态。
 *
 * 主进程是 CJS（package.json 的 type=commonjs），import 不了渲染层的 ESM 模块，
 * 这份清单只能手抄 —— 由 `tests/tierDoc.test.js` 按源码文本比对兜住。
 * 两档收敛：原 pro/flagship/team 激活码由 LEGACY_TIER_ALIAS 归一化到 standard，不失效。
 */
const VALID_TIERS = ['basic', 'standard']
/** @type {Record<string, string>} */
const LEGACY_TIER_ALIAS = { team: 'standard', pro: 'standard', flagship: 'standard' }
/** 合法产品。激活码必须带 product；旧码（无 product）一律作废。 */
const VALID_PRODUCTS = ['counselor', 'cadre']

/** 内置公钥。genkeys 生成一次后提交（scripts/license-keys/private.pem 永不入库） */
/** @type {string|null} */
let PUBLIC_PEM = null
function publicKey() {
  if (PUBLIC_PEM) return PUBLIC_PEM
  PUBLIC_PEM = fs.readFileSync(path.join(__dirname, 'license-public.pem'), 'utf8')
  return PUBLIC_PEM
}

/* ────────────────────────── base64url ────────────────────────── */

/** @param {any} s */
function fromBase64Url(s) {
  const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/')
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
  return Buffer.from(b64 + pad, 'base64')
}

/**
 * 净化激活码：只去掉空白（空格/换行/制表）。
 * 注意**不能**删连字符 —— base64url 字符集里 '-' 是合法字符（代替 '+'），
 * 删了它签名会解码错位。分段展示用空格，粘贴后这里合并回一整串。
 * @param {any} code
 */
function normalizeCode(code) {
  return String(code || '').replace(/\s+/g, '')
}

/* ────────────────────────── 验签（纯函数） ────────────────────────── */

/**
 * 「今天」的本地日期串（`YYYY-MM-DD`）。
 *
 * ⚠️ **不能用 `new Date().toISOString().slice(0,10)`** —— 那是 **UTC** 日期，
 * 而激活码里的 `exp` 是本地语义的 `YYYY-MM-DD`（发码时人写下的那一天）。
 * 东八区 02-01 的 00:00–08:00 之间 UTC 还是 01-31，于是 `exp(01-31) < today(01-31)`
 * 为假 —— **已过期的授权能多用最长 8 小时**（西半球则相反：提前失效）。
 * 同项目 `backupIpc.js`、`preUpdateBackup.js` 都专门写过这一条，
 * 说明它在这个代码库里是**已知的坑**，只有授权这一处漏了。
 * 也导出给 `index.js` 注入（`nowIso`）—— 注入进去的同样必须是本地日期串。
 */
function localDate(d = new Date()) {
  const t = (d instanceof Date) ? d : new Date(d)
  const p = (/** @type {any} */ n) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`
}

/**
 * 解析 + 验签 + 业务校验。任何一步失败都返回 {ok:false, reason}，不抛异常。
 * @param {string} code 原始激活码（可带空格/连字符）
 * @param {{pubPem?:string, nowIso?:() => string}} [deps] 测试可注入；缺省用内置公钥与今天。
 *   （`nowIso` 是**函数**：写成 `string` 会让 `nowIso()` 报「String 没有调用签名」。）
 *   （形状要写在类型里而不是说明里 —— 只写 `{object}` 时 `deps.pubPem` 取不到。）
 *   ⚠️ `nowIso` 注入的必须是**本地**日期串，理由见 localDate。
 */
function verifyLicense(code, deps = {}) {
  const pubPem = deps.pubPem || (() => { try { return publicKey() } catch (_) { return null } })()
  if (!pubPem) return { ok: false, reason: '公钥缺失（安装不完整）' }

  const clean = normalizeCode(code)
  if (!clean) return { ok: false, reason: '激活码为空' }
  const dot = clean.indexOf('.')
  if (dot <= 0 || dot >= clean.length - 1) return { ok: false, reason: '激活码格式不正确' }

  const payloadB64 = clean.slice(0, dot)
  const sigB64 = clean.slice(dot + 1)
  if (!payloadB64 || !sigB64) return { ok: false, reason: '激活码格式不正确' }

  let payload
  let payloadBytes
  try {
    payloadBytes = fromBase64Url(payloadB64)
    payload = JSON.parse(payloadBytes.toString('utf8'))
  } catch (_) {
    return { ok: false, reason: '激活码内容无法解析（可能已损坏）' }
  }

  // 结构校验：缺字段/类型错的直接拒，不给后续步骤机会
  if (!payload || typeof payload !== 'object') return { ok: false, reason: '激活码内容不完整' }
  const { lic, tier, exp, seat, iss, iat, ver, product } = payload
  if (typeof lic !== 'string' || !lic) return { ok: false, reason: '激活码缺少授权编号' }
  if (typeof exp !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(exp)) return { ok: false, reason: '激活码缺少有效期' }
  if (!Number.isInteger(seat) || seat < 1) return { ok: false, reason: '激活码设备数非法' }
  // 产品标识：旧版激活码没有 product 字段，一律作废（不作任何兼容映射）。
  if (!VALID_PRODUCTS.includes(product)) {
    return { ok: false, reason: '激活码缺少产品标识（旧版激活码已作废，请重新获取）' }
  }

  // 签名校验：载荷一个字节都不能改。
  // 注意 update 的是**解码后的原始载荷字节**（生成器签名时签的就是它），
  // 不是 base64url 文本 —— 否则同一份载荷会因编码形式不同而验签失败。
  let valid
  try {
    valid = crypto.verify('RSA-SHA256', payloadBytes, pubPem, fromBase64Url(sigB64))
  } catch (_) {
    return { ok: false, reason: '签名校验失败' }
  }
  if (!valid) return { ok: false, reason: '激活码无效（签名不匹配）' }

  // 业务校验
  const normalizedTier = LEGACY_TIER_ALIAS[tier] || tier
  if (!VALID_TIERS.includes(normalizedTier)) return { ok: false, reason: `档位非法（${tier}）` }
  const today = deps.nowIso ? deps.nowIso() : localDate()
  if (exp < today) return { ok: false, reason: `激活码已过期（${exp}）` }

  return {
    ok: true,
    tier: normalizedTier,
    product,
    licenseInfo: { lic, exp, seat, iss, iat, ver }
  }
}

/* ────────────────────────── 落盘与状态 ────────────────────────── */

/** @param {any} userDataDir */
function licensePath(userDataDir) {
  return path.join(userDataDir, LICENSE_FILE)
}

/**
 * 读本地授权。
 *
 * **每次都重新验签**，而不是相信文件里写的 value。理由：
 * `license.json` 就在用户的 userData 目录里，用记事本就能改。原先 loadLicense
 * 只检查 `activated === true` 就把 `data.tier` 原样交出去，于是：
 *   · 把 tier 改成 "pro" → 白拿最高档（档位/席位全在主进程算，没有第二道关）
 *   · exp 过期后什么都不用做 → 授权**永不失效**（exp 只在激活那一刻被看过一次）
 * 现在文件里存的是**原始激活码**（那份带签名的凭据），档位与有效期一律由
 * `verifyLicense` 当场重算 —— 改文件里任何一个字段都不会生效。
 *
 * 因此 `tier` / `licenseInfo` 不再读文件里的那份：它们只是给人看的副本，
 * 唯一权威是签名。
 *
 * @param {{fsImpl?:any, pubPem?:string, nowIso?:() => string, revoked?:any,
 *   device?:any, product?:string}} [deps]
 *   测试注入用，与 activateLicense 同一套
 * @param {any} userDataDir
 */
function loadLicense(userDataDir, deps = {}) {
  const fsImpl = deps.fsImpl || fs
  const p = licensePath(userDataDir)
  let data
  try {
    data = JSON.parse(fsImpl.readFileSync(p, 'utf8'))
  } catch (_) {
    return { activated: false, reason: 'no-license', filePath: p }
  }
  if (!data || data.schemaVersion !== 1 || !data.activated || !data.licenseInfo) {
    return { activated: false, reason: '授权文件无效', filePath: p }
  }
  // 没有激活码就没法验签 —— 这种文件（本版之前写下的）一律不算已激活。
  // 放行的话，把 code 字段删掉就成了绕过验签的万能开关。
  if (typeof data.code !== 'string' || !data.code) {
    return {
      activated: false,
      reason: '授权文件缺少激活码，请重新激活',
      needsReactivation: true,
      filePath: p
    }
  }
  const v = verifyLicense(data.code, deps)
  if (!v.ok) {
    // 到期就是到期（按自然日重算），改文件里的 exp 也改不了这个结论
    return { activated: false, reason: v.reason, needsReactivation: true, filePath: p }
  }
  // 产品绑定：当前产品与激活码里的 product 不一致 = 跨产品误用（例如把辅导员码
  // 输到班干部端）。deps.product 缺省（测试/旧调用）不校验。
  if (deps.product && v.product !== deps.product) {
    return {
      activated: false,
      reason: '此激活码属于另一个产品，请使用当前产品的激活码',
      needsReactivation: true,
      filePath: p
    }
  }
  // 设备绑定：新授权激活时记录了本机设备指纹。若这份授权已绑定"其他机器"，
  // 则视为未激活 —— 防"把已激活的 userData 目录拷到别的电脑直接生效"。
  // 老授权（文件里没有 deviceId）不受影响，仍按已激活处理（向后兼容）。
  // P0-7：2026-11-02 起签发的激活码**必须**带设备绑定——删字段绕过不再放行。
  const issuedAt = String(
    (v && v.licenseInfo && v.licenseInfo.iat)
    || (data && data.licenseInfo && data.licenseInfo.iat)
    || ''
  )
  const requiresDevice = /^\d{4}-\d{2}-\d{2}/.test(issuedAt) && issuedAt >= '2026-11-02'
  if (requiresDevice && !data.deviceId) {
    return {
      activated: false,
      reason: '此激活码缺少设备绑定记录（新签发激活码必须绑定本机），请重新激活',
      needsReactivation: true,
      filePath: p
    }
  }
  if (data.deviceId) {
    const dev = deps.device || deviceIdentity()
    const bound = (data.deviceParts && dev.parts)
      ? sameDevice(data.deviceParts, dev.parts).same
      : (data.deviceId === dev.fingerprint)
    if (!bound) {
      return {
        activated: false,
        reason: '此激活码已绑定其他设备，请在原激活设备上使用',
        needsReactivation: true,
        filePath: p
      }
    }
  }
  // 吊销名单（授权防破解）：捆绑默认名单随版本下发，命中即视为被吊销。
  // deps.revoked 测试可注入；缺省读本机生效名单（bundled + userData 覆盖）。
  // 查之前**归一**（审计 L3）：名单是人写的，可能带空格/大小写不一，
  // 精确认字会让本该吊销的激活码静默放行。两侧同源走 normalizeLicId。
  const revoked = deps.revoked || loadRevokedIds(userDataDir)
  if (revoked.has(normalizeLicId((/** @type {any} */ (v)).licenseInfo.lic))) {
    return {
      activated: false,
      reason: '此激活码已被吊销，请联系开发者',
      needsReactivation: true,
      filePath: p
    }
  }
  return {
    activated: true,
    tier: v.tier,                 // ← 来自签名，不是来自文件
    licenseInfo: v.licenseInfo,
    filePath: p
  }
}

/**
 * 落盘授权。
 * @param {string} code 原始激活码 —— 必须存下来，否则下次开机无从复验签名
 * @param {{fingerprint?:string, parts?:any}|null} [device] 激活时本机设备身份；存进文件用于
 *                          后续"是不是同一台机器"的判定。缺省（老调用/测试）则不写。
 * @param {any} userDataDir
 * @param {any} tier
 * @param {any} licenseInfo
 */
function saveLicense(userDataDir, tier, licenseInfo, fsImpl = fs, code = '', device = null) {
  const p = licensePath(userDataDir)
  /** @type {Record<string, any>} */
  const data = {
    schemaVersion: 1,
    activated: true,
    tier,
    licenseInfo,
    code: normalizeCode(code),
    activatedAt: new Date().toISOString()
  }
  if (device && device.fingerprint) {
    data.deviceId = device.fingerprint
    if (device.parts) data.deviceParts = device.parts
  }
  fsImpl.mkdirSync(userDataDir, { recursive: true })
  /**
   * **原子写**，不走 `writeFileSync`。
   *
   * license.json 是"已购授权"的凭据：`writeFileSync` 从写第二个字节起就把目标截成
   * 0 字节再逐字填，中途断电/强杀/磁盘满留下的是一份**名字正确、内容半截**的文件；
   * 而 `loadLicense` 的 `JSON.parse` 一失败就返回 `reason:'no-license'` ——
   * 与"从未激活"完全无法区分，用户看到的是"我的授权没了，请重新输入激活码"。
   * 项目里 `atomicWrite.writeJsonAtomic`（临时文件 → fsync → rename）本来就是
   * 为这一类文件写的，备份全程都走它，授权这一处漏了。
   */
  writeJsonAtomic(p, data, { fs: fsImpl })
  return { ok: true, ...data, filePath: p }
}

/**
 * 激活入口：验签通过 → 落盘（含本机设备绑定） → 返回结果。
 * @param {{fsImpl?:any, pubPem?:string, nowIso?:() => string, device?:any, product?:string}} [deps] device 测试可注入；
 *                         缺省则现场采集本机设备身份
 * @returns {{ok:boolean, tier?:string, licenseInfo?:object, filePath?:string, reason?:string}}
 * @param {any} userDataDir
 * @param {any} code
 */
function activateLicense(userDataDir, code, deps = {}) {
  const v = verifyLicense(code, deps)
  if (!v.ok) return { ok: false, reason: v.reason }
  if (deps.product && v.product !== deps.product) {
    return { ok: false, reason: '激活码产品不符，请使用当前产品的激活码' }
  }
  const device = deps.device || deviceIdentity()
  return saveLicense(userDataDir, v.tier, v.licenseInfo, deps.fsImpl || fs, code, device)
}

/** 状态查询（启动/渲染层每次刷新用）
 * @param {any} userDataDir
 * @param {any} deps
 */
function licenseStatus(userDataDir, deps = {}) {
  const st = loadLicense(userDataDir, deps)
  const trial = trialStatus(userDataDir, Date.now(), deps.fsImpl || fs)
  if (!st.activated) {
    return {
      activated: false,
      tier: 'basic',
      trialActive: !!trial.active,
      trialEndAt: trial.endAt || '',
      reason: st.reason,
      needsReactivation: !!st.needsReactivation,
      filePath: st.filePath
    }
  }
  return {
    activated: true,
    tier: st.tier,
    trialActive: false,
    trialEndAt: '',
    licenseInfo: (/** @type {any} */ (st)).licenseInfo,
    expiresAt: (/** @type {any} */ (st)).licenseInfo.exp,
    filePath: st.filePath
  }
}

module.exports = {
  verifyLicense, normalizeCode, activateLicense, licenseStatus, loadLicense, saveLicense,
  licensePath, VALID_TIERS, VALID_PRODUCTS, LICENSE_FILE, localDate
}
