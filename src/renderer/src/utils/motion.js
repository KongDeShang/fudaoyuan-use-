/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 动效工具
 *
 * 原来这里还有 useEnter / tweenNumber / fadeIn / slideUp 四个入场与滚动动画
 * （从矿山智工搬过来的），全项目没有调用点 —— 数字滚动是 AnimatedNumber.vue
 * 自己实现的（它只用本文件的 prefersReducedMotion），页面入场走的是 CSS 类。
 * 四个函数各带一套 rAF 时序，留着会让人以为改页面动效该从这里入手。
 */

/**
 * 检测用户是否偏好减少动效
 *
 * 非浏览器环境（node 测试、SSR）一律返回 true：没有 matchMedia 就没有动效，
 * 返回 false 会让调用方走进需要真实 DOM 的分支。
 */
export function prefersReducedMotion() {
  if (typeof window === 'undefined') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
