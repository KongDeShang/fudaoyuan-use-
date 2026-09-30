/**
 * 首屏主题初始化（在 Vue 挂载前执行，避免闪烁）
 * 从 localStorage 读取用户偏好，立即应用到 <html>
 */
;(function() {
  try {
    // 主题偏好：light / dark / system
    const pref = localStorage.getItem('edu-workbench:theme-pref') || 'light'
    // 颜色偏好：glass / sapphire / coral / mint / classic / pure
    const color = localStorage.getItem('edu-workbench:theme-color') || 'coral'

    const html = document.documentElement

    // 深浅模式
    let isDark = pref === 'dark'
    if (pref === 'system') {
      isDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    }
    html.classList.toggle('dark', isDark)

    // 颜色主题
    html.setAttribute('data-theme', color)
  } catch (_) {
    // 静默失败，不影响启动
  }
})()