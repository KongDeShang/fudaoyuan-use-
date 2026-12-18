/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 诊断文本的脱敏与取码（错误报告 / 证据日志 / 网络日志共用）。
 *
 * 为什么单独一层：
 *   · 错误信息是**自由文本**，里面可能混着学生姓名、学号、手机号、本地路径、
 *     许可证令牌、带查询参数的 URL —— 而这份东西最终会被用户复制进聊天窗口。
 *     "报告里不含学生数据"这句话必须由代码保证，不能靠调用点自觉。
 *   · 脱敏规则只能有**一份**。此前 txt 诊断与 zip 诊断各洗一遍，结果 txt 那条
 *     漏了（审计 S3）。这里把规则收敛到 redactText，任何新出口都必须过它。
 *
 * 与学生字段的脱敏（desensitize.js）的关系：
 *   · 那个模块面向**结构化业务字段**（按 key/label 归类后打码），适合操作日志；
 *   · 这里是**兜底扫描**：字段名认不出来时，仍按"像什么"打码。所以最后一步
 *     直接复用 desensitize.maskText（身份证 / 手机号 / 8 位以上长数字），
 *     避免两套正则各写一遍、迟早对不上。
 */

const { maskText } = require('../desensitize')

const MAX_TEXT = 1200
const MAX_STACK_LINES = 12

function text(/** @type {any} */ value) {
  return String(value == null ? '' : value).trim()
}

function bounded(/** @type {any} */ value, /** @type {any} */ limit) {
  return text(value).slice(0, Math.max(0, Number(limit) || MAX_TEXT))
}

/**
 * 自由文本的脱敏规则。顺序有意义：
 *   路径 / 文件名先处理（否则路径里的用户名会被后面的规则切碎），
 *   然后是凭据、学生键值对、URL 查询串、邮箱、长串；
 *   最后交给 maskText 做"长得像号码"的兜底。
 *
 * 正则里对中文标点做了截断（[^\s,，。；;] 这一类）：报错信息经常是
 * "读取学号 2024010001 失败"，按空白截断会把整句吞掉。
 */
