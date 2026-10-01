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
export function toDateStr(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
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
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

/**
 * 相对某个月偏移若干月的 YYYY-MM（offset 为负表示往前）。
 * @param {number} offset
 * @param {Date} [from=new Date()]
 * @returns {string} YYYY-MM
 */
export function shiftMonth(offset, from = new Date()) {
  return toMonthStr(new Date(from.getFullYear(), from.getMonth() + offset, 1))
}

/**
 * 获取当前时间字符串 HH:mm
 */
export function now() {
  return new Date().toTimeString().slice(0, 5)
}

/**
 * 格式化日期
 * @param {string|Date} date
 * @param {string} format - 'date' | 'datetime' | 'time' | 'relative'
 */
export function formatDate(date, format = 'date') {
  if (!date) return '—'
  const d = new Date(date)
  if (isNaN(d.getTime())) return '—'

  switch (format) {
    case 'date':
      return d.toLocaleDateString('zh-CN')
    case 'datetime':
      return d.toLocaleString('zh-CN')
    case 'time':
      return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    case 'relative':
      return relativeTime(d)
    default:
      return d.toLocaleDateString('zh-CN')
  }
}

/**
 * 相对时间
 */
export function relativeTime(date) {
  const now = Date.now()
  const diff = now - new Date(date).getTime()
  const seconds = Math.floor(diff / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (seconds < 60) return '刚刚'
  if (minutes < 60) return `${minutes}分钟前`
  if (hours < 24) return `${hours}小时前`
  if (days < 7) return `${days}天前`
  if (days < 30) return `${Math.floor(days / 7)}周前`
  if (days < 365) return `${Math.floor(days / 30)}个月前`
  return `${Math.floor(days / 365)}年前`
}

/**
 * 计算两个日期之间的天数差
 */
export function daysBetween(date1, date2) {
  const d1 = new Date(date1)
  const d2 = new Date(date2)
  const diff = Math.abs(d2.getTime() - d1.getTime())
  return Math.floor(diff / (1000 * 60 * 60 * 24))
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
 * 判断是否逾期
 */
export function isOverdue(date) {
  if (!date) return false
  return new Date(date) < new Date(today())
}

/**
 * 获取本周的起止日期
 */
export function thisWeek() {
  const now = new Date()
  const day = now.getDay() || 7
  const start = new Date(now)
  start.setDate(now.getDate() - day + 1)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  return {
    start: toDateStr(start),
    end: toDateStr(end)
  }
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
  const ts = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 6)
  return prefix ? `${prefix}_${ts}${rand}` : `${ts}${rand}`
}