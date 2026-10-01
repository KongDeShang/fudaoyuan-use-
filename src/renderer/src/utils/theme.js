/**
 * 深浅模式
 *
 * 只有 浅色 / 深色 / 跟随系统 三态，读写 <html> 上的 .dark 类。
 * 配色**不再是可切换维度**（具体配色写在 styles/tokens.css 的 :root 与 :root.dark）。
 * 首屏防闪的同款逻辑在 public/theme-init.js，改这里记得同步那边。
 */

const PREF_KEY = 'edu-workbench:theme-pref'

/**
 * 读取 localStorage 中的偏好镜像
 * 设置页用它回显当前选中项，别处不需要
 */
export function readMirror() {
  return localStorage.getItem(PREF_KEY) || 'light'
}

/**
 * 应用深浅偏好
 * @param {string} pref - 'light' | 'dark' | 'system'
 */
export function applyPref(pref) {
  const html = document.documentElement
  let isDark = pref === 'dark'
  if (pref === 'system') {
    isDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  }
  html.classList.toggle('dark', isDark)
  localStorage.setItem(PREF_KEY, pref)
}

/**
 * 监听系统主题变化（跟随系统模式下自动切换）
 * @param {(isDark: boolean) => void} [onChange] 生效时回调，供组件同步本地状态
 * @returns {() => void} 取消监听
 */
export function watchSystem(onChange) {
  if (!window.matchMedia) return () => {}
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const handler = (e) => {
    const pref = localStorage.getItem(PREF_KEY)
    if (pref === 'system') {
      document.documentElement.classList.toggle('dark', e.matches)
      onChange?.(e.matches)
    }
  }
  mq.addEventListener('change', handler)
  return () => mq.removeEventListener('change', handler)
}

/**
 * 获取当前是否深色模式
 */
export function isDarkMode() {
  return document.documentElement.classList.contains('dark')
}