/** @type {Array<[RegExp, string]>} */
const TEXT_RULES = [
  // 本地路径：先按"到已知扩展名为止"匹配，保留路径后面的报错说明
  // （否则 `C:\x\a.xlsx 保存失败` 会连"保存失败"一起被吞掉，报告就没信息了）。
  [/[A-Za-z]:\\[^\r\n,，。；;:)}\]"']*?\.(?:xlsx?|csv|docx?|pptx?|pdf|jpe?g|png|webp|gif|zip|7z|rar|json|db|sqlite|md|txt)\b/gi, '[本地路径]'],
  // 没有扩展名的路径：停在空白/标点，宁可少吞也不要把整句报错吃掉
  [/[A-Za-z]:\\[^\s,，。；;:)}\]"']+/g, '[本地路径]'],
  [/file:\/{2,3}[^\s)]+/gi, '[本地路径]'],
  [/\/(?:Users|home)\/[^\s/]+(?:\/[^\s:]*)?/gi, '[用户路径]'],
  // 裸文件名（路径已被上面处理过，这里兜住"只提到文件名"的情况）
  [/[^\s/\\]+\.(?:xlsx?|csv|docx?|pptx?|pdf|jpe?g|png|webp|gif|zip|7z|rar|json|db|sqlite|md|txt)\b/gi, '[文件名]'],
  // 凭据
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [已脱敏]'],
  [/\b(authorization|proxy-authorization|api[_ -]?key|access[_ -]?token|refresh[_ -]?token|token|license[_ -]?(?:key|token)|activation[_ -]?(?:code|key)|redeem[_ -]?code|authorization[_ -]?code|recovery[_ -]?(?:code|key)|reset[_ -]?code|invite[_ -]?code|pair[_ -]?code|pin|password|passwd|secret|cookie|set-cookie)\b\s*[:=]\s*(?:"[^"]*"|'[^']*'|(?:Bearer|Basic)\s+[^\s,;]+|[^\s,;]+)/gi, '$1=[已脱敏]'],
  [/(许可证令牌|激活码|兑换码|密码|密钥|令牌|找回码|授权码|配对码|配码|邀请码)\s*[:：=]\s*[^\s,，。；;]+/g, '$1：[已脱敏]'],
  [/\bPIN\b\s*[:：=]\s*[0-9A-Za-z_-]{2,}/g, 'PIN：[已脱敏]'],
  // 学生字段（键值对形态）
  [/\b(student_name|student_number|full_name|identity_number|id_card|workspace_id|device_id|phone|mobile|email)\b\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1=[已脱敏]'],
  [/(学生姓名|姓名|学号|身份证号|手机号码|手机号|邮箱|家庭住址|住址)\s*[:：=]\s*[^\s,，。；;]+/g, '$1：[已脱敏]'],
  // "张三同学 / 李四学生"这类口语
  [/[一-鿿]{2,4}(?=同学|学生)/g, '[姓名已脱敏]'],
  // URL 查询串整段去掉，只留端点
  [/(https?:\/\/[^\s?#]+)(?:\?[^\s#]*)/gi, '$1?[查询参数已脱敏]'],
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[邮箱已脱敏]'],
  // 36 位以上的连续串基本只可能是令牌 / 哈希
  [/\b[A-Za-z0-9_-]{36,}\b/g, '[长凭据已脱敏]']
]

/**
 * 一段自由文本 → 可写进诊断文件的形式。
 *
 * @param {unknown} value 任意值（不是字符串时先 String）
 * @param {number} [limit] 截断长度，默认 1200
 * @returns {string}
 */
function redactText(/** @type {any} */ value, limit) {
  let out = bounded(value, Math.max(MAX_TEXT, Number(limit) || MAX_TEXT))
  for (const [re, replacement] of TEXT_RULES) out = out.replace(re, replacement)
  out = maskText(out)
  return bounded(out, limit || MAX_TEXT)
}

/** 错误码白名单：只允许大写标识符，避免把描述句当码写进聚合键 */
function safeCode(/** @type {any} */ value) {
  const candidate = bounded(value, 96).toUpperCase()
  return /^[A-Z0-9][A-Z0-9_.:-]*$/.test(candidate) ? candidate : ''
}

/** 标识符（feature / operation / route / request_id…）：只留 ASCII 安全字符 */
function safeLabel(/** @type {any} */ value, /** @type {any} */ limit) {
  const candidate = bounded(value, limit || 96)
  return /^[A-Za-z0-9._:/-]+$/.test(candidate) ? candidate : ''
}

function safeId(/** @type {any} */ value, /** @type {any} */ prefix) {
  const candidate = bounded(value, 128)
  if (/^[A-Za-z0-9][A-Za-z0-9_.:-]{2,127}$/.test(candidate)) return candidate
  return `${prefix || 'id'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function safePlatform(/** @type {any} */ value) {
  const candidate = bounded(value, 24).toLowerCase()
  return /^(win32|darwin|linux|android|ios|browser|web)$/.test(candidate) ? candidate : 'unknown'
}

function safeVersion(/** @type {any} */ value) {
  return bounded(value, 48).replace(/[^A-Za-z0-9._+-]/g, '') || 'unknown'
}

function safeViewport(/** @type {any} */ value) {
  const candidate = String(value || '')
  return /^\d{2,5}x\d{2,5}$/.test(candidate) ? candidate : ''
}

/**
 * 从错误对象/消息里取错误码。顺序钉死（三处曾各写一份，取值口径不同）：
 *   显式 .code / .error_code  >  消息里首个「CODE:」前缀  >  首个大写下划线 token。
 * 取不到返回空串，由调用方决定兜底文案；**不捏造**。
 *
 * 允许码带冒号后缀（AI_PROVIDER_REQUEST_FAILED:401:AI_LICENSE_ASSERTION_EXPIRED），
 * 否则"断言过期"和"上游拒收"在聚合里永远分不开。
 *
 * @param {any} error
 * @returns {string}
 */
function extractCode(error) {
  const explicit = safeCode(error && (error.code || error.error_code))
  if (explicit) return explicit
  const message = String((error && error.message) || error || '')
  const source = message.length > 12000 ? `${message.slice(0, 6000)} ${message.slice(-6000)}` : message
  const token = source.match(/\b(?:[A-Z][A-Z0-9]+_)+[A-Z0-9]+(?::[A-Z0-9_]+){0,2}\b/)
  if (token) return safeCode(token[0])
  const prefixed = source.match(/([A-Z][A-Z0-9_]{2,})\s*[:：]/)
  return prefixed ? safeCode(prefixed[1]) : ''
}

/**
 * 稳定指纹：同一处、同一类错误必须落到同一个 fp_xxxxxxxx。
 *
 * 不用 crypto：这里只需要"同签名同值"，不需要抗碰撞；FNV-1a 同步、无依赖，
 * 崩溃路径里也能用。输入里的消息先脱敏 —— 否则同一错误因为路径不同被拆成两组。
 */
function fingerprint(/** @type {any} */ code, /** @type {any} */ context, /** @type {any} */ message) {
  const source = `${code}|${(context && context.feature) || ''}|${(context && context.operation) || ''}|${(context && context.route) || ''}|${redactText(message, 600)}`
  let hash = 2166136261
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `fp_${(hash >>> 0).toString(16).padStart(8, '0')}`
}

module.exports = {
  MAX_TEXT,
  MAX_STACK_LINES,
  text,
  bounded,
  redactText,
  safeCode,
  safeLabel,
  safeId,
  safePlatform,
  safeVersion,
  safeViewport,
  extractCode,
  fingerprint
}
