/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 日期工具函数
 */

/**
 * 把 Date 转成本地时区的 YYYY-MM-DD
 *
 * 必须用本地分量手拼，**不能**用 toISOString().slice(0,10)：
 * toISOString 是 UTC，东八区 00:00–08:00 期间会把"今天"算成前一天，
 * 导致逾期判断、本月统计、导出文件名全部错一天。
 *
 * @param {Date} [d=new Date()]
 * @returns {string} YYYY-MM-DD
 */
/**
 * 把"可能为 null / 空 / 畸形"的输入收成一个可用的 Date（收不成就退回今天）。
 *
 * 为什么需要它：默认参数 `d = new Date()` **只对 undefined 生效** —— `toDateStr(null)`
 * 会原样把 null 传进去，然后在 `d.getFullYear()` 上抛 "Cannot read properties of null"。
 * 这是**深度测试用属性断言逮到的**：日期函数的输入来自导入的表格，
 * 那里 `date: null` / 空串是常态，而抛出会一路炸到某个视图的渲染里。
 */
/** @param {any} d */
function asDate (d) {
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? new Date() : d
  if (d == null || d === '') return new Date()
  const parsed = new Date(d)
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

export function toDateStr(d = new Date()) {
  const v = asDate(d)
  const y = v.getFullYear()
  const m = String(v.getMonth() + 1).padStart(2, '0')
  const day = String(v.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * 获取今天的日期字符串 YYYY-MM-DD（本地时区）
 */
export function today() {
  return toDateStr(new Date())
}

/**
 * 把 Date 转成本地时区的 YYYY-MM
 *
 * 与 toDateStr 同理：**不能**用 toISOString().slice(0,7)。东八区每月 1 号
 * 00:00–08:00 期间 UTC 还停在上个月，于是"本月谈话""本月完成任务"会去数
 * 上个月的数据——月度统计整体错一个月，而且只在每月 1 号早上出错，
 * 平时测不出来。
 *
 * @param {Date} [d=new Date()]
 * @returns {string} YYYY-MM
 */
export function toMonthStr(d = new Date()) {
  const v = asDate(d)
  const y = v.getFullYear()
  const m = String(v.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

/**
 * 相对某个月偏移若干月的 YYYY-MM（offset 为负表示往前）。
 * @param {number} offset
 * @param {Date} [from=new Date()]
 * @returns {string} YYYY-MM
 */
export function shiftMonth(offset, from = new Date()) {
  const v = asDate(from)
  return toMonthStr(new Date(v.getFullYear(), v.getMonth() + offset, 1))
}

/**
 * 获取当前时间字符串 HH:mm
 */
export function now() {
  return new Date().toTimeString().slice(0, 5)
}

/**
 * 相对时间（"3小时前" / "2天后"）。
 *
 * 两个都必须处理的边界：
 *
 *  1. **未来时间**。原来只按 `now - date` 算，未来的时间差是负数，一路落进
 *     第一个分支 `seconds < 60` —— 明天到期的任务、下周的班会都显示「刚刚」。
 *     现在取绝对值，并按方向加「前/后」。
 *  2. **解析不了或没有值的日期**。`new Date('随便什么').getTime()` 是 NaN，
 *     逐级比较全部为 false，最后返回 `NaN年前` 直接印在界面上。而 `null`
 *     更阴：`new Date(null)` 是 **1970-01-01**，不是无效日期 —— 会算出
 *     「56年前」这种看着很正经的错答案。这两种一律返回 '—'。
 */
/** @param {any} date */
export function relativeTime(date) {
  if (!date) return '—'
  const time = new Date(date).getTime()
  if (!Number.isFinite(time)) return '—'

  const diff = Date.now() - time
  const future = diff < 0
  const seconds = Math.floor(Math.abs(diff) / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  const suffix = future ? '后' : '前'
  if (seconds < 60) return '刚刚'
  if (minutes < 60) return `${minutes}分钟${suffix}`
  if (hours < 24) return `${hours}小时${suffix}`
  if (days < 7) return `${days}天${suffix}`
  if (days < 30) return `${Math.floor(days / 7)}周${suffix}`
  if (days < 365) return `${Math.floor(days / 30)}个月${suffix}`
  return `${Math.floor(days / 365)}年${suffix}`
}

/**
 * 计算某日期在本学期中的周次（开学日期起，周一为一周开始）。
 * @param {string} dateStr YYYY-MM-DD
 * @param {string} [startStr] 开学日期 YYYY-MM-DD；未设置返回 null
 * @returns {number|null}
 */
export function weekOfDate(dateStr, startStr) {
  if (!startStr) return null
  const start = new Date(`${startStr}T00:00:00`)
  const d = new Date(`${dateStr}T00:00:00`)
  if (isNaN(start.getTime()) || isNaN(d.getTime())) return null
  const days = Math.round((d.getTime() - start.getTime()) / 86400000)
  if (days < 0) return null
  return Math.floor(days / 7) + 1
}

/**
 * dateStr 那一周的周一 ~ 周日（YYYY-MM-DD）。
 *
 * 周一为一周开始（`getDay()` 里周日是 0，先转成 0=周一）。
 *
 * 这是"周日历从哪天开始"的唯一定义：考勤周视图（Attendance.vue 的 WEEK_DAYS）、
 * 档案抽屉的"本周日期范围"、学期周次信息都取它。三处原先各有一份等价实现，
 * 差一天也不会报错，只会让同一周在两个页面上写成不同日期。
 *
 * @param {string} dateStr YYYY-MM-DD
 * @returns {{start:string, end:string}|null} 日期读不出来时返回 null
 */
export function weekRangeOf(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`)
  if (isNaN(d.getTime())) return null
  const dow = (d.getDay() + 6) % 7
  const monday = new Date(d)
  monday.setDate(d.getDate() - dow)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  return { start: toDateStr(monday), end: toDateStr(sunday) }
}

/**
 * dateStr 加减若干天（YYYY-MM-DD → YYYY-MM-DD）。
 *
 * 加的是**天数**不是毫秒：`setDate` 会自己处理跨月、跨年与夏令时，
 * 而 `+ n*86400000` 在有夏令时的时区里会错一小时，落到日界线上就差一天。
 * 读不出来的日期返回空串（不编一个日期出来 —— 调用方自己决定怎么兜底）。
 *
 * @param {string} dateStr YYYY-MM-DD
 * @param {number} n 可为负
 * @returns {string} 结果日期，或 ''
 */
export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00`)
  if (isNaN(d.getTime())) return ''
  d.setDate(d.getDate() + Number(n || 0))
  return toDateStr(d)
}

/**
 * 目标日期相对今天还有几个自然日。
 *
 * 今天到期返回 0，明天返回 1，昨天返回 -1。只比较本地日历日，不受当前
 * 时刻、UTC 或夏令时长度影响；非法日期返回 null，由调用方决定不提醒。
 */
/** @param {any} dateStr */
export function daysUntil(dateStr, from = new Date()) {
  const raw = String(dateStr || '').trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (!m || !(from instanceof Date) || Number.isNaN(from.getTime())) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const target = new Date(year, month - 1, day)
  if (target.getFullYear() !== year || target.getMonth() !== month - 1 || target.getDate() !== day) return null
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  return Math.round((target.getTime() - base.getTime()) / 86400000)
}

/**
 * 学期元信息：标签 + 当前第几周 + 本周日期范围。
 *
 * 档案抽屉里"个人课表"上那行小字用它。原来那段是**在这里又写了一遍周次算法**
 * （`Math.floor((new Date() - new Date(开学日)) / 86400000 / 7) + 1`），
 * 与 `weekOfDate` 不是一个实现，差在时区偏移上：跨周边界的那几个小时里，
 * 课表页说「第 2 周」而档案里还写着「第 1 周」。另外它用 `Math.max(1, …)`
 * 把"还没开学"伪装成第 1 周 —— 这里如实返回 null，调用方不显示周次。
 *
 * @param {Object} settings store.settings（读 semesterLabel / semesterStart）
 * @param {string} [dateStr] 默认今天
 */
export function semesterWeekInfo(settings, dateStr = today()) {
  const s = /** @type {any} */ (settings || {})
  const week = weekOfDate(dateStr, s.semesterStart)
  return { label: s.semesterLabel || '', week, range: week ? weekRangeOf(dateStr) : null }
}

/**
 * 判断是否逾期
 */
/** @param {any} date */
export function isOverdue(date) {
  if (!date) return false
  return new Date(date) < new Date(today())
}

/**
 * 获取本月的起止日期
 */
export function thisMonth() {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const start = new Date(year, month, 1)
  const end = new Date(year, month + 1, 0)
  return {
    start: toDateStr(start),
    end: toDateStr(end)
  }
}

/**
 * 生成唯一 ID
 */
export function uid(prefix = '') {
  // 用密码学随机源（评审 0.7）。原来取的是「毫秒 + 4 位 base36」（36^4 ≈ 168 万），
  // 同毫秒批量建记录时会碰撞：一次导入 1000 条，按生日问题约有四分之一概率至少
  // 撞一对。id 是 useCrud 的 findIndex 与各处去重键，撞了就是「改这条动了那条」。
  const id = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  return prefix ? prefix + '_' + id : id
}

/**
 * 学期划分（按日期自动推断，覆盖 2024 秋 ~ 2027 春）。
 * 各学期以校历大致区间定义（秋季 8 月底/9 月初开学、春季 2 月中下旬开学）。
 * 按学年：第一学期（秋季学期）/ 第二学期（春季学期）。
 */
export const TERM_RULES = [
  { term: '2024-2025学年第一学期', start: '2024-08-26', end: '2025-02-15' },
  { term: '2024-2025学年第二学期', start: '2025-02-16', end: '2025-08-24' },
  { term: '2025-2026学年第一学期', start: '2025-08-25', end: '2026-02-22' },
  { term: '2025-2026学年第二学期', start: '2026-02-23', end: '2026-08-30' },
  { term: '2026-2027学年第一学期', start: '2026-08-31', end: '2027-02-14' },
  { term: '2026-2027学年第二学期', start: '2027-02-15', end: '2027-08-29' }
]

export const TERM_OPTIONS = TERM_RULES.map(r => r.term)

/**
 * 根据日期推断所属学期（YYYY-MM-DD → 「2025-2026学年第一学期」）。
 * @param {string} dateStr
 * @returns {string} 未匹配返回 ''
 */
export function termOfDate(dateStr) {
  if (!dateStr) return ''
  const d = String(dateStr).slice(0, 10)
  for (const r of TERM_RULES) {
    if (d >= r.start && d <= r.end) return r.term
  }
  return ''
}
