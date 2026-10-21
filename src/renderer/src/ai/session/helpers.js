/**
 * AI 会话的纯浏览器小工具（T2-B1 第一刀）。
 * 不依赖 Vue/store，便于单独测试。
 */
// @ts-check

/**
 * 复制。用 execCommand 兜底：navigator.clipboard 在非安全上下文里是 undefined，
 * 而这一页在生产里可能是 file:// 载入的 —— 不兜底就是“点了没反应”。
 */
/**
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch (_) { /* 落到下面的兜底 */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch (_) {
    return false
  }
}

export function getTimeStr() {
  return new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}
