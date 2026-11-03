/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 意见反馈（批次四 · 4B）。
 *
 * ── 为什么是"两条通道"而不是一个"提交"按钮 ──────────────────────
 * 这是个**纯本地应用**：没有服务端，也就没有一个"提交"能到达的地方。
 * 假装有一个（点一下弹"提交成功"、其实什么都没发生）是这个项目反复在修的
 * 那类缺陷。所以这里给的是两条**真能把它送到人手里**的路：
 *   · 主通道：调起系统邮件客户端（mailto），用户自己按发送
 *   · 备选：把反馈内容（连同截图、诊断包）打成一个 zip 存到本地，
 *     用户自己拖进微信/邮箱发出去
 * 两条路都不需要这台机器联网，也都不依赖任何"我们这边"的服务。
 *
 * ── 接收邮箱从哪来 ──────────────────────────────────────────────
 * 出厂默认是**卖方自己的收件箱**（见下面的 DEFAULT_FEEDBACK_EMAIL）。
 * 这里原本默认空 —— 那个设定的后果是「发送邮件」对所有用户都是禁用的，
 * 而用户根本不知道你的邮箱，于是这条主通道等于不存在。
 *
 * 它同时是一项**设置**（settings.feedbackEmail）而不是写死的常量，
 * 因为学校自己分发时可以把反馈收进本校 IT 的邮箱，设置页留了可改的入口。
 *
 * 但**编一个收不到的地址比空着更糟**：用户点了发送、邮件进了黑洞，
 * 他会以为反馈已经送达。改这个默认值之前，先确认那个邮箱真的有人在看。
 */
import { APP_VERSION } from './version'

/** 反馈类型 —— 是**选项**不是分类树，够用就行 */
export const FEEDBACK_TYPES = ['功能异常', '数据问题', '界面显示', 'AI 回答不准', '使用建议', '其它']

/**
 * 接收邮箱的默认值。
 *
 * 出厂填**卖方自己的收件箱**：这个值不填的话，「发送邮件」按钮对所有用户都是
 * 禁用的（见 FeedbackDialog），用户只会以为反馈功能坏了 —— 而反馈是离线产品
 * 唯一能主动知道"用户遇到了什么"的通道。
 *
 * 它仍然是一项设置（settings.feedbackEmail）而不是写死的常量：学校自己分发时
 * 可以把反馈收进本校 IT 的邮箱，所以在设置页留了可改的入口。
 *
 * 反过来，**绝不能编一个收不到的地址**：用户点了发送、邮件进了黑洞，
 * 他会以为反馈已经送达。改这个值之前，先确认那个邮箱真的有人在看。
 */
export const DEFAULT_FEEDBACK_EMAIL = '3081554731@qq.com'

/** 开发者对外公开的联系方式；设置页与错误弹窗共用，避免两处分别维护。 */
export const DEVELOPER_EMAIL = DEFAULT_FEEDBACK_EMAIL
export const DEVELOPER_WECHAT = 'KDS18808748782'

/**
 * 按邮箱域名自动匹配常见 SMTP 服务器（发件用用户自己的邮箱，尽量少填）。
 * 认不出的域名返回空 host，由用户手动填。
 * @param {string} email
 * @returns {{ host:string, port:number, secure:boolean }}
 */
export function smtpForEmail(email) {
  const e = String(email || '').toLowerCase().trim()
  const domain = (e.split('@')[1] || '').toLowerCase()
  /** @type {Record<string, {host:string, port:number, secure:boolean}>} */
  const MAP = {
    'qq.com': { host: 'smtp.qq.com', port: 465, secure: true },
    '163.com': { host: 'smtp.163.com', port: 465, secure: true },
    '126.com': { host: 'smtp.126.com', port: 465, secure: true },
    'yeah.net': { host: 'smtp.yeah.net', port: 465, secure: true },
    'sina.com': { host: 'smtp.sina.com', port: 465, secure: true },
    'outlook.com': { host: 'smtp-mail.outlook.com', port: 587, secure: false },
    'hotmail.com': { host: 'smtp-mail.outlook.com', port: 587, secure: false },
    'gmail.com': { host: 'smtp.gmail.com', port: 587, secure: false },
    'foxmail.com': { host: 'smtp.qq.com', port: 465, secure: true }
  }
  const hit = Object.keys(MAP).find((k) => domain === k || domain.endsWith('.' + k))
  return hit ? { ...MAP[hit] } : { host: '', port: 465, secure: true }
}

