import { describe, it, expect } from 'vitest'
import { sendMail, SMTP_TIMEOUTS } from '../src/main/mailSender.js'

/**
 * 反馈邮件发送层（审计 M15）。
 *
 * 这个模块此前**一条测试都没有** —— 它太薄，看起来"读一眼就懂"。但两件事
 * 恰恰只能在这一层验证，而且错了都是"界面表现怪异"而不是报错：
 *   · **三个超时有没有真的传下去**：nodemailer 默认没有任何超时，
 *     校园网 SMTP 被防火墙静默丢包时，`sendMail` 会一直挂着 ——
 *     用户看到的是"正在发送…"永远不结束，没有报错、没有出口；
 *   · 附件/replyTo 怎么映射到 nodemailer 的字段（附件收的是**路径**，
 *     这也是 feedbackIpc 那套白名单存在的理由）。
 * 所以用注入的假 nodemailer 把 createTransport 与 sendMail 的入参抓下来看。
 */

function fakeNodemailer({ throwOnSend = null } = {}) {
  const calls = { transportOptions: null, mail: null, closed: 0 }
  const transport = {
    async sendMail(mail) {
      calls.mail = mail
      if (throwOnSend) throw throwOnSend
      return { accepted: [mail.to] }
    },
    close() { calls.closed += 1 }
  }
  return {
    calls,
    nodemailer: {
      createTransport(options) {
        calls.transportOptions = options
        return transport
      }
    }
  }
}

const CFG = { host: 'smtp.example.com', port: 465, secure: true, user: 'me@example.com', pass: 'secret' }
const MSG = { to: 'dev@example.com', subject: '【反馈】标题', body: '这是一段足够长的反馈正文。' }

describe('mailSender：SMTP 超时（审计 M15）', () => {
  it('三个超时都传给了 createTransport（少了任何一个就还有悬挂的口子）', async () => {
    const fake = fakeNodemailer()
    const r = await sendMail(CFG, MSG, { nodemailer: fake.nodemailer })
    expect(r.ok).toBe(true)

    const o = fake.calls.transportOptions
    // connectionTimeout：建 TCP 连接（被丢包时卡这一步）
    expect(o.connectionTimeout).toBe(SMTP_TIMEOUTS.connectionTimeout)
    // greetingTimeout：连上后等服务端问候（半死的服务器卡这一步）
    expect(o.greetingTimeout).toBe(SMTP_TIMEOUTS.greetingTimeout)
    // socketTimeout：整条连接的空闲上限（认证之后卡住）
    expect(o.socketTimeout).toBe(SMTP_TIMEOUTS.socketTimeout)
    for (const k of ['connectionTimeout', 'greetingTimeout', 'socketTimeout']) {
      expect(Number.isFinite(o[k]), `${k} 必须是有限数`).toBe(true)
      expect(o[k], `${k} 不能是 0（0 = 永不超时）`).toBeGreaterThan(0)
    }
  })

  it('超时值是"几十秒"量级，不是几分钟（等着没反应对用户等于坏了）', () => {
    expect(SMTP_TIMEOUTS.connectionTimeout).toBeLessThanOrEqual(30000)
    expect(SMTP_TIMEOUTS.greetingTimeout).toBeLessThanOrEqual(30000)
    expect(SMTP_TIMEOUTS.socketTimeout).toBeLessThanOrEqual(60000)
  })

  it('TLS 证书校验没有被关掉（rejectUnauthorized 不许再出现 false）', async () => {
    const fake = fakeNodemailer()
    await sendMail(CFG, MSG, { nodemailer: fake.nodemailer })
    expect(fake.calls.transportOptions.rejectUnauthorized).toBeUndefined()
  })
})

describe('mailSender：消息映射与失败路径', () => {
  it('基本字段与默认发件人（from 缺省用 user）', async () => {
    const fake = fakeNodemailer()
    await sendMail(CFG, MSG, { nodemailer: fake.nodemailer })
    const mail = fake.calls.mail
    expect(mail.from).toBe('me@example.com')
    expect(mail.to).toBe('dev@example.com')
    expect(mail.subject).toBe('【反馈】标题')
    expect(mail.text).toBe(MSG.body)
  })

  it('附件映射成 {path, filename}；没给 filename 时不塞 undefined 之外的键', async () => {
    const fake = fakeNodemailer()
    await sendMail(CFG, { ...MSG, attachments: [{ path: 'C:/d/a.txt', filename: '诊断信息.txt' }, { path: 'C:/d/b.zip' }] }, { nodemailer: fake.nodemailer })
    expect(fake.calls.mail.attachments).toEqual([
      { path: 'C:/d/a.txt', filename: '诊断信息.txt' },
      { path: 'C:/d/b.zip', filename: undefined }
    ])
  })

  it('没有附件时**不出现** attachments 键（空数组会被 nodemailer 当成一份空附件）', async () => {
    const fake = fakeNodemailer()
    await sendMail(CFG, { ...MSG, attachments: [] }, { nodemailer: fake.nodemailer })
    expect('attachments' in fake.calls.mail).toBe(false)
  })

  it('replyTo 只在有值时带上（用户已验证邮箱才走这条）', async () => {
    const fake = fakeNodemailer()
    await sendMail(CFG, { ...MSG, replyTo: 'me@example.com' }, { nodemailer: fake.nodemailer })
    expect(fake.calls.mail.replyTo).toBe('me@example.com')

    const fake2 = fakeNodemailer()
    await sendMail(CFG, MSG, { nodemailer: fake2.nodemailer })
    expect('replyTo' in fake2.calls.mail).toBe(false)
  })

  it('SMTP 未配置 → ok:false，且**根本不建连接**', async () => {
    const fake = fakeNodemailer()
    const r = await sendMail({ host: '', user: '', pass: '' }, MSG, { nodemailer: fake.nodemailer })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('SMTP 未配置')
    expect(fake.calls.transportOptions).toBe(null)
  })

  it('发送抛错 → ok:false 带原始 message，并**关掉连接**（不留半开连接）', async () => {
    const fake = fakeNodemailer({ throwOnSend: new Error('Connection timeout') })
    const r = await sendMail(CFG, MSG, { nodemailer: fake.nodemailer })
    expect(r.ok).toBe(false)
    expect(r.error).toBe('Connection timeout')
    expect(fake.calls.closed).toBe(1)
  })

  it('端口缺省 465 隐式 TLS；secure 显式为 false 时按明文/STARTTLS 走', async () => {
    const a = fakeNodemailer()
    await sendMail({ ...CFG, port: undefined }, MSG, { nodemailer: a.nodemailer })
    expect(a.calls.transportOptions.port).toBe(465)
    expect(a.calls.transportOptions.secure).toBe(true)

    const b = fakeNodemailer()
    await sendMail({ ...CFG, port: 587, secure: false }, MSG, { nodemailer: b.nodemailer })
    expect(b.calls.transportOptions.port).toBe(587)
    expect(b.calls.transportOptions.secure).toBe(false)
  })
})
