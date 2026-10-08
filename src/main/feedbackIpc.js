/**
 * 教育工作台 - 意见反馈 SMTP 直发 IPC（1.4）。
 *
 * feedback:send → 主进程用 nodemailer 把一段文本发到收件箱。
 *
 * 设计：
 *   · 发送配置（host/port/user/pass/from）与收件人由渲染层从 settings 读来、
 *     随本次调用传进来，主进程不持久化任何凭据 —— 明文授权码只短暂经过内存。
 *   · 渲染层先在 utils/netAccess 里过"连接网络"闸门，这里只管发。
 */

const { sendMail } = require('./mailSender')

/** 极简校验：收件人要有、标题要有、正文不能空得没法看 */
function validate(payload = {}) {
  const to = String(payload.to || '').trim()
  const subject = String(payload.subject || '').trim()
  const body = String(payload.body || '').trim()
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, reason: '收件邮箱无效' }
  if (!subject) return { ok: false, reason: '邮件主题为空' }
  if (body.length < 5) return { ok: false, reason: '反馈内容太短' }
  return { ok: true, to, subject, body }
}

function registerFeedbackIpc({ ipcMain, assertTrusted }) {
  ipcMain.handle('feedback:send', async (event, payload) => {
    assertTrusted(event)
    const v = validate(payload)
    if (!v.ok) return { ok: false, reason: v.reason }
    const r = await sendMail(payload.smtp || {}, {
      to: v.to,
      subject: v.subject,
      body: v.body,
      attachments: Array.isArray(payload.attachments) ? payload.attachments : []
    })
    if (!r.ok) return { ok: false, reason: `发送失败：${r.error || '未知错误'}` }
    return { ok: true }
  })
}

module.exports = { registerFeedbackIpc }
