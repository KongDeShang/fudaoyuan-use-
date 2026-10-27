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
 * @param {{nodemailer?:any}} [deps] 测试可注入假的 nodemailer（这个模块此前一条测试都没有，
 *   而"三个超时有没有真的传下去""附件怎么映射"这类事只能在传输层的入参上看）
 * @returns {Promise<{ok:boolean, error?:string, accepted?: string[]}>}
 */

/**
 * 三个超时（毫秒，审计 M15）。
 *
 * ⚠️ nodemailer **默认没有任何超时**：连接建不起来、或者连上了但服务端不吭声，
 * `sendMail` 就会一直挂着。对用户来说这不是"发送失败"，而是**界面永远停在
 * "正在发送…"** —— 点了没反应、也没有报错可看，只能强退应用。
 * 校园网/校园邮箱的 SMTP 恰好是最容易出现这种半死不活状态的那类服务器
 * （25/465 被防火墙静默丢包，是典型场景）。
 *
 * 三个值分别管三件事，缺一个就还有悬挂的口子：
 *   · connectionTimeout —— 建 TCP 连接（被丢包时卡在这一步）
 *   · greetingTimeout   —— 连上后等服务端问候（半死的服务器卡这一步）
 *   · socketTimeout     —— 整条连接的空闲上限（认证之后卡住）
 * 取值 15s / 15s / 30s：正常发一封信含附件也就几秒，超过这个量级
 * 用户早已认为"没反应"，早点如实报错比继续等有用。
 */
const SMTP_TIMEOUTS = { connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 }

/** @param {any} cfg @param {any} msg @param {any} [deps] */
async function sendMail(cfg, msg, deps = {}) {
  // 惰性 require：nodemailer 是全应用使用频率最低的依赖（只有手动发反馈用），
  // 启动就加载白白拖慢主进程冷启动 —— 与 electron-updater 的延迟 require 同一先例。
  const nodemailer = deps.nodemailer || require('nodemailer')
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
      ...SMTP_TIMEOUTS
      // TLS 证书校验保持默认开启（2.3.4 · E5）：之前为"QQ/网易等可能校验失败"写了
      // rejectUnauthorized:false，等于给 MITM 留门。主流服务商 465 隐式 TLS 的
      // 证书链是正常的；真有企业自建 SMTP 报证书错的，属于需要 IT 出场的问题，
      // 不该由关闭校验来兜底。
    })
    /** @type {any} */
    const mail = {
      from: cfg.from || cfg.user,
      to: msg.to,
      subject: msg.subject,
      text: msg.body
    }
    if (msg.replyTo) mail.replyTo = msg.replyTo
    if (Array.isArray(msg.attachments) && msg.attachments.length) {
      mail.attachments = msg.attachments.map((/** @type {any} */ a) => ({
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

module.exports = { sendMail, SMTP_TIMEOUTS }
