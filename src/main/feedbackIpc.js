/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 意见反馈 IPC（1.4）。
 *
 * 反馈由应用用**用户自备的 SMTP**直发（2.3.4 · E5），用户侧走「填邮箱 → 收验证码 → 验证 → 发送」：
 *   feedback:getSmtpStatus → 查询本机是否已配置发件 SMTP（返回掩码状态，不含授权码）
 *   feedback:saveSmtp      → 保存用户自己的 SMTP 配置（首次发反馈前必须配一次）
 *   feedback:sendCode      → 用用户 SMTP 给**用户自己的邮箱**发一封 6 位验证码
 *                            （10 分钟有效，60 秒冷却；这封"发给自己"的信同时是
 *                            SMTP 配置的连通性测试 —— 配错了第一下就会发现）
 *   feedback:verifyCode    → 校验用户填的验证码（一次性）
 *   feedback:send          → 用用户 SMTP 把反馈正文发到收件目标（feedbackTarget.js，
 *                            收件人在主进程侧定死，渲染层传什么都不改写它），回信地址=用户已验证邮箱
 *
 * 设计：发件凭据只存在本机 userData（smtpStore.js），渲染层不接触授权码；验证码也
 * 只在主进程内存里，不落盘。渲染层先用 utils/netAccess 过「连接网络」闸门。
 * 与 2.3.3 的差别：不再有随包分发的内置中继凭据 —— 未配置 SMTP 时返回
 * `{ ok:false, needSetup:true }`，由界面弹出发件邮箱设置卡。
 *
 * ── 2026-10 加固（评审 0.1）────────────────────────────────────────────
 * 原先 feedback:send 只校验字段格式，于是界面上「验证邮箱」这一步是**可以绕过的**：
 * 任何能调 IPC 的一方都能用应用内置的中继凭据，向任意地址发信、并把本机任意文件
 * 当附件外发（nodemailer 的 attachments 收的是**路径**，见 mailSender.js）。三点改动：
 *   ① 回信邮箱必须是**真的过了 verifyCode** 的那个（verifiedAt）；
 *   ② 附件必须是**应用自己数据目录**里的白名单类型 —— 这条同时挡住「读任意文件外发」；
 *   ③ 主进程这一侧也问一次 netGuard（渲染层的 ensureNet 只是提前问用户，拦不住跳过它的人）。
 * 界面上的正常流程一行都不用改：它本来就是「验证通过才允许点发送」。
 */
const { sendMail: defaultSendMail } = require('./mailSender')
const { FEEDBACK_RECIPIENT } = require('./feedbackTarget')
const { createSmtpStore } = require('./smtpStore')
const { isInsideDir } = require('./trust')
const path = require('path')
const crypto = require('crypto')

const CODE_TTL = 10 * 60 * 1000      // 验证码 10 分钟有效
const CODE_COOLDOWN = 60 * 1000      // 同一邮箱 60 秒内不能重发
/**
 * 验证凭据的存活时间。
 *
 * 不设成「发送一次就作废」：用户可能连着发两条反馈（补充说明），每次都重新收验证码
 * 是把人赶走。但这个窗口必须有限 —— 它证明的是「这个人当前能收到那个邮箱的信」，
 * 不是一张永久通行证。
 */
const VERIFIED_TTL = 24 * 60 * 60 * 1000

/**
 * 允许作为附件的扩展名。**收敛到应用自己产出的那几种**（诊断信息 .txt / 诊断包 .zip /
 * 导出的 .json·.md·.log）。放开类型等于把「任意文件外发」的口子重新打开。
 */
const ATTACHMENT_EXT = new Set(['.txt', '.log', '.json', '.md', '.zip'])
const MAX_ATTACHMENTS = 5

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate(payload = {}) {
  const to = String(payload.to || '').trim()
  const subject = String(payload.subject || '').trim()
  const body = String(payload.body || '').trim()
  if (!to || !EMAIL_RE.test(to)) return { ok: false, reason: '收件邮箱格式不正确，示例：name@example.com' }
  if (!subject) return { ok: false, reason: '邮件主题为空' }
  if (body.length < 5) return { ok: false, reason: '反馈内容太短' }
  return { ok: true, to, subject, body }
}

function isEmail(v) {
  return EMAIL_RE.test(String(v || '').trim())
}

