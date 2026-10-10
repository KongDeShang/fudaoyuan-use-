/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 教育工作台 - 意见反馈 IPC（1.4）。
 *
 * 反馈由应用用开发者 QQ 邮箱中继直发，用户侧走"填邮箱 → 收验证码 → 验证 → 发送"：
 *   feedback:sendCode   → 中继给用户邮箱发一封 6 位验证码（10 分钟有效，60 秒冷却）
 *   feedback:verifyCode → 校验用户填的验证码（一次性）
 *   feedback:send       → 用中继把反馈正文直发到收件人（默认开发者 QQ），回信地址=用户已验证邮箱
 *
 * 设计：发件凭据只存在主进程（feedbackRelay.js），渲染层不接触授权码；验证码也
 * 只在主进程内存里，不落盘。渲染层先用 utils/netAccess 过"连接网络"闸门。
 */
const { sendMail } = require('./mailSender')
const { FEEDBACK_RELAY } = require('./feedbackRelay')
const crypto = require('crypto')

const CODE_TTL = 10 * 60 * 1000      // 验证码 10 分钟有效
const CODE_COOLDOWN = 60 * 1000      // 同一邮箱 60 秒内不能重发
const pendingCodes = new Map()       // 邮箱 -> { code, expiresAt }
const cooldownAt = new Map()         // 邮箱 -> 上次发送时间戳

function validate(payload = {}) {
  const to = String(payload.to || '').trim()
  const subject = String(payload.subject || '').trim()
  const body = String(payload.body || '').trim()
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, reason: '收件邮箱格式不正确，示例：name@example.com' }
  if (!subject) return { ok: false, reason: '邮件主题为空' }
  if (body.length < 5) return { ok: false, reason: '反馈内容太短' }
  return { ok: true, to, subject, body }
}

function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim())
}

function registerFeedbackIpc({ ipcMain, assertTrusted }) {
  /* 给用户邮箱发验证码 */
  ipcMain.handle('feedback:sendCode', async (event, payload = {}) => {
    assertTrusted(event)
    const email = String(payload.email || '').trim().toLowerCase()
    if (!isEmail(email)) return { ok: false, reason: '邮箱格式不正确，示例：name@example.com' }

    const now = Date.now()
    const last = cooldownAt.get(email)
    if (last && now - last < CODE_COOLDOWN) {
      const s = Math.ceil((CODE_COOLDOWN - (now - last)) / 1000)
      return { ok: false, reason: `发送太频繁，请 ${s} 秒后再试` }
    }

    const code = String(crypto.randomInt(100000, 999999))
    const r = await sendMail(FEEDBACK_RELAY, {
      to: email,
      subject: '【教育工作台】邮箱验证码',
      body:
        `你在教育工作台里填的邮箱验证码是：${code}\n\n` +
        '10 分钟内有效。如果不是你本人操作，请忽略此邮件。'
    })
    if (!r.ok) return { ok: false, reason: `验证码邮件发送失败：${r.error || '未知错误'}（请确认该邮箱能正常收信，或稍后重试）` }

    pendingCodes.set(email, { code, expiresAt: now + CODE_TTL })
    cooldownAt.set(email, now)
    return { ok: true }
  })

  /* 校验用户填的验证码（一次性） */
  ipcMain.handle('feedback:verifyCode', async (event, payload = {}) => {
    assertTrusted(event)
    const email = String(payload.email || '').trim()
    const code = String(payload.code || '').trim()
    const rec = pendingCodes.get(email)
    if (!rec) return { ok: false, reason: '请先发送验证码' }
    if (Date.now() > rec.expiresAt) {
      pendingCodes.delete(email)
      return { ok: false, reason: '验证码已过期，请重新发送' }
    }
    if (rec.code !== code) return { ok: false, reason: '验证码不正确' }
    pendingCodes.delete(email)
    return { ok: true }
  })

  /* 用中继发送反馈（收件人渲染层指定，默认开发者 QQ；回信地址=用户已验证邮箱） */
  ipcMain.handle('feedback:send', async (event, payload) => {
    assertTrusted(event)
    const v = validate(payload)
    if (!v.ok) return { ok: false, reason: v.reason }
    const replyTo = String(payload.replyTo || '').trim()
    const r = await sendMail(FEEDBACK_RELAY, {
      to: v.to,
      subject: v.subject,
      body: v.body,
      replyTo: replyTo || undefined,
      attachments: Array.isArray(payload.attachments) ? payload.attachments : []
    })
    if (!r.ok) return { ok: false, reason: `发送失败：${r.error || '未知错误'}` }
    return { ok: true }
  })
}

module.exports = { registerFeedbackIpc }
