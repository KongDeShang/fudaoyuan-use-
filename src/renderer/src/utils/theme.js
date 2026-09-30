/**
 * 主题系统
 * 融合辅导员平台 theme.js + 矿山智工 theme.js
 */

const PREF_KEY = 'edu-workbench:theme-pref'
const COLOR_KEY = 'edu-workbench:theme-color'

/**
 * 主题偏好元数据键（用于备份同步）
 */
export const THEME_PREF_META_KEY = 'theme-pref'
export const THEME_COLOR_META_KEY = 'theme-color'

/**
 * 读取 localStorage 中的主题偏好镜像
 */
export function readMirror() {
  return localStorage.getItem(PREF_KEY) || 'light'
}

export function readColorMirror() {
  return localStorage.getItem(COLOR_KEY) || 'coral'
}

/**
 * 应用主题偏好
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
 * 应用颜色主题
 * @param {string} color - 'glass' | 'sapphire' | 'coral' | 'mint' | 'classic' | 'pure'
 */
export function applyColor(color) {
  document.documentElement.setAttribute('data-theme', color)
  localStorage.setItem(COLOR_KEY, color)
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

/**
 * 获取当前颜色主题
 */
export function getColorTheme() {
  return document.documentElement.getAttribute('data-theme') || 'coral'
}