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
 * 凭据来自用户自备 SMTP（smtpStore.js 存本机 userData，渲染层不接触授权码）。
 *
 * @typedef {object} SmtpCfg
 * @property {string} host
 * @property {number|string} [port]
 * @property {boolean} [secure]
 * @property {string} user
 * @property {string} pass
 * @property {string} [from]
 *
 * @typedef {object} MailMsg
 * @property {string} to
 * @property {string} subject
 * @property {string} body
 * @property {string} [replyTo]
 * @property {Array<{path: string, filename?: string}>} [attachments]
 *
 * @param {SmtpCfg} cfg  SMTP 配置
 * @param {MailMsg} msg  消息（attachments: [{path, filename}]）
 * @returns {Promise<{ok:boolean, error?:string, accepted?: string[]}>}
 */

async function sendMail(cfg, msg, _deps = {}) {
  // 惰性 require：nodemailer 是全应用使用频率最低的依赖（只有手动发反馈用），
  // 启动就加载白白拖慢主进程冷启动 —— 与 electron-updater 的延迟 require 同一先例。
  const nodemailer = require('nodemailer')
  if (!cfg || !cfg.host || !cfg.user || !cfg.pass) {
    return { ok: false, error: 'SMTP 未配置（发送邮箱或授权码为空）' }
  }
  let transport
  try {
    transport = nodemailer.createTransport({
      host: cfg.host,
      port: Number(cfg.port || 465),
      secure: cfg.secure !== false, // 默认 465 隐式 TLS
      auth: { user: cfg.user, pass: cfg.pass }
      // TLS 证书校验保持默认开启（2.3.4 · E5）：之前为"QQ/网易等可能校验失败"写了
      // rejectUnauthorized:false，等于给 MITM 留门。主流服务商 465 隐式 TLS 的
      // 证书链是正常的；真有企业自建 SMTP 报证书错的，属于需要 IT 出场的问题，
      // 不该由关闭校验来兜底。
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