/** mailto 正文的软上限。超了不是错误，但要把话写清楚（见 buildMailtoUrl） */
export const MAILTO_BODY_LIMIT = 1800

export const MAX_SCREENSHOTS = 5
/** 单张截图的体积上限（base64 前的原始字节）。手机截图 2~3MB 很常见 */
export const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024

/** 描述至少写这么多字 —— 一个"坏了"没法查 */
export const MIN_DESCRIPTION = 5

/**
 * 校验表单。返回 `{ ok, errors }`，errors 是按字段名给的**能直接显示**的一句话。
 *
 * 联系方式**不是必填**：要求留联系方式会让一部分人直接放弃反馈，
 * 而"这条反馈没有回访途径"是可以接受的损失，"没有反馈"不是。
 */
/**
 * @param {{type?:string, description?:string, contact?:string}} [draft]
 * @returns {{ok:boolean, errors:Record<string, string>}} errors 是按字段名给的、能直接显示的一句话
 */
export function validateFeedback({ type, description, contact } = {}) {
  // V-3：TS5.9 对「字面量形状 → Record 索引签名」更严（TS2322），显式标注桶类型。
  /** @type {Record<string, string>} */
  const errors = {}
  if (!FEEDBACK_TYPES.includes(String(type || ''))) errors.type = '请选择一个反馈类型'
  const desc = String(description || '').trim()
  if (!desc) errors.description = '请描述一下遇到的问题'
  else if (desc.length < MIN_DESCRIPTION) errors.description = `再写详细一点（至少 ${MIN_DESCRIPTION} 个字）`
  const c = String(contact || '').trim()
  if (c && c.length > 100) errors.contact = '联系方式太长了'
  return { ok: Object.keys(errors).length === 0, errors }
}

/** 邮件主题：类型 + 版本，收件箱里一眼能分类 */
/**
 * @param {{type?:string, version?:string}} [o]
 * @returns {string}
 */
export function buildFeedbackSubject({ type, version = APP_VERSION } = {}) {
  return `【辅导员工作平台反馈】${type || '未分类'} - v${String(version || '').replace(/^v/i, '')}`
}

/**
 * 反馈正文（邮件正文与反馈.txt 用的是同一份文本 —— 两处措辞不一致，
 * 用户对着邮件和文件看就会发现"怎么不一样"）。
 *
 * @param {{type?:string, description?:string, contact?:string, appInfo?:object,
 *   errorText?:string, hasDiagnostics?:boolean, screenshotCount?:number}} [p]
 *   type/description/contact 是表单三件套；appInfo 是环境摘要（版本、档位、系统）；
 *   errorText 是随表单带上来的最近一条错误；hasDiagnostics 表示另附了诊断包。
 */
export function buildFeedbackBody({
  type, description, contact, appInfo = {}, errorText = '', hasDiagnostics = false, screenshotCount = 0
} = {}) {
  const L = []
  L.push('【反馈类型】', String(type || '未填写'), '')
  L.push('【问题描述】', String(description || '').trim() || '（未填写）', '')
  L.push('【联系方式】', String(contact || '').trim() || '（未填写，无法回访）', '')
  L.push('【环境】')
  for (const [k, v] of Object.entries(appInfo)) {
    if (v === undefined || v === null || v === '') continue
    L.push(`${k}：${v}`)
  }
  if (errorText) {
    L.push('', '【最近一次错误】', String(errorText))
  }
  L.push('', '【附带说明】')
  L.push(hasDiagnostics
    ? '另附诊断包（环境 + 脱敏后的操作日志 + 报错记录，不含学生具体数据）。'
    : '未附诊断包。如需排查，请在设置页用「导出诊断包」。')
  if (screenshotCount > 0) {
    L.push(`本次反馈带 ${screenshotCount} 张截图。`)
    L.push('（整段文字里贴不进图片：如果走的是邮件，请把截图作为附件补上；'
      + '如果走的是「保存反馈包」，截图已经在包里的 截图/ 目录下。）')
  }
  // 这句话原来只写"不含学生具体数据" —— 那是**应用保证不了的事**：
  // 描述和联系方式是用户自己敲的，他完全可能在描述里写"张伟的成绩出不来"。
  // 承诺不了的事不要写成承诺，改成把边界划清楚：哪几段是应用填的（已脱敏），
  // 哪几段是人写的（请自行注意）。
  L.push('', '【关于隐私】')
  L.push('本文件里"环境"与"最近一次错误"两段由应用自动填写，不含学生具体数据；')
  L.push('「附带说明」里的诊断包已做过脱敏。')
  L.push('"问题描述"与"联系方式"由使用者手写 —— 请不要在其中填写学生的真实姓名、学号等信息。')
  return L.join('\n')
}

