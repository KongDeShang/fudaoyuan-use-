/**
 * 错误边界工具
 */

/**
 * 全局错误处理初始化
 */
export function initErrorBoundary(app) {
  // Vue 错误
  app.config.errorHandler = (err, instance, info) => {
    console.error('[Vue Error]', err, info)
    // 可以发送到日志系统
  }

  // 未捕获的 Promise 错误
  window.addEventListener('unhandledrejection', (event) => {
    console.error('[Unhandled Rejection]', event.reason)
    event.preventDefault()
  })

  // 未捕获的 JS 错误
  window.addEventListener('error', (event) => {
    console.error('[Global Error]', event.error)
  })
}