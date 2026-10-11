/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 反馈邮件 SMTP 直发。
 *
 * 用 nodemailer（SMTP 传输）从主进程把一段文本发到收件箱。为什么不用 mailto /
 * 存包：那两条路都要求用户自己再发一次，而反馈是离线产品唯一能主动知道"用户
 * 遇到了什么"的通道 —— 让应用自己发，才可能真正收到。nodemailer 处理 SSL /
 * STARTTLS / AUTH 各种 SMTP 变体，比手写状态机可靠。
 *
 * 凭据来自设置页（settings.smtp，仅本机主进程持有，不落盘明文之外的东西）。
 *
 * @param {object} cfg  SMTP 配置 { host, port, secure, user, pass, from }
 * @param {object} msg  消息 { to, subject, body, attachments? }（attachments: [{path, filename}]）
 * @returns {Promise<{ok:boolean, error?:string}>}
 */
const nodemailer = require('nodemailer')

async function sendMail(cfg, msg, _deps = {}) {
  if (!cfg || !cfg.host || !cfg.user || !cfg.pass) {
    return { ok: false, error: 'SMTP 未配置（发送邮箱或授权码为空）' }
  }
  let transport
  try {
    transport = nodemailer.createTransport({
      host: cfg.host,
      port: Number(cfg.port || 465),
      secure: cfg.secure !== false, // 默认 465 隐式 TLS
      auth: { user: cfg.user, pass: cfg.pass },
      tls: { rejectUnauthorized: false } // QQ/网易等自签名 CA 可能校验失败，反馈场景放宽
    })
    const mail = {
      from: cfg.from || cfg.user,
      to: msg.to,
      subject: msg.subject,
      text: msg.body
    }
    if (msg.replyTo) mail.replyTo = msg.replyTo
    if (Array.isArray(msg.attachments) && msg.attachments.length) {
      mail.attachments = msg.attachments.map((a) => ({
        path: a.path,
        filename: a.filename || undefined
      }))
    }
    const info = await transport.sendMail(mail)
    return { ok: true, accepted: info.accepted }
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) }
  } finally {
    if (transport) { try { transport.close() } catch (_) {} }
  }
}

module.exports = { sendMail }
