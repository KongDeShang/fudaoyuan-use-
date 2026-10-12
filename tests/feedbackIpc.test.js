import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerFeedbackIpc } from '../src/main/feedbackIpc.js'

/**
 * 反馈发信通道的主进程侧闸门（评审 0.1）。
 *
 * 改之前 feedback:send 只校验字段格式 —— 界面上「验证邮箱」那一步是**可以绕过**的：
 * 任何能调 IPC 的一方都能拿应用内置的中继凭据向任意地址发信，并把本机任意文件当
 * 附件外发（mailSender 的 attachments 收的是路径）。这一组用例就钉这三件事：
 * 回信邮箱必须真的验过、附件必须在自己数据目录里、开关关着时一条都不许发。
 */

function fakeIpc() {
  const handlers = new Map()
  return {
    handle: (channel, fn) => handlers.set(channel, fn),
    call: (channel, payload) => handlers.get(channel)({ sender: {} }, payload)
  }
}

/**
 * 装一套 handler，发信换成假的。
 * netOff=true 时给一个永远拒绝的假开关（真实实现在 main/netGuard.js，单测里不必拉进来）。
 */
function setup({ netOff = false, userData = null, smtp = { host: 'smtp.example.com', port: 465, secure: true, user: 'me@example.com', pass: 'x' } } = {}) {
  const ipc = fakeIpc()
  const sent = []
  const sentCfg = []
  const sendMail = async (cfg, msg) => { sentCfg.push(cfg); sent.push(msg); return { ok: true } }
  const guard = netOff
    ? { refuseIfOff: () => ({ ok: false, reason: 'net-off', kind: 'feedback', error: '开关是关闭的' }) }
    : null
  // 2.3.4 E5 起发件凭据为用户自备（smtpStore.js）：单测注入假仓，smtp=null 模拟未配置
  const smtpStore = {
    load: () => smtp,
    save: (raw) => (raw && raw.host ? { ok: true, status: { configured: true } } : { ok: false, error: 'SMTP 服务器不能为空（如 smtp.qq.com）' }),
    status: () => (smtp ? { configured: true, host: smtp.host, port: smtp.port, secure: smtp.secure, user: smtp.user } : { configured: false })
  }
  registerFeedbackIpc({
    ipcMain: ipc,
    assertTrusted: () => {},
    userDataDir: () => userData,
    getNetGuard: () => guard,
    sendMail,
    smtpStore
  })
  return { ipc, sent, sentCfg }
}

const SEND = { to: 'dev@example.com', subject: '【反馈】标题', body: '这是一段足够长的反馈正文。' }

/** 从发出去的验证码邮件里把 6 位码抠出来（真实流程是用户去邮箱看） */
function codeOf(msg) {
  const m = String(msg.body).match(/([0-9]{6})/)
  return m ? m[1] : ''
}

async function verifyMailbox(ipc, sent, email) {
  await ipc.call('feedback:sendCode', { email })
  const code = codeOf(sent[sent.length - 1])
  return ipc.call('feedback:verifyCode', { email, code })
}

describe('feedback: 回信邮箱必须真的验过', () => {
  it('没有 replyTo 直接拒', async () => {
    const { ipc } = setup()
    const r = await ipc.call('feedback:send', { ...SEND })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('联系邮箱')
  })

  it('填了邮箱但没走验证码就发送 → 拒（这就是绕过验证码的那条路）', async () => {
    const { ipc, sent } = setup()
    const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('还没有通过验证')
    expect(sent.length).toBe(0)
  })

  it('收码 → 验证 → 发送，正常流程照常放行', async () => {
    const { ipc, sent } = setup()
    const v = await verifyMailbox(ipc, sent, 'me@example.com')
    expect(v.ok).toBe(true)
    const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
    expect(r.ok).toBe(true)
    expect(sent.length).toBe(2)
    expect(sent[1].replyTo).toBe('me@example.com')
  })

  it('大小写不同也算同一个邮箱（sendCode 存的是小写，verifyCode 不归一会误报过期）', async () => {
    const { ipc, sent } = setup()
    await verifyMailbox(ipc, sent, 'Me@Example.COM')
    const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
    expect(r.ok).toBe(true)
  })

  it('验证码错了不发放行', async () => {
    const { ipc, sent } = setup()
    await ipc.call('feedback:sendCode', { email: 'me@example.com' })
    const wrong = codeOf(sent[0]) === '000000' ? '111111' : '000000'
    const v = await ipc.call('feedback:verifyCode', { email: 'me@example.com', code: wrong })
    expect(v.ok).toBe(false)
    const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
    expect(r.ok).toBe(false)
  })
})

describe('feedback: 附件只能在应用数据目录里', () => {
  const userData = mkdtempSync(join(tmpdir(), 'fb-userdata-'))
  const outside = mkdtempSync(join(tmpdir(), 'fb-outside-'))
  writeFileSync(join(userData, '诊断信息.txt'), 'diagnostics')
  writeFileSync(join(userData, '照片.png'), 'not-allowed-ext')
  writeFileSync(join(outside, '私密.txt'), 'should never be mailed')

  async function verified() {
    const ctx = setup({ userData })
    await verifyMailbox(ctx.ipc, ctx.sent, 'me@example.com')
    return ctx
  }

  it('数据目录外的文件 → 拒（任意文件外发就堵在这里）', async () => {
    const { ipc } = await verified()
    const r = await ipc.call('feedback:send', {
      ...SEND, replyTo: 'me@example.com',
      attachments: [{ path: join(outside, '私密.txt') }]
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('数据目录')
  })

  it('目录内但扩展名不在名单 → 拒', async () => {
    const { ipc } = await verified()
    const r = await ipc.call('feedback:send', {
      ...SEND, replyTo: 'me@example.com',
      attachments: [{ path: join(userData, '照片.png') }]
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不支持')
  })

  it('目录内的诊断信息 → 放行，且附件名不带目录', async () => {
    const { ipc, sent } = await verified()
    const r = await ipc.call('feedback:send', {
      ...SEND, replyTo: 'me@example.com',
      attachments: [{ path: join(userData, '诊断信息.txt') }]
    })
    expect(r.ok).toBe(true)
    const mail = sent[sent.length - 1]
    expect(mail.attachments.length).toBe(1)
    expect(mail.attachments[0].filename).toBe('诊断信息.txt')
  })

  it('附件数量超上限 → 拒', async () => {
    const { ipc } = await verified()
    const many = Array.from({ length: 6 }, () => ({ path: join(userData, '诊断信息.txt') }))
    const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com', attachments: many })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('最多')
  })
})

describe('feedback: 主进程侧的网络闸门', () => {
  it('开关关着时连验证码都不发', async () => {
    const { ipc, sent } = setup({ netOff: true })
    const r = await ipc.call('feedback:sendCode', { email: 'me@example.com' })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('net-off')
    expect(sent.length).toBe(0)
  })

  it('开关关着时一条反馈都不发', async () => {
    const { ipc, sent } = setup({ netOff: true })
    const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('net-off')
    expect(sent.length).toBe(0)
  })
})

describe('feedback: 冷却', () => {
  it('同一邮箱 60 秒内重发验证码 → 拒', async () => {
    const { ipc, sent } = setup()
    await ipc.call('feedback:sendCode', { email: 'me@example.com' })
    const r = await ipc.call('feedback:sendCode', { email: 'me@example.com' })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('太频繁')
    expect(sent.length).toBe(1)
  })
})
/**
 * 2.3.4 · E5：发件凭据从"内置中继随包分发"改为"用户自备 SMTP（存本机 userData）"。
 * 这一组钉三件事：未配置时统一 needSetup 且一封信都不发；收件人在主进程侧定死
 * （渲染层传什么都改写为 FEEDBACK_RECIPIENT，用户凭据发往哪里不由渲染层指定）；
 * 配置状态接口不把授权码还给渲染层。
 */
describe('feedback: 用户自备 SMTP（E5）', () => {
  it('未配置 SMTP：sendCode 返回 needSetup，不发信', async () => {
    const { ipc, sent } = setup({ smtp: null })
    const r = await ipc.call('feedback:sendCode', { email: 'me@example.com' })
    expect(r.ok).toBe(false)
    expect(r.needSetup).toBe(true)
    expect(sent.length).toBe(0)
  })

  it('未配置 SMTP：send 也返回 needSetup（验证码流程走到一半不会绕过去）', async () => {
    const { ipc, sent } = setup({ smtp: null })
    const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
    expect(r.ok).toBe(false)
    expect(r.needSetup).toBe(true)
    expect(sent.length).toBe(0)
  })

  it('发信用的是用户的 SMTP 配置，验证码发给用户自己的邮箱', async () => {
    const { ipc, sent, sentCfg } = setup()
    await ipc.call('feedback:sendCode', { email: 'me@example.com' })
    expect(sentCfg[0]).toEqual({ host: 'smtp.example.com', port: 465, secure: true, user: 'me@example.com', pass: 'x' })
    expect(sent[0].to).toBe('me@example.com')
  })

  it('收件人在主进程侧定死：payload.to 传什么都不改写目标', async () => {
    const { ipc, sent } = setup()
    await verifyMailbox(ipc, sent, 'me@example.com')
    await ipc.call('feedback:send', { ...SEND, to: 'anyone-else@evil.example', replyTo: 'me@example.com' })
    expect(sent[sent.length - 1].to).toBe('3081554731@qq.com')
  })

  it('getSmtpStatus 是掩码：configured + 主机/账号，永不回授权码', async () => {
    const { ipc } = setup()
    const s = await ipc.call('feedback:getSmtpStatus')
    expect(s.configured).toBe(true)
    expect(s.host).toBe('smtp.example.com')
    expect(s.user).toBe('me@example.com')
    expect(JSON.stringify(s)).not.toContain('pass')
  })
})