/**
 * @param {object}   o
 * @param {{handle:(channel:string, fn:Function)=>void}} o.ipcMain
 *   只需要 `handle` 这一个方法 —— 类型收窄到用得到的那点，
 *   写 `{object}` 会让每一次 `ipcMain.handle(...)` 都报错（在 object 上取方法）。
 * @param {Function} o.assertTrusted   来源校验（trust.js）
 * @param {Function} [o.userDataDir]   应用数据目录；附件必须落在它里面
 * @param {Function} [o.getNetGuard]   取主进程网络开关（**延迟取**：它在 registerIpc 里
 *                                     造得比这里晚，所以传进来的是取值函数而不是对象）
 * @param {Function} [o.sendMail]      注入发信实现（单测用；默认真实的 SMTP 直发）
 * @param {{ load: ()=>import('./mailSender').SmtpCfg|null,
 *           save: (raw:any)=>{ok:boolean, error?:string, status?:any},
 *           status: ()=>{configured:boolean, host?:string, port?:number, secure?:boolean, user?:string}
 *         }} [o.smtpStore]          注入 SMTP 配置仓（单测用；默认按 userDataDir 建）
 */
function registerFeedbackIpc({ ipcMain, assertTrusted, userDataDir, getNetGuard, sendMail = defaultSendMail, smtpStore = null }) {
  const store = smtpStore || (userDataDir ? createSmtpStore({ userDataDir }) : null)
  /** 用户自备 SMTP。未配置时所有发信路径统一返回 needSetup，由界面弹设置卡。 */
  function userSmtp() {
    const cfg = store ? store.load() : null
    if (cfg) return cfg
    return null
  }

  const pendingCodes = new Map()       // 邮箱 -> { code, expiresAt }
  const cooldownAt = new Map()         // 邮箱 -> 上次发送时间戳
  const verifiedAt = new Map()         // 邮箱 -> 验证通过的时刻

  const readUserData = () => {
    try { return typeof userDataDir === 'function' ? String(userDataDir() || '') : '' } catch (_) { return '' }
  }

  /** 清掉过期条目。三个表都只在「有人用」时才长大，不清就是一条缓慢的内存泄漏。 */
  function dropStale(now) {
    for (const [email, rec] of pendingCodes) if (!(rec.expiresAt > now)) pendingCodes.delete(email)
    for (const [email, t] of cooldownAt) if (now - t > CODE_COOLDOWN) cooldownAt.delete(email)
    for (const [email, t] of verifiedAt) if (now - t > VERIFIED_TTL) verifiedAt.delete(email)
  }

  /** 主进程这一侧的网络闸门。没有 guard（单测/未接线）时不拦，与改动前一致。 */
  function refuseNet() {
    const guard = typeof getNetGuard === 'function' ? getNetGuard() : null
    if (!guard || typeof guard.refuseIfOff !== 'function') return null
    return guard.refuseIfOff('feedback')
  }

  /**
   * 附件的唯一入口。两条规矩，缺一不可：
   *   · 路径必须在应用数据目录里 —— 否则「发反馈」就等于「把本机任意文件发到任意地址」；
   *   · 扩展名在名单里 —— 目录里也可能躺着别的东西（导出的明文备份就是学生隐私）。
   */
  function checkAttachments(list) {
    if (list == null) return { ok: true, files: [] }
    if (!Array.isArray(list)) return { ok: false, error: '附件格式不正确' }
    if (!list.length) return { ok: true, files: [] }
    if (list.length > MAX_ATTACHMENTS) return { ok: false, error: '附件最多 ' + MAX_ATTACHMENTS + ' 个' }

    const dir = readUserData()
    const files = []
    for (const item of list) {
      const p = item && typeof item.path === 'string' ? item.path : ''
      if (!p) return { ok: false, error: '附件缺少路径' }
      if (!dir || !isInsideDir(p, dir)) {
        return { ok: false, error: '附件只能取自应用自己的数据目录（例如「诊断信息」），不接受其它路径' }
      }
      const ext = path.extname(p).toLowerCase()
      if (!ATTACHMENT_EXT.has(ext)) {
        return { ok: false, error: '不支持把 ' + (ext || '无扩展名') + ' 文件作为附件' }
      }
      // 文件名只取 basename：附件名是写信头用的，不该带目录信息
      const name = item.filename ? path.basename(String(item.filename)) : path.basename(p)
      files.push({ path: p, filename: name })
    }
    return { ok: true, files }
  }

  /* 查询发件 SMTP 配置状态（掩码，不含授权码）；渲染层据此决定要不要弹设置卡 */
  ipcMain.handle('feedback:getSmtpStatus', async (event) => {
    assertTrusted(event)
    return store ? store.status() : { configured: false }
  })

  /* 保存用户自备的 SMTP 配置（首次发反馈前必须配一次；存在本机，渲染层拿不回授权码） */
  ipcMain.handle('feedback:saveSmtp', async (event, payload = {}) => {
    assertTrusted(event)
    if (!store) return { ok: false, error: '应用数据目录不可用，无法保存发件邮箱设置' }
    return store.save(payload)
  })

  /* 给用户邮箱发验证码（用用户自己的 SMTP 发给自己 —— 同时是配置连通性测试） */
  ipcMain.handle('feedback:sendCode', async (event, payload = {}) => {
    assertTrusted(event)
    const refused = refuseNet()
    if (refused) return refused
    const email = String(payload.email || '').trim().toLowerCase()
    if (!isEmail(email)) return { ok: false, reason: '邮箱格式不正确，示例：name@example.com' }

    const cfg = userSmtp()
    if (!cfg) {
      return {
        ok: false,
        needSetup: true,
        reason: '还没有配置发件邮箱。第一次发反馈需要先填一次你自己的邮箱授权码（存在本机，之后不再重复）。'
      }
    }

    const now = Date.now()
    dropStale(now)
    const last = cooldownAt.get(email)
    if (last && now - last < CODE_COOLDOWN) {
      const s = Math.ceil((CODE_COOLDOWN - (now - last)) / 1000)
      return { ok: false, reason: '发送太频繁，请 ' + s + ' 秒后再试' }
    }

    const code = String(crypto.randomInt(100000, 999999))
    const r = await sendMail(cfg, {
      to: email,
      subject: '【辅导员工作平台】邮箱验证码',
      body:
        '你在辅导员工作平台里填的邮箱验证码是：' + code + '\n\n' +
        '10 分钟内有效。如果不是你本人操作，请忽略此邮件。'
    })
    if (!r.ok) return { ok: false, reason: '验证码邮件发送失败：' + (r.error || '未知错误') + '（请确认 SMTP 配置正确、该邮箱能正常收信，或稍后重试）' }

    pendingCodes.set(email, { code, expiresAt: now + CODE_TTL })
    cooldownAt.set(email, now)
    return { ok: true }
  })

  /* 校验用户填的验证码（一次性）；通过就记下这个邮箱，供 feedback:send 认人 */
  ipcMain.handle('feedback:verifyCode', async (event, payload = {}) => {
    assertTrusted(event)
    // 大小写归一：sendCode 那边存的是 lower case，这里不归一就会出现「明明收到了却说过期」
    const email = String(payload.email || '').trim().toLowerCase()
    const code = String(payload.code || '').trim()
    const now = Date.now()
    dropStale(now)
    const rec = pendingCodes.get(email)
    if (!rec) return { ok: false, reason: '请先发送验证码' }
    if (now > rec.expiresAt) {
      pendingCodes.delete(email)
      return { ok: false, reason: '验证码已过期，请重新发送' }
    }
    if (rec.code !== code) return { ok: false, reason: '验证码不正确' }
    pendingCodes.delete(email)
    verifiedAt.set(email, now)
    return { ok: true }
  })

  /* 用用户自备 SMTP 发送反馈（收件人在主进程侧定死为 feedbackTarget；回信地址=用户已验证邮箱） */
  ipcMain.handle('feedback:send', async (event, payload) => {
    assertTrusted(event)
    const refused = refuseNet()
    if (refused) return refused
    const v = validate(payload)
    if (!v.ok) return { ok: false, reason: v.reason }

    const cfg = userSmtp()
    if (!cfg) return { ok: false, needSetup: true, reason: '还没有配置发件邮箱，请先完成「发件邮箱设置」。' }

    const now = Date.now()
    dropStale(now)

    // ① 回信邮箱必须真的验过 —— 这是「验证邮箱」这一步唯一的意义所在
    const replyTo = String((payload && payload.replyTo) || '').trim().toLowerCase()
    if (!replyTo || !isEmail(replyTo)) return { ok: false, reason: '请先填写要用于回信的联系邮箱' }
    if (!verifiedAt.has(replyTo)) {
      return { ok: false, reason: '这个联系邮箱还没有通过验证，请先收取验证码完成验证' }
    }

    // ② 附件只能在应用数据目录里、且是白名单类型
    const att = checkAttachments(payload && payload.attachments)
    if (!att.ok) return { ok: false, reason: att.error }

    // 收件人取主进程常量而非 payload.to：用户凭据能发往哪里不该由渲染层指定
    const r = await sendMail(cfg, {
      to: FEEDBACK_RECIPIENT,
      subject: v.subject,
      body: v.body,
      replyTo,
      attachments: att.files
    })
    if (!r.ok) return { ok: false, reason: '发送失败：' + (r.error || '未知错误') }
    return { ok: true }
  })
}

module.exports = { registerFeedbackIpc, VERIFIED_TTL, ATTACHMENT_EXT, MAX_ATTACHMENTS }
