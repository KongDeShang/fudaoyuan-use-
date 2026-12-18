/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const crypto = require('crypto')

/**
 * 局域网同步的设备认证（ADR-011）：6 位配对码 + 设备会话 + 撤销。
 * 纯函数可测：随机源/时间/持久化都注入，不直接碰磁盘与网络。
 */

/** 会话默认有效期：30 天。到期后必须重新配对（M-8：token 不能永不过期）。 */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000

/**
 * 生成 6 位数字配对码（不含易混淆的 0/1）。
 * L-9：默认用 crypto.randomInt（加密随机），不再用 Math.random —— 后者在
 * 同一进程里可被预测，6 位配对码等于形同虚设。
 * @param {() => number} [random] 注入随机源（0..1），只用于测试复现
 */
function generatePairCode(random) {
  const digits = '23456789'
  let code = ''
  if (typeof random === 'function') {
    for (let i = 0; i < 6; i += 1) code += digits[Math.floor(random() * digits.length)]
    return code
  }
  for (let i = 0; i < 6; i += 1) code += digits[crypto.randomInt(0, digits.length)]
  return code
}

/**
 * 生成随机会话 token。
 * @param {number} [bytes]
 */
function generateToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex')
}

/**
 * 建立设备会话。
 * @param {{deviceId:string, classId:string, isMonitor:boolean, name?:string}} identity
 * @param {string} token
 * @param {{ttlMs?:number, now?:number}} [options]
 * @returns {Record<string, any>} 会话对象
 */
function createSession(identity, token, options = {}) {
  const ttl = Number(options.ttlMs) > 0 ? Number(options.ttlMs) : SESSION_TTL_MS
  const nowMs = Number(options.now) > 0 ? Number(options.now) : Date.now()
  return {
    deviceId: identity.deviceId,
    classId: identity.classId,
    isMonitor: identity.isMonitor === true,
    name: identity.name || '',
    token,
    createdAt: new Date(nowMs).toISOString(),
    // M-8：会话必须有过期时间，撤销/离任后也不能靠旧 token 长期访问。
    expiresAt: new Date(nowMs + ttl).toISOString()
  }
}

/**
 * 校验一次同步请求是否被放行。
 * @param {{classId:string, deviceId:string, token:string}} request 请求身份
 * @param {Record<string, any>} session 会话（按 deviceId 查找）
 * @param {Set<string>|string[]} revoked 已撤销 deviceId 集合
 * @returns {{ok:boolean, reason?:string, code?:string}}
 */
function authorize(request, session, revoked = []) {
  const revokedSet = new Set(revoked)
  if (!session) return { ok: false, reason: '设备未配对' }
  // S-1：token 比较用常数时间（timingSafeEqual），与 syncCrypto 的 HMAC 校验一致；
  // 长度不同时不能直接喂 timingSafeEqual（会抛异常），先比长度短路。
  const expected = Buffer.from(String(session.token || ''), 'utf8')
  const provided = Buffer.from(String(request.token || ''), 'utf8')
  if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
    return { ok: false, reason: '会话 token 无效' }
  }
  if (session.classId !== request.classId) return { ok: false, code: 'CLASS_MISMATCH', reason: '班级不一致，拒绝握手' }
  // M-8：撤销状态以会话自身为准（撤销名单只是兼容旧调用），并检查有效期。
  if (session.revokedAt) return { ok: false, code: 'DEVICE_REVOKED', reason: '设备已被移出班级，请重新加入' }
  if (session.expiresAt && Date.parse(String(session.expiresAt)) <= Date.now()) {
    return { ok: false, code: 'SESSION_EXPIRED', reason: '会话已过期，请重新输入加入码' }
  }
  if (revokedSet.has(request.deviceId)) return { ok: false, code: 'DEVICE_REVOKED', reason: '设备已被撤销' }
  return { ok: true }
}

module.exports = { generatePairCode, generateToken, createSession, authorize }
