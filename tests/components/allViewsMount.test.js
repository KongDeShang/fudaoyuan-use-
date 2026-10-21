// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, makeRouter, installElectronApi, installCanvasStub } from './helpers/mountView.js'

/**
 * 全视图挂载扫描（深度测试）。
 *
 * 仓库里有 33 个视图 + 57 个组件，而组件测试原先只有 3 个 —— 绝大多数界面逻辑
 * 从没在自动化里跑过，只有人手点开才第一次执行。这一层专门盯"一挂就炸"：
 * setup 读了不存在的字段、模板访问了 undefined、Vue 的渲染期告警、以及空态（新装用户）。
 *
 * ⚠️ 全局注册（Element Plus / 293 个图标 / v-activate / router）走 helpers/mountView.js ——
 * 少注册一样就会报"组件解析失败"，那是**替身缺东西**而不是应用有 bug。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/**
 * store 替身的默认值**从真 store 的声明里抽**（`const X = ref(初始化)`）。
 *
 * 手工列集合必然漏：第一版漏了 feedItems / feedSources / zongce / node / workSummaries 五个，
 * 表现是 `(store.feedItems || []) is not iterable` —— 又是替身缺东西被当成应用 bug。
 * 从源码抽之后，store 新增一个集合，这里自动跟上。
 */
function storeDefaults () {
  // T2-B5：业务集合 ref 已迁到 slices/records.js，两处一起解析。
  // 直接写死 src 路径，静态守卫才能识别这是源码读取测试（不能靠 read() 间接藏起来）。
  const src = fs.readFileSync(path.join(ROOT, 'src/renderer/src/stores/appStore.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(ROOT, 'src/renderer/src/stores/slices/records.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(ROOT, 'src/renderer/src/stores/slices/system.js'), 'utf8')
  const out = { studentByName: () => null }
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
    out[name] = pick(m[2] != null ? m[2] : m[4])
  }
  return out
}
const base = storeDefaults()
/**
 * 替身**反过来**写：集合显式列成空数组，其余一律当"方法"（返回空）。
 *
 * 一开始是反过来的（未知键当空集合），结果 `store.genderOf(name)` 报"不是函数" ——
 * 而真 store 里它就在（appStore.js:874）。替身缺方法会被误报成应用 bug，
 * 所以把默认值给"函数"：集合是有限的、能列全，方法散落在各 store 里列不全。
 */
const storeState = new Proxy(base, {
  get (t, k) {
    if (k in t) return t[k]
    return () => undefined
  },
  set (t, k, v) { t[k] = v; return true }
})
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => storeState }))
installElectronApi()
installCanvasStub()

const router = makeRouter()
const modules = import.meta.glob('../../src/renderer/src/views/*.vue')
const files = Object.keys(modules).sort()
const names = files.map(p => p.split('/').pop().replace('.vue', ''))

const problems = []
let current = ''
afterEach(() => { vi.restoreAllMocks() })

async function mountView (file) {
  // 全部参数都要（Vue 的告警是"通用一句 + 真正的异常在第二个参数里"，只看 a[0] 等于没看）
  const fmt = (a) => a.map(x => (x && x.stack ? x.stack.split('\n').slice(0, 3).join(' | ') : String(x))).join(' ').slice(0, 260)
  const warn = vi.spyOn(console, 'warn').mockImplementation((...a) => { problems.push(current + ' [warn] ' + fmt(a)) })
  const error = vi.spyOn(console, 'error').mockImplementation((...a) => { problems.push(current + ' [error] ' + fmt(a)) })
  let w = null
  try {
    await router.push('/')
    await router.isReady()
    const mod = await modules[file]()
    const g = appGlobal()
    // Vue 默认只往 console 里写一句"Unhandled error during execution of mounted hook"，
    // 真正的异常被吞成 [object Object]。挂一个 errorHandler 直接拿异常本身。
    g.config = {
      errorHandler: (err) => {
        problems.push(current + ' [hook] ' + String((err && err.stack) || (err && err.message) || err).split('\n').slice(0, 3).join(' | ').slice(0, 260))
      }
    }
    w = mount(mod.default, { global: g, attachTo: document.body })
    await new Promise(r => setTimeout(r, 0))
    await w.vm.$nextTick()
  } catch (e) {
    problems.push(current + ' [throw] ' + String((e && e.message) || e).slice(0, 200))
  } finally {
    warn.mockRestore(); error.mockRestore()
    if (w) { try { w.unmount() } catch (_) {} }
  }
}

describe('全部视图都能挂起来（空库 = 新装用户）', () => {
  // 显式宽时限：视图里有的很重（Ai 要拖进整套对话面板），全量并行跑到这条时机器是满的 ——
  // 默认 5 秒会**偶发超时**。门禁不能抖，宁给宽一点。
  it.each(names)('%s', { timeout: 30000 }, async (name) => {
    current = name
    await mountView(files.find(p => p.endsWith('/' + name + '.vue')))
    const mine = problems.filter(p => p.startsWith(name + ' '))
    if (mine.length) console.log('\n【' + name + '】\n  ' + mine.slice(0, 10).join('\n  '))
    expect(mine).toEqual([])
  })
})

// ── 满库那一遍：同一个扫描，换一份有数据的 store ──
// 空库能翻出"没判空"，满库能翻出"拿字段当一定存在"（渲染行时尤其容易）。
// 两份数据都跑，才叫"深度测试"。
import { makeStore } from '../fixtures/aiStore.js'

describe('全部视图都能挂起来（满库）', () => {
  it.each(names)('%s', { timeout: 30000 }, async (name) => {
    Object.assign(base, storeDefaults(), makeStore())
    current = name + '(满库)'
    await mountView(files.find(p => p.endsWith('/' + name + '.vue')))
    const mine = problems.filter(p => p.startsWith(current + ' '))
    if (mine.length) console.log('\n【' + current + '】\n  ' + mine.slice(0, 10).join('\n  '))
    expect(mine).toEqual([])
  })
})
