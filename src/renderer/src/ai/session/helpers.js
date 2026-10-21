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
/**
 * 压缩一条回答正文为上下文摘要：取前 120 字、压成一行。
 * @param {any} msg
 * @returns {string}
 */
export function summarizeAnswer(msg) {
  // authority 优先；text/lines 是历史的写法，留着只为读得懂旧数据，不是活路径
  let text = String(msg?.authority || msg?.text || '')
  if (!text && Array.isArray(msg?.lines)) text = msg.lines.join('')
  text = text.replace(/\s+/g, ' ').trim()
  return text.length > 120 ? text.slice(0, 120) + '…' : text
}

/**
 * 组装发给模型的近三轮对话历史：问/答成对，最多 6 行。
 * @param {any[]} messages
 * @returns {string[]}
 */
export function buildTurnHistory(messages) {
  const list = Array.isArray(messages) ? messages : []
  const turnLines = []
  for (let i = list.length - 2; i >= 0; i -= 1) {
    const m = list[i]
    if (m?.role === 'user') {
      turnLines.unshift('问：' + String(m.content || ''))
    } else if (m?.role === 'assistant' || m?.role === 'model') {
      turnLines.unshift('答：' + summarizeAnswer(m))
    }
    if (turnLines.length >= 6) break
  }
  return turnLines
}
