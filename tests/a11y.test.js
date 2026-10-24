import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join, relative } from 'node:path'
import { vActivate } from '../src/renderer/src/utils/a11y.js'

/**
 * 键盘可达性（第 5 批）。
 *
 * 分两层：
 *   1. `v-activate` 指令本身的行为（node 环境下用假元素替身，不需要 DOM）；
 *   2. **源码守卫**：全项目每个 `<div @click>` 卡片都挂了 `v-activate`
 *      —— 这条守卫是那一批五十多处改动的验收标准，也是防止将来新写的卡片
 *      又一次"键盘够不着"的唯一机制。没有它，这次的改动会随着时间慢慢漏光。
 */

// ---------- 假元素替身（node 环境没有 DOM，够用即可） ----------

function el(tagName = 'DIV', attrs = {}) {
  const map = new Map(Object.entries(attrs))
  const listeners = []
  const node = {
    tagName,
    attrs: map,
    clicks: 0,
    hasAttribute: (n) => map.has(n),
    getAttribute: (n) => (map.has(n) ? map.get(n) : null),
    setAttribute: (n, v) => map.set(n, v),
    removeAttribute: (n) => map.delete(n),
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    removeEventListener: (type, fn) => {
      const i = listeners.findIndex(l => l.type === type && l.fn === fn)
      if (i >= 0) listeners.splice(i, 1)
    },
    click() { node.clicks += 1 },
    get listeners() { return listeners },
    keydowns: () => listeners.filter(l => l.type === 'keydown').map(l => l.fn)
  }
  return node
}

/** 模拟一次按键：target 默认是元素自身 */
function press(node, key, target) {
  const ev = { key, target: target || node, currentTarget: node, defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
  for (const fn of node.keydowns()) fn(ev)
  return ev
}

const mount = (node, value) => vActivate.mounted(node, { value })

describe('v-activate：把 Enter/Space 变成一次真的 click', () => {
  it('挂载后补 tabindex 与 role，并监听 keydown', () => {
    const n = el('DIV')
    mount(n)
    expect(n.getAttribute('tabindex')).toBe('0')
    expect(n.getAttribute('role')).toBe('button')
    expect(n.keydowns()).toHaveLength(1)
  })

  it('Enter 与 Space 各触发一次点击，其它键放过', () => {
    const n = el('DIV')
    mount(n)
    press(n, 'Enter')
    press(n, ' ')
    press(n, 'a')
    press(n, 'Tab')
    press(n, 'Escape')
    expect(n.clicks).toBe(2)
  })

  it('Space 与 Enter 都要 preventDefault（Space 不拦会滚页面）', () => {
    const n = el('DIV')
    mount(n)
    expect(press(n, ' ').defaultPrevented).toBe(true)
    expect(press(n, 'Enter').defaultPrevented).toBe(true)
  })

  it('作者写过的 role / tabindex 不覆盖', () => {
    const n = el('DIV', { role: 'link', tabindex: '-1' })
    mount(n)
    expect(n.getAttribute('role')).toBe('link')
    expect(n.getAttribute('tabindex')).toBe('-1')
  })

  it('卸载时只收回自己加的属性', () => {
    const a = el('DIV')
    mount(a)
    vActivate.unmounted(a)
    expect(a.hasAttribute('tabindex')).toBe(false)
    expect(a.hasAttribute('role')).toBe(false)
    expect(a.keydowns()).toHaveLength(0)

    const b = el('DIV', { role: 'link' })
    mount(b)
    vActivate.unmounted(b)
    expect(b.getAttribute('role')).toBe('link')      // 作者的属性留下
    expect(b.hasAttribute('tabindex')).toBe(false)   // 自己加的收回
  })

  it('<a> 的默认 role 是 link 而不是 button', () => {
    const n = el('A')
    mount(n)
    expect(n.getAttribute('role')).toBe('link')
  })

  it('嵌在卡片里的输入：按键落在子元素上时不动外层卡片', () => {
    const card = el('DIV')
    mount(card)
    const inner = el('INPUT')
    press(card, 'Enter', inner)
    expect(card.clicks).toBe(0)
    // 落在卡片自身（或它的非交互后代上，target 由浏览器给出）才响应
    press(card, 'Enter', card)
    expect(card.clicks).toBe(1)
  })

  it('aria-disabled 与 pointer-events:none 的卡片，键盘也不响应', () => {
    const n = el('DIV', { 'aria-disabled': 'true' })
    mount(n)
    press(n, 'Enter')
    expect(n.clicks).toBe(0)

    const m = el('DIV')
    mount(m)
    const orig = globalThis.getComputedStyle
    globalThis.getComputedStyle = () => ({ pointerEvents: 'none' })
    try {
      press(m, 'Enter')
      expect(m.clicks).toBe(0)
    } finally {
      globalThis.getComputedStyle = orig
    }
  })

  it('指令值给假值时不可键盘激活（也不进 tab 序列）', () => {
    const n = el('DIV')
    mount(n, false)
    expect(n.keydowns()).toHaveLength(0)
    expect(n.hasAttribute('tabindex')).toBe(false)
  })

  it('指令值由假变真会补上，由真变假会收回', () => {
    const n = el('DIV')
    mount(n, false)
    vActivate.updated(n, { value: true })
    expect(n.getAttribute('tabindex')).toBe('0')
    press(n, 'Enter')
    expect(n.clicks).toBe(1)
    vActivate.updated(n, { value: false })
    expect(n.keydowns()).toHaveLength(0)
    expect(n.hasAttribute('tabindex')).toBe(false)
    press(n, 'Enter')
    expect(n.clicks).toBe(1)
  })
})

// ---------- 源码守卫 ----------

const HERE = dirname(fileURLToPath(import.meta.url))
const RENDERER_SRC = resolve(HERE, '../src/renderer/src')
const VUE_FILES = []
;(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name)
    if (e.isDirectory()) walk(p)
    else if (e.name.endsWith('.vue')) VUE_FILES.push(p)
  }
})(RENDERER_SRC)

// 这些元素点上去自带键盘支持：原生控件，以及内部渲染成 <button>/<input>/<a> 的 EP 组件
const EP_OK = /^el-(button|checkbox|radio|switch|link|dropdown|menu-item|sub-menu|option|select|upload|collapse-item|tab|backtop|slider|rate|transfer|pagination|date-picker|time-picker|time-select|input-number|autocomplete|cascader|input|form-item|tabs|steps|card)$/
const NATIVE_OK = new Set(['button', 'input', 'textarea', 'select'])
/**
 * 纯冒泡阻断容器：`@click.stop` **不带值**（如 `<div class="ops" @click.stop>`），
 * 里面放的是真按钮，容器自己不吃点击 —— 不需要键盘入口。
 * 必须与 `@click.stop="fn"` 区分：后者是"动作 + 顺带阻断冒泡"，是**要**键盘支持的
 * （Dorm 的宿舍长姓名、Students 的卡片角落按钮都是这种）。
 */
const STOP_ONLY = /@click\.stop(?=[\s/>])/
/**
 * 窄屏导航遮罩：aria-hidden 的纯装饰点击层，不进 tab 序列 —— 它的键盘路径是 Esc
 * （见 App.vue 的 onGlobalKeydown），不该要求 v-activate，否则遮罩会混进 Tab 顺序。
 */
const NAV_MASK = /mobile-nav-mask/

/**
 * 逐个找出"带 @click 的标签"，返回 { file, line, tag, tagText }。
 * 手写而不是用 vue 编译器：这里只需要标签名与标签文本，编译器要跑整个 SFC。
 */
function clickableTags(file) {
  const all = readFileSync(file, 'utf8').split(/\r?\n/)
  let cut = all.findIndex(l => /^\s*<script/.test(l))
  if (cut < 0) cut = all.length
  const lines = all.slice(0, cut)
  const found = []
  lines.forEach((line, i) => {
    if (!/@click/.test(line)) return
    let start = i
    while (start > 0 && !/<[a-zA-Z]/.test(lines[start])) start--
    let end = i
    while (end < lines.length && !/\/?>/.test(lines[end])) end++
    const tagText = lines.slice(start, Math.min(end + 1, lines.length)).join('\n')
    const at = tagText.indexOf('@click')
    const tags = [...tagText.matchAll(/<([a-zA-Z][\w-]*)/g)]
      .filter(m => m.index < at)
      .map(m => m[1].toLowerCase())
    found.push({ file: relative(RENDERER_SRC, file).replace(/\\/g, '/'), line: i + 1, tag: tags[tags.length - 1] || '', tagText })
  })
  return found
}

const ALL_CLICKABLE = VUE_FILES.flatMap(clickableTags)

describe('源码守卫：可点击的非按钮元素都挂了 v-activate', () => {
  it('守卫本身没有退化成空跑（扫到的元素足够多，否则下面的断言恒真）', () => {
    expect(ALL_CLICKABLE.length).toBeGreaterThan(200)
  })

  it('没有一个 `<div @click>` / `<span @click>` 落在 tab 序列之外', () => {
    const misses = []
    for (const c of ALL_CLICKABLE) {
      // 注释里提到 @click 的（如 Students.vue 那段解释）不是真绑定
      const text = c.tagText.replace(/<!--[\s\S]*?-->/g, ' ')
      if (!text.includes('@click')) continue
      if (EP_OK.test(c.tag) || NATIVE_OK.has(c.tag)) continue
      if (c.tag === 'a' && /href=/.test(text)) continue
      if (STOP_ONLY.test(text)) continue
      if (NAV_MASK.test(text)) continue
      const ok = /v-activate/.test(text)
        // 兼容 AppSidebar 那种手写三元组（role + tabindex + @keydown）
        || (/role=/.test(text) && /tabindex/.test(text) && /@keydown=/.test(text))
      if (!ok) misses.push(`${c.file}:${c.line} <${c.tag}> ${text.trim().split('\n').pop().trim().slice(0, 90)}`)
    }
    expect(misses).toEqual([])
  })

  it('共享启动层确实全局注册了 v-activate（漏注册 = 所有 v-activate 静默失效）', () => {
    const bootstrap = readFileSync(join(RENDERER_SRC, 'app/bootstrap.js'), 'utf8')
    expect(bootstrap).toMatch(/app\.directive\(\s*'activate'/)
  })
})
