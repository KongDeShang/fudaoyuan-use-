/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 首屏深浅模式初始化（在 Vue 挂载前执行，避免闪烁）
 * 从 localStorage 读取偏好，立即把 .dark 打到 <html> 上。
 * 配色不在这里设置 —— 它由 styles/tokens.css 固定，没有可切换维度。
 */
;(function() {
  try {
    // 偏好：light / dark / system
    const pref = localStorage.getItem('edu-workbench:theme-pref') || 'light'

    let isDark = pref === 'dark'
    if (pref === 'system') {
      isDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    }
    document.documentElement.classList.toggle('dark', isDark)
  } catch (_) {
    // 静默失败，不影响启动
  }
})()
