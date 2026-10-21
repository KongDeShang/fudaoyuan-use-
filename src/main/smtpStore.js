/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 辅导员工作平台 - 用户自备 SMTP 发件配置（2.3.4 · E5）。
 *
 * 为什么存在：2.3.3 及之前反馈发信走**内置中继**（开发者 QQ 授权码硬编码随包分发），
 * 谁拿到安装包都能提取授权码盗用发信额度 —— 这是全项目唯一"带病上线"的安全项。
 * 改为用户首次发反馈时自填自己的 SMTP（服务商邮箱设置里开 SMTP 拿到的授权码），
 * 配置只存在**本机** userData/feedback-smtp.json，主进程持有，渲染层永不接触授权码。
 *
 * 明文落盘的取舍：这是用户自己的凭据、用户自己的机器，与浏览器存站点密码同级；
 * 写入走 writeJsonAtomic（同目录临时文件 + rename），不会留半截 JSON。
 * 读出的配置永不整份过 IPC —— status() 只回掩码字段（不含 pass）。
 */

const { writeJsonAtomic } = require('./atomicWrite')

const FILE_NAME = 'feedback-smtp.json'

/**
 * 校验并归一一份 SMTP 配置。host/user/pass 缺一不可；port 1-65535；
 * secure 缺省 true（465 隐式 TLS 是国内邮箱服务商的默认）。
 * @returns {{ok:boolean, cfg?:{host:string,port:number,secure:boolean,user:string,pass:string}, error?:string}}
 */
/** @param {any} raw */
function normalizeSmtp(raw) {
  const host = String((raw && raw.host) || '').trim()
  const user = String((raw && raw.user) || '').trim()
  const pass = String((raw && raw.pass) || '')
  if (!host) return { ok: false, error: 'SMTP 服务器不能为空（如 smtp.qq.com）' }
  if (!user || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user)) return { ok: false, error: '发件邮箱账号格式不正确，示例：name@qq.com' }
  if (!pass) return { ok: false, error: '授权码不能为空（在邮箱服务商设置里开启 SMTP 后获得）' }
  let port = Number(raw && raw.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) port = 465
  const secure = raw && raw.secure != null ? raw.secure !== false : true
  return { ok: true, cfg: { host, port, secure, user, pass } }
}

/**
 * @param {object} o
 * @param {Function} o.userDataDir  应用数据目录
 * @param {typeof import('fs')}  [o.fs]   注入 fs（单测用）
 * @param {typeof import('path')} [o.path] 注入 path（单测用）
 */
function createSmtpStore({ userDataDir, fs = require('fs'), path = require('path') }) {
  const file = () => path.join(String(userDataDir() || ''), FILE_NAME)

  /** 读配置。损坏/半截 JSON 视为未配置（下次保存会覆盖），不抛。 */
  function load() {
    try {
      const raw = JSON.parse(fs.readFileSync(file(), 'utf8'))
      const n = normalizeSmtp(raw)
      return n.ok ? n.cfg : null
    } catch (_) {
      return null
    }
  }

  /** 保存前校验；成功返回掩码状态，失败返回错误文案。 */
  /** @param {any} raw */
  function save(raw) {
    const n = normalizeSmtp(raw)
    if (!n.ok) return { ok: false, error: n.error }
    writeJsonAtomic(file(), n.cfg, { fs })
    return { ok: true, status: status() }
  }

  /** 给渲染层看的状态：**不含 pass**。 */
  function status() {
    const cfg = load()
    if (!cfg) return { configured: false }
    return { configured: true, host: cfg.host, port: cfg.port, secure: cfg.secure, user: cfg.user }
  }

  return { load, save, status, file }
}

module.exports = { createSmtpStore, normalizeSmtp, FILE_NAME }
