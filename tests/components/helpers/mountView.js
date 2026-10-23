/**
 * 挂载整个应用的测试助手（深度测试基建）。
 *
 * 为什么需要它：仓库里 33 个视图 + 57 个组件，原先只有 3 个组件测试。
 * 而"把视图挂起来"远不是 `mount(Comp)` 一句话 —— 真应用在 main.js 里注册了一堆东西：
 * Element Plus、**全部 293 个图标**（域名菜单用 `<component :is="item.icon">` 按字符串取）、
 * `v-activate` 指令（键盘可达性）、router、pinia。
 * 少注册一样，挂载就会报"Failed to resolve component" —— 那是**测试替身缺东西**，
 * 不是应用有 bug。这一层把这些注册收在一处，免得每个用例各踩一遍。
 */
import ElementPlus from 'element-plus'
import * as ElementPlusIcons from '@element-plus/icons-vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createPinia } from 'pinia'
import fs from 'node:fs'
import path from 'node:path'
import { vActivate } from '../../../src/renderer/src/utils/a11y'

/**
 * 视图测试用的 appStore 替身。
 *
 * **集合的初值从真 store 的声明里抽**（`const X = ref(初始化)`）：手工列集合必然漏，
 * 而"替身缺东西"会被误报成应用 bug（第一版漏了 feedItems / zongce / workSummaries…，
 * 表现是 `(store.feedItems || []) is not iterable`）。
 * 未知键当**方法**（返回 undefined）：集合是有限的、列得全，方法散在各 store 里列不全。
 *
 * 用法（`vi.mock` 会被提升，所以必须写在测试文件里）：
 *     const state = makeStoreState({ students: [...] })
 *     vi.mock('.../stores/appStore.js', () => ({ useAppStore: () => state }))
 *
 * 路径用 `process.cwd()` 而不是 `import.meta.url`：vitest 的 jsdom 环境下
 * `fileURLToPath(new URL('.', import.meta.url))` 会抛「The URL must be of scheme file」，
 * 而这个助手正是被 jsdom 测试文件加载的（踩过一次）。
 */
export function makeStoreState (overrides = {}) {
  const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
  // T2-B5：业务集合 ref 已迁到 slices/records.js，两处一起解析。
  const src = read('src/renderer/src/stores/appStore.js') + '\n' +
    read('src/renderer/src/stores/slices/records.js') + '\n' +
    read('src/renderer/src/stores/slices/system.js')
  const base = { studentByName: () => null }
  const pick = (init) => {
    const t = String(init).trim()
    if (t === '[]') return []
    if (t === '{}') return {}
    if (t === 'true') return true
    if (t === 'false') return false
    if (t === '0') return 0
    if (t.startsWith("'")) return ''
    if (t.startsWith('[') || t.startsWith('{')) return []   // 带初值的数组/对象，空着即可
    return null
  }
  // 两种写法都认：`const x = ref([])`（appStore）与 `x: ref([])`（slices/records.js）。
  for (const m of src.matchAll(/(?:const (\w+) = ref\(([^)]*)\)|(\w+): ref\(([^)]*)\))/g)) {
    const name = m[1] || m[3]
    base[name] = pick(m[2] != null ? m[2] : m[4])
  }
  Object.assign(base, overrides)
  return new Proxy(base, {
    get (t, k) { return k in t ? t[k] : () => undefined },
    set (t, k, v) { t[k] = v; return true }
  })
}

/** 与 main.js 一致的全局注册（少一样就会出现假的"组件解析失败"告警） */
export function appGlobal (opts = {}) {
  return {
    // pinia 也要装：视图里还有些模块级 store（不走 appStore 那条替身）会 getActivePinia()
    plugins: [ElementPlus, createPinia(), opts.router || makeRouter()],
    directives: { activate: vActivate },
    components: { ...ElementPlusIcons }
  }
}

/** 一个够用的内存路由：视图多用 useRoute()/useRouter()，没有它会直接抛 */
export function makeRouter () {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/:pathMatch(.*)*', component: { template: '<div />' } }
    ]
  })
}

