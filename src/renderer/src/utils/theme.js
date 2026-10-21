/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 深浅模式
 *
 * 只有 浅色 / 深色 / 跟随系统 三态，读写 <html> 上的 .dark 类。
 * 配色**不再是可切换维度**（具体配色写在 styles/tokens.css 的 :root 与 :root.dark）。
 * 首屏防闪的同款逻辑在 public/theme-init.js，改这里记得同步那边。
 */
import { ref } from 'vue'

const PREF_KEY = 'edu-workbench:theme-pref'

/**
 * 当前是不是深色 —— **全应用共享的那一个**。
 *
 * 以前顶栏自己存了一份 `ref(读 .dark 类)`，而设置页换主题走的是另一条路
 * （直接调 `applyPref`）。共用的 localStorage 让两边在**重新加载之后**一致，
 * 但当场是不同步的：在设置页切成深色，顶栏的太阳/月亮图标不会变；更要紧的是
 * 顶栏那个按钮的可访问名（C3 给它加了 `aria-label="外观：浅色模式"`）会一直
 * 说着错的模式 —— 对读屏用户来说，这是"界面在陈述错误的事实"。
 *
 * 初始化直接读 `<html>` 上的类：`public/theme-init.js` 在包加载之前就把首屏的
 * 类打好了，这里读到的一定是屏幕上真实的那个状态。
 */
const darkRef = ref(document.documentElement.classList.contains('dark'))

/** 每次改动 `.dark` 类之后都要走一遍，否则共享状态会和界面脱节 */
function syncDark() {
  darkRef.value = document.documentElement.classList.contains('dark')
}

/**
 * 共享的深浅状态（只读语义：改它不会改界面，要改界面请走 applyPref）
 */
export function useDarkState() {
  return darkRef
}

/**
 * 「浅色 / 深色 / 跟随系统」**当前选中的是哪一项** —— 也是全应用共享的那一个。
 *
 * ⚠️ 这个 ref 是审计 U1 补的。设置页原先自己 `const themePref = ref(readMirror())`，
 * 只在 setup 时读一次 localStorage：
 *   · 停在设置页，用顶栏的太阳/月亮换主题 → 设置页那三个按钮**仍高亮旧模式**；
 *   · 此时再点一下那个（已经不对的）旧选项，会把主题**切回去** ——
 *     用户以为自己只是"确认一下当前是什么"。
 * 共用的 localStorage 让两边在**重新加载之后**一致，当场不一致才是最难受的地方。
 * 现在两边读同一个 ref：谁改都立刻反映到对方。
 */
const prefRef = ref(readMirror())

export function useThemePref() {
  return prefRef
}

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
  withSwitchTransition(html)
  html.classList.toggle('dark', isDark)
  localStorage.setItem(PREF_KEY, pref)
  // 共享的"选中项"同步（U1）：设置页的三选一与顶栏的下拉都读它
  prefRef.value = pref
  syncDark()
}

/**
 * C4（2.3.4）：切换瞬间给 <html> 挂 theme-switching 类，350ms 后摘掉。
 * 配套 CSS 在 styles/tokens.css —— 只在窗口期内过渡颜色三件套。
 * 常驻全局 transition 的代价是所有 hover/选中都变 0.2s 动画，界面发"肉"。
 * clearTimeout 挂在函数属性上：连续切两次（浅→深→浅）时第一次的定时器
 * 不能把第二次的过渡提前摘掉。
 */
/** 当前挂着过渡类的定时器（模块级，而不是函数属性 —— @ts-check 认后者不存在） */
/** @type {any} */
let switchTimer = null

/** @param {any} html */
function withSwitchTransition(html) {
  html.classList.add('theme-switching')
  clearTimeout(switchTimer)
  switchTimer = setTimeout(() => html.classList.remove('theme-switching'), 350)
}

/**
 * 监听系统主题变化（跟随系统模式下自动切换）
 * @param {(isDark: boolean) => void} [onChange] 生效时回调，供组件同步本地状态
 * @returns {() => void} 取消监听
 */
export function watchSystem(onChange) {
  if (!window.matchMedia) return () => {}
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const handler = (/** @type {any} */ e) => {
    const pref = localStorage.getItem(PREF_KEY)
    if (pref === 'system') {
      withSwitchTransition(document.documentElement)
      document.documentElement.classList.toggle('dark', e.matches)
      syncDark()
      onChange?.(e.matches)
    }
  }
  mq.addEventListener('change', handler)
  return () => mq.removeEventListener('change', handler)
}
