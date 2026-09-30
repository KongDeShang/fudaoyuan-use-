/**
 * 浏览器通知工具
 * 参考辅导员平台 notify.js
 */

/**
 * 请求通知权限
 */
export async function requestPermission() {
  if (!('Notification' in window)) return false
  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied') return false
  const result = await Notification.requestPermission()
  return result === 'granted'
}

/**
 * 发送桌面通知
 * @param {string} title - 通知标题
 * @param {Object} options - 通知选项
 */
export function sendNotification(title, options = {}) {
  if (!('Notification' in window)) return
  if (Notification.permission !== 'granted') return

  try {
    new Notification(title, {
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      ...options
    })
  } catch (_) {
    // 静默失败
  }
}

/**
 * 检查是否支持通知
 */
export function canNotify() {
  return 'Notification' in window && Notification.permission === 'granted'
}