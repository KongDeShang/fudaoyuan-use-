/**
 * 启动闪屏控制
 */

/**
 * 隐藏启动闪屏
 */
export function hideSplash() {
  const splash = document.querySelector('.splash-screen')
  if (splash) {
    splash.style.opacity = '0'
    splash.style.transition = 'opacity 0.3s ease'
    setTimeout(() => splash.remove(), 300)
  }
}

/**
 * 显示加载状态
 */
export function showLoading(message = '加载中...') {
  const el = document.getElementById('app')
  if (el) {
    el.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;height:100vh;background:#0a0b14;color:#8BA3FF;font-family:system-ui">
        <div style="text-align:center">
          <div style="font-size:48px;margin-bottom:16px">📚</div>
          <div style="font-size:18px;font-weight:600">教育工作台</div>
          <div style="font-size:13px;color:#666;margin-top:8px">${message}</div>
        </div>
      </div>
    `
  }
}