/**
 * 拼 mailto 链接。
 *
 * ⚠️ mailto 的长度上限**没有标准**：不同邮件客户端对 URL 的容忍度从
 * 2000 到 8 万字符都有。所以这里不假设"能有多长"，而是主动截断并**在正文里
 * 写明截断到多少字、完整内容在哪** —— 用户收到一封被截断的邮件、而且不知道
 * 被截断了，比收到一句"内容过长，请改用保存反馈包"更糟。
 */
/**
 * @param {{email?:string, subject?:string, body?:string, limit?:number}} [o]
 * @returns {string}
 */
export function buildMailtoUrl({ email, subject, body, limit = MAILTO_BODY_LIMIT } = {}) {
  const to = String(email == null ? '' : email).trim()
  const text = String(body || '')
  let clipped = text
  let note = ''
  if (limit > 0 && text.length > limit) {
    clipped = text.slice(0, limit)
    note = `\n\n（内容过长，此处截断到 ${limit} 字，全文共 ${text.length} 字。`
      + '完整内容请改用「保存反馈包」。）'
  }
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(String(subject || ''))}`
    + `&body=${encodeURIComponent(clipped + note)}`
}

/** 反馈文件 / 反馈包的名字：反馈_辅导员工作平台_v1.1.0_20261005_120000 */
export function feedbackFileName({ version = APP_VERSION, now = new Date(), ext = 'txt' } = {}) {
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0')
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date()
  const v = String(version || '').replace(/^v/i, '')
  return `反馈_辅导员工作平台_v${v}_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_`
    + `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`
}

/**
 * 图片文件 → 可以塞进 zip 的原始 base64。
 *
 * 只认 data:image/* 开头的串：这个函数的输入来自 FileReader，如果哪天有人
 * 把别的字符串传进来（比如一条普通文本），返回 null 比"尽力解析"要安全 ——
 * 解析失败写进包里的会是一个损坏的图片文件。
 */
export function dataUrlToBase64(/** @type {any} */ dataUrl) {
  const s = String(dataUrl || '')
  const m = /^data:image\/([a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(s)
  if (!m) return null
  const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase().replace(/[^a-z0-9]/g, '')
  return { ext: ext || 'png', base64: m[2].replace(/\s+/g, '') }
}

/** 一张截图的体积（按 base64 反推原始字节）；算不出返回 0 */
export function screenshotBytes(/** @type {any} */ dataUrl) {
  const parsed = dataUrlToBase64(dataUrl)
  if (!parsed) return 0
  const padding = (parsed.base64.match(/=+$/) || [''])[0].length
  return Math.max(0, Math.floor(parsed.base64.length * 3 / 4) - padding)
}

/** 这个文件能不能加（类型 + 体积 + 张数），返回 `{ ok, error }` */
export function canAddScreenshot(/** @type {any} */ file, /** @type {any[]} */ current = []) {
  if (current.length >= MAX_SCREENSHOTS) return { ok: false, error: `最多 ${MAX_SCREENSHOTS} 张截图` }
  if (!file) return { ok: false, error: '没有选中文件' }
  if (!/^image\//.test(String(file.type || ''))) return { ok: false, error: '只能添加图片文件' }
  if (Number(file.size) > MAX_SCREENSHOT_BYTES) {
    return { ok: false, error: `图片太大（超过 ${Math.round(MAX_SCREENSHOT_BYTES / 1024 / 1024)} MB）` }
  }
  return { ok: true, error: '' }
}
