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

/** 共享的深浅状态（只读语义：改它不会改界面，要改界面请走 applyPref） */
export function useDarkState() {
  return darkRef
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
  html.classList.toggle('dark', isDark)
  localStorage.setItem(PREF_KEY, pref)
  syncDark()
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
      syncDark()
      onChange?.(e.matches)
    }
  }
  mq.addEventListener('change', handler)
  return () => mq.removeEventListener('change', handler)
}
