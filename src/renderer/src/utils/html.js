/**
 * HTML 工具
 */

/**
 * 转义 HTML 特殊字符
 */
export function escapeHtml(str) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  return String(str).replace(/[&<>"']/g, c => map[c])
}

/**
 * 从 HTML 提取纯文本
 */
export function htmlToText(html) {
  const div = document.createElement('div')
  div.innerHTML = html
  return div.textContent || div.innerText || ''
}

/**
 * 生成带高亮的搜索结果
 */
export function highlightMatch(text, query) {
  if (!query) return escapeHtml(text)
  const escaped = escapeHtml(text)
  const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
  return escaped.replace(regex, '<mark>$1</mark>')
}