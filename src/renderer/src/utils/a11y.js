/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 键盘可达性：指令 `v-activate`（第 5 批）。
 *
 * 全项目的列表卡片、班级卡、时间轴条目、分组标题大多是 `<div @click>`：
 * 鼠标能用，**键盘完全够不着** —— 它们不在 tab 序列里，Tab 只会在搜索框、筛选器
 * 和真正的按钮之间跳。对只用键盘的老师来说，这些卡片等于不存在。
 *
 * 为什么做成指令，而不是在每个 `<div @click>` 旁边再抄一遍
 * `role` / `tabindex` / `@keydown`（AppSidebar 原先就是这么写的）：
 *   · 一个卡片要写四个属性，50 多处抄下来必然有漏、有抄错；
 *   · 更关键的是**动作会分裂**：`@click="open(g)"` 与 `@keydown` 里再写一遍
 *     `open(g)`，日后改动只改一处，键鼠两条路就走到了不同的分支上。
 *
 * 所以这里只做一件事：把 Enter/Space 转换成一次**真的 click 事件**，
 * 于是原有的 `@click` 表达式原样执行 —— 修饰符（`.stop`）、祖先的冒泡处理、
 * 事件对象，全都和鼠标点击一致。键鼠共用一个处理函数，不存在漂移。
 *
 * 用法：
 *   <div class="card" v-activate @click="open(g)">            // 无条件可点
 *   <div class="card" v-activate="item.onClick" @click="item.onClick?.()">
 *                                                             // 传假值时自动退出 tab 序列
 * `role` / `tabindex` 只在元素**没有**时才补：作者写了就尊重作者的
 * （导航项要 `role="link"`，不是 `button`）。
 */
const RECORDS = new WeakMap()

/** 键盘激活键：Enter 与 Space（现代浏览器只发 ' '，不发遗留的 'Spacebar'） */
const ACTIVATE_KEYS = new Set(['Enter', ' '])

/** @param {any} e */
function onKeydown(e) {
  const el = e.currentTarget
  // 只认落在元素**自身**上的按键。可点卡片里嵌着输入框/下拉/按钮时，
  // 在输入框里按 Enter 是"提交这一格"，不该顺带触发外层整卡的动作。
  if (e.target !== el) return
  if (!ACTIVATE_KEYS.has(e.key)) return
  if (el.getAttribute('aria-disabled') === 'true') return
  /**
   * 与鼠标保持一致：样式上 `pointer-events: none` 的卡片，真鼠标点不动，
   * 键盘也不该点得动，否则键盘反而成了"绕过禁用"的后门。
   * jsdom/node 环境下没有 getComputedStyle，跳过这层检查。
   */
  if (typeof getComputedStyle === 'function') {
    try {
      if (getComputedStyle(el).pointerEvents === 'none') return
    } catch (_) { /* 取样式失败就不拦，宁可多响应一次 */ }
  }
  // Space 不拦会滚页面（浏览器默认行为），Enter 在表单里可能触发提交
  e.preventDefault()
  el.click()
}

/** @param {any} el */
function enable(el) {
  const rec = RECORDS.get(el) || {}
  if (!rec.on) {
    if (!el.hasAttribute('tabindex')) {
      el.setAttribute('tabindex', '0')
      rec.addedTabindex = true
    }
    if (!el.hasAttribute('role')) {
      el.setAttribute('role', el.tagName === 'A' ? 'link' : 'button')
      rec.addedRole = true
    }
    el.addEventListener('keydown', onKeydown)
    rec.on = true
    RECORDS.set(el, rec)
  }
}

/** @param {any} el */
function disable(el) {
  const rec = RECORDS.get(el)
  if (!rec || !rec.on) return
  el.removeEventListener('keydown', onKeydown)
  // 只收回自己加的属性：作者显式写的 role/tabindex 不归我们管
  if (rec.addedTabindex) el.removeAttribute('tabindex')
  if (rec.addedRole) el.removeAttribute('role')
  rec.on = false
  rec.addedTabindex = false
  rec.addedRole = false
}

/** 指令值语义：不写、或给真值 = 可键盘激活；给假值 = 不进 tab 序列 */
export const vActivate = {
  mounted(/** @type {any} */ el, /** @type {any} */ binding) {
    if (binding.value === undefined || binding.value) enable(el)
  },
  updated(/** @type {any} */ el, /** @type {any} */ binding) {
    if (binding.value === undefined || binding.value) enable(el)
    else disable(el)
  },
  unmounted(/** @type {any} */ el) {
    disable(el)
  }
}