/**
 * 补上 jsdom 缺的两样：**canvas** 与**尺寸**。
 *
 * 为什么必须有：首页（Home）和几处概览用 ECharts 画图，jsdom 里既没有
 * `getContext`、元素的 clientWidth/Height 又恒为 0，于是 ECharts 会吐：
 *   · `[ECharts] Can't get DOM width or height`
 *   · `Not implemented: HTMLCanvasElement's getContext() method`
 * 那是**环境**不是应用（真机是 Electron/Chromium，两样都有）—— 不过滤掉的话，
 * 这条扫描会随"图表初始化赶在哪一帧"**间歇性变红**（实测 2/3 概率）。
 * 这里给出最小实现，让图表组件能走完自己的逻辑，而不是把环境问题记成应用的账。
 */
export function installCanvasStub () {
  const noop = () => undefined
  const ctx = new Proxy({}, {
    get (t, k) {
      if (k === 'canvas') return { width: 800, height: 600 }
      if (k === 'measureText') return () => ({ width: 10 })
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return () => ({ addColorStop: noop })
      }
      return noop
    }
  })
  if (typeof HTMLCanvasElement !== 'undefined') {
    HTMLCanvasElement.prototype.getContext = () => ctx
    HTMLCanvasElement.prototype.toDataURL = () => ''
  }
  const size = (w, h) => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => w })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => h })
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => w })
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => h })
    HTMLElement.prototype.getBoundingClientRect = () => ({
      width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0, toJSON: () => ({})
    })
  }
  size(800, 600)
  window.requestAnimationFrame = window.requestAnimationFrame || ((cb) => setTimeout(() => cb(Date.now()), 0))
}

/** 浏览器/测试里没有主进程桥。给一个"什么方法都有、都返回空对象"的替身，
 *  既能暴露"没判空就直接调"的地方，又不至于因为缺方法而假失败。 */
/**
 * 主进程桥的替身：**深到可以无限往下点**，而且调用结果既能当数组用、又能取属性。
 *
 * 为什么不能只给一层空对象：真实 bridge 是"命名空间"式的
 * （`electronAPI.hardware.scan()`、`electronAPI.models.onProgress(cb)`），
 * 而且返回值被各种姿势消费：有的 `for (const x of r)`、有的 `r.ok`、
 * 订阅那类还要求返回一个**退订函数**。第一版只返回 `{}`，于是
 * `hardware.scan()` 直接"不是函数"、ModelPanel 的 mounted 钩子当场抛 —— 
 * 那是替身不够真，不是应用有 bug。
 *
 * 约定：
 *   · `on` 开头的方法当**订阅** → 返回退订函数（与 ebridge 的用法一致）；
 *   · 其余调用 → 返回"空数组 + 任意属性都取得到"的 Proxy（可迭代、可 `.filter`、可 `.ok`）。
 */
export function installElectronApi () {
  const calls = []
  const result = () => new Proxy([], {
    get (t, k) {
      if (k === 'then') return undefined
      if (k in t) return t[k]
      return () => undefined
    }
  })
  const makeNs = (path) => new Proxy(function () {}, {
    get (t, k) {
      if (k === 'then') return undefined
      if (k === 'toString') return () => path
      return makeNs(path + '.' + String(k))
    },
    apply (t, self, args) {
      const name = path.split('.').pop() || ''
      calls.push(path.replace(/^\./, ''))
      // 订阅式（onXxx）：给一个退订函数 —— onBeforeUnmount 里会被调用
      if (/^on[A-Z]/.test(name)) return () => undefined
      // 设置页会把这两个结果直接绑定到文本属性；继续返回“万能数组”会让
      // Vue 把它当成对象 / 函数塞进 description，产生与真实桥无关的 prop 警告。
      if (path === '.app.userDataPath') return ''
      if (path === '.app.storageInfo') return { ok: false, error: '测试环境未提供目录统计' }
      return result()
    }
  })
  window.electronAPI = makeNs('')
  return calls
}
