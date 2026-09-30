/**
 * 日期工具函数
 */

/**
 * 获取今天的日期字符串 YYYY-MM-DD
 */
export function today() {
  return new Date().toISOString().slice(0, 10)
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
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10)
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
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10)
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