/**
 * 动效工具
 * 参考矿山智工 motion.js
 */

/**
 * 检测用户是否偏好减少动效
 */
export function prefersReducedMotion() {
  if (typeof window === 'undefined') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * 入场动画（等待 2 帧后执行）
 * @param {HTMLElement} el
 * @param {number} delayMs - 延迟毫秒数
 */
export function useEnter(el, delayMs = 0) {
  if (prefersReducedMotion()) return
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        el.style.opacity = '1'
        el.style.transform = 'translateY(0)'
      }, delayMs)
    })
  })
}

/**
 * 数字滚动动画
 * @param {HTMLElement} el - 目标元素
 * @param {number} from - 起始值
 * @param {number} to - 目标值
 * @param {number} duration - 动画时长（毫秒）
 */
export function tweenNumber(el, from, to, duration = 600) {
  if (prefersReducedMotion() || !el) {
    if (el) el.textContent = Math.round(to)
    return
  }

  const start = performance.now()
  const diff = to - from

  function frame(now) {
    const elapsed = now - start
    const progress = Math.min(elapsed / duration, 1)
    // easeOutCubic
    const eased = 1 - Math.pow(1 - progress, 3)
    const current = Math.round(from + diff * eased)
    el.textContent = current.toLocaleString('zh-CN')
    if (progress < 1) requestAnimationFrame(frame)
  }

  requestAnimationFrame(frame)
}

/**
 * 淡入动画
 */
export function fadeIn(el, duration = 200) {
  if (prefersReducedMotion()) return
  el.style.opacity = '0'
  el.style.transition = `opacity ${duration}ms ease`
  requestAnimationFrame(() => {
    el.style.opacity = '1'
  })
}

/**
 * 滑入动画
 */
export function slideUp(el, duration = 200) {
  if (prefersReducedMotion()) return
  el.style.opacity = '0'
  el.style.transform = 'translateY(8px)'
  el.style.transition = `opacity ${duration}ms ease, transform ${duration}ms ease`
  requestAnimationFrame(() => {
    el.style.opacity = '1'
    el.style.transform = 'translateY(0)'
  })
}