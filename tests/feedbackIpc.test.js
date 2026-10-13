import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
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

describe('feedback: 附件只能在诊断目录里（审计 M12）', () => {
  const userData = mkdtempSync(join(tmpdir(), 'fb-userdata-'))
  const outside = mkdtempSync(join(tmpdir(), 'fb-outside-'))
  /**
   * ⚠️ 夹具必须**照着应用真实的落点**摆。
   *
   * 老夹具把「诊断信息.txt」摆在 userData **根目录**，而 `app:diagnostics`
   * 实际写在 `userData/diagnostics/`（见 appIpc 的 diagnosticsDir）——
   * 于是"在 userData 里就行"这条宽松规则看起来完全正常，而真实世界里
   * 与诊断信息同级的还有 `backups/`（整库明文备份）。
   */
  const diagDir = join(userData, 'diagnostics')
  const backupDir = join(userData, 'backups')
  mkdirSync(diagDir, { recursive: true })
  mkdirSync(backupDir, { recursive: true })
  writeFileSync(join(diagDir, '诊断信息-2026-10-12.txt'), 'diagnostics')
  writeFileSync(join(diagDir, '崩溃报告.txt'), 'crash')
  writeFileSync(join(diagDir, '诊断包.zip'), 'zip')
  writeFileSync(join(diagDir, '照片.png'), 'not-allowed-ext')
  writeFileSync(join(diagDir, '导出.json'), 'json 已从名单里去掉')
  writeFileSync(join(userData, '诊断信息.txt'), '不在诊断目录里')
  writeFileSync(join(backupDir, 'latest-2026-10-12.json'), '{"students":["张三"]}')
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
    expect(r.reason).toContain('诊断目录')
  })

  it('**userData 里的整库明文备份 → 拒**（这条原先能发出去）', async () => {
    const { ipc, sent } = await verified()
    const r = await ipc.call('feedback:send', {
      ...SEND, replyTo: 'me@example.com',
      attachments: [{ path: join(backupDir, 'latest-2026-10-12.json') }]
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('诊断目录')
    // 再确认一次：没有任何一封信带着它出去
    for (const mail of sent) expect(JSON.stringify(mail.attachments || [])).not.toContain('latest-')
  })

  it('userData 根目录下的 txt 也要拒（"在数据目录里"不够，得在诊断目录里）', async () => {
    const { ipc } = await verified()
    const r = await ipc.call('feedback:send', {
      ...SEND, replyTo: 'me@example.com',
      attachments: [{ path: join(userData, '诊断信息.txt') }]
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('诊断目录')
  })

  it('.json 已从名单里去掉（诊断目录里的 json 也拒）', async () => {
    const { ipc } = await verified()
    const r = await ipc.call('feedback:send', {
      ...SEND, replyTo: 'me@example.com',
      attachments: [{ path: join(diagDir, '导出.json') }]
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不支持')
  })

  it('诊断目录里但扩展名不在名单 → 拒', async () => {
    const { ipc } = await verified()
    const r = await ipc.call('feedback:send', {
      ...SEND, replyTo: 'me@example.com',
      attachments: [{ path: join(diagDir, '照片.png') }]
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不支持')
  })

  it('诊断目录里的诊断信息 / 崩溃报告 / 诊断包 → 放行，且附件名不带目录', async () => {
    const { ipc, sent } = await verified()
    const r = await ipc.call('feedback:send', {
      ...SEND, replyTo: 'me@example.com',
      attachments: [
        { path: join(diagDir, '诊断信息-2026-10-12.txt') },
        { path: join(diagDir, '崩溃报告.txt') },
        { path: join(diagDir, '诊断包.zip') }
      ]
    })
    expect(r.ok).toBe(true)
    const mail = sent[sent.length - 1]
    expect(mail.attachments.length).toBe(3)
    expect(mail.attachments[0].filename).toBe('诊断信息-2026-10-12.txt')
    expect(mail.attachments[2].filename).toBe('诊断包.zip')
    for (const a of mail.attachments) expect(a.filename).not.toContain('/')
  })

  it('附件数量超上限 → 拒', async () => {
    const { ipc } = await verified()
    const many = Array.from({ length: 6 }, () => ({ path: join(diagDir, '诊断信息-2026-10-12.txt') }))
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

/**
 * 审计 M13：验证码原先**没有试错次数**。
 *
 * 6 位码是 100 万种组合，而本地 IPC 调用没有网络延迟 —— 只要不封顶，
 * "10 分钟有效"就是唯一的防线，脚本可以在这个窗口里试掉相当一部分，
 * 而用户完全看不出异常（他只会看到"验证码不正确"）。
 */
describe('feedback: 验证码试错次数（M13）', () => {
  const WRONG = (real) => (real === '000000' ? '111111' : '000000')

  it('错满 5 次 → 这条码作废；连正确的码也不再认', async () => {
    const { ipc, sent } = setup()
    await ipc.call('feedback:sendCode', { email: 'me@example.com' })
    const real = codeOf(sent[0])
    const wrong = WRONG(real)

    // 前 4 次：如实说还能试几次（诚实比"不泄露预算"重要，否则他会一直重试到发现没反应）
    for (let i = 1; i <= 4; i++) {
      const r = await ipc.call('feedback:verifyCode', { email: 'me@example.com', code: wrong })
      expect(r.ok).toBe(false)
      expect(r.reason).toContain(`还可以试 ${5 - i} 次`)
    }
    // 第 5 次：作废
    const fifth = await ipc.call('feedback:verifyCode', { email: 'me@example.com', code: wrong })
    expect(fifth.ok).toBe(false)
    expect(fifth.reason).toContain('作废')

    // 作废之后再拿正确的码来也不认 —— 这一条才是"封顶"的实际意义
    const after = await ipc.call('feedback:verifyCode', { email: 'me@example.com', code: real })
    expect(after.ok).toBe(false)
    expect(after.reason).toContain('请先发送验证码')
  })

  it('重新获取会清零试错次数（不该因为上次试错就把新一轮也堵死）', async () => {
    vi.useFakeTimers()
    try {
      const { ipc, sent } = setup()
      await ipc.call('feedback:sendCode', { email: 'me@example.com' })
      const wrong = WRONG(codeOf(sent[0]))
      for (let i = 0; i < 3; i++) await ipc.call('feedback:verifyCode', { email: 'me@example.com', code: wrong })

      // 过 61 秒再发一条新码
      vi.setSystemTime(Date.now() + 61 * 1000)
      const again = await ipc.call('feedback:sendCode', { email: 'me@example.com' })
      expect(again.ok).toBe(true)
      const fresh = codeOf(sent[sent.length - 1])
      const r = await ipc.call('feedback:verifyCode', { email: 'me@example.com', code: fresh })
      expect(r.ok).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('同一邮箱一小时内最多 5 条验证码（把"重发"这条枚举通道也限住）', async () => {
    vi.useFakeTimers()
    try {
      const { ipc, sent } = setup()
      const t0 = Date.now()
      for (let i = 0; i < 5; i++) {
        vi.setSystemTime(t0 + i * 61 * 1000)
        const r = await ipc.call('feedback:sendCode', { email: 'me@example.com' })
        expect(r.ok, `第 ${i + 1} 条应当发出`).toBe(true)
      }
      // 第 6 条：一小时内已满
      vi.setSystemTime(t0 + 5 * 61 * 1000)
      const sixth = await ipc.call('feedback:sendCode', { email: 'me@example.com' })
      expect(sixth.ok).toBe(false)
      expect(sixth.reason).toContain('一小时内')
      expect(sent.length).toBe(5)

      // 过了这一小时窗口就能再发（不是永久封禁）
      vi.setSystemTime(t0 + 5 * 61 * 1000 + 60 * 61 * 1000)
      const later = await ipc.call('feedback:sendCode', { email: 'me@example.com' })
      expect(later.ok).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('验证码生成覆盖整个 6 位空间（randomInt 的上界是开区间，999999 曾经永远取不到）', async () => {
    vi.useFakeTimers()
    try {
      const { ipc, sent } = setup()
      const seen = new Set()
      const t0 = Date.now()
      // 换个邮箱，避开"同一邮箱每小时 5 条"的限制
      for (let i = 0; i < 40; i++) {
        vi.setSystemTime(t0 + i * 61 * 1000)
        await ipc.call('feedback:sendCode', { email: `u${i}@example.com` })
        seen.add(codeOf(sent[sent.length - 1]))
      }
      // 只验"都是 6 位且不越界"这一层：随机性本身不该由单测去统计
      for (const c of seen) {
        expect(c).toMatch(/^\d{6}$/)
        expect(Number(c)).toBeGreaterThanOrEqual(100000)
        expect(Number(c)).toBeLessThanOrEqual(999999)
      }
      expect(seen.size).toBeGreaterThan(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

/**
 * 审计 M14：发信通道原先**没有总量上限**。
 *
 * 只要有任何一个入口能在循环里调 sendCode / send，用户自备的 SMTP 就成了转发器 ——
 * 而发信凭据是他的、账单与信誉也算在他头上。按小时封顶是最低成本的止损线。
 */
describe('feedback: 全局发信上限（M14）', () => {
  it('一小时内总共最多 20 封（验证码也算在里面）', async () => {
    const { ipc, sent } = setup()
    // 1 封验证码
    await verifyMailbox(ipc, sent, 'me@example.com')
    expect(sent.length).toBe(1)

    // 再发 19 封反馈 → 正好到 20
    for (let i = 0; i < 19; i++) {
      const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
      expect(r.ok, `第 ${i + 1} 封反馈应当发出`).toBe(true)
    }
    expect(sent.length).toBe(20)

    // 第 21 封：封顶
    const over = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
    expect(over.ok).toBe(false)
    expect(over.reason).toContain('上限')
    expect(sent.length, '被拒的那一封不该真的发出去').toBe(20)
  })

  it('正常流程（1 条验证码 + 1 封正文）离上限还远得很', async () => {
    const { ipc, sent } = setup()
    await verifyMailbox(ipc, sent, 'me@example.com')
    const r = await ipc.call('feedback:send', { ...SEND, replyTo: 'me@example.com' })
    expect(r.ok).toBe(true)
    expect(sent.length).toBe(2)
  })
})
