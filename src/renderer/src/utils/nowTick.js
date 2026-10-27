/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 全局"现在"（J3）—— 时间型 computed 的响应依赖来源。
 *
 * 背景：greeting / todayDateStr / 逾期判定 / 预警里的"已 N 天"都以 `new Date()`
 * 直算，而**无响应依赖的 computed 只求值一次就被缓存**。桌面端常年挂托盘过夜，
 * 于是出现"日期停在昨天、预警不刷新、快照停在最后一次打开"——
 * 用户实测的"主页面数据不是实时的"正来自这里。
 *
 * 两个粒度：
 *   · nowMinute：每分钟刷新（问候语、以分钟为精度都够用的场景）；
 *   · today：只在**跨天**时变值（逾期 / 超期未谈 / 趋势快照这类"按天"的结论）。
 * 另外在 window focus / visibilitychange 时补一次刷新 —— 电脑睡一觉醒来的那一刻，
 * 界面不必等下一个整分钟。
 *
 * 启动/停止由 App.vue 一处负责（startNowTick/stopNowTick），组件之间不各自开表。
 */
import { ref } from 'vue'
import { toDateStr } from './dates'

export const nowMinute = ref(Date.now())
export const today = ref(toDateStr())

/** @type {ReturnType<typeof setInterval> | null} */
let timer = null
/** @type {(() => void) | null} */
let offFocus = null
/** @type {(() => void) | null} */
let offVisibility = null

function refresh() {
  const ms = Date.now()
  nowMinute.value = ms
  const d = toDateStr(new Date(ms))
  if (d !== today.value) today.value = d
}

export function startNowTick(intervalMs = 60_000) {
  if (timer) return
  refresh()
  timer = setInterval(refresh, intervalMs)
  // 浏览器里 setInterval 返回数字；node（测试）里是 Timeout，顺手 unref 不碍事
  if (typeof timer.unref === 'function') timer.unref()
  if (typeof window !== 'undefined' && window.addEventListener) {
    offFocus = () => window.removeEventListener('focus', refresh)
    window.addEventListener('focus', refresh)
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    offVisibility = () => document.removeEventListener('visibilitychange', refresh)
    document.addEventListener('visibilitychange', refresh)
  }
}

export function stopNowTick() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  if (offFocus) { offFocus(); offFocus = null }
  if (offVisibility) { offVisibility(); offVisibility = null }
}

/**
 * 依赖标记：在 computed 里调一次，把"时间在走"注册成响应依赖。
 *
 * 注意**判定本身仍用实时时间**（`new Date()` / `Date.now()`），不读这里的值 ——
 * 两条语义各自成立：
 *   · 生产：tick 变化 → computed 重算 → 重算时读到的是最新实时日期；
 *   · 测试：`vi.setSystemTime(...)` 冻结时间 → 实时读取就返回冻结值
 *     （旧代码读的也是实时时间，这批用例的语义保持不变）。
 * 若改成"读 tick 的值来判定"，测试里没启动 tick 时会读到模块加载时刻的旧值。
 */
export function tickDependency() {
  // 读两个 ref 即注册依赖：nowMinute 每分钟、today 跨天
  return [nowMinute.value, today.value].length
}
