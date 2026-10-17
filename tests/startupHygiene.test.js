import { describe, it, expect, vi, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

/**
 * 启动与前端卫生（缺陷清单第 9 条）里那几条"不会报错、只会让人困惑"的：
 *
 *   · 单实例锁 —— 没有它，两个实例同时写同一个库，后写的把先写的整库盖掉；
 *   · dev server 端口 —— 默认行为是"5173 被占就换一个口"，而主进程加载的是
 *     写死的 5173，于是加载进来的可能是**别人的应用**；
 *   · `AnimatedNumber` 的 rAF 不取消、按需面板与外壳重复监听快捷键 ——
 *     都是越积越多、且只在特定时机看得出来（数字乱跳 / 快捷键时灵时不灵）；
 *   · `registerDomain` 重复 id 静默丢弃 —— 菜单少一项、路由 404，控制台一个字没有。
 *
 * 分两层：能拿假件驱动的就驱动（单实例锁、域注册），拿不到的做**源码守卫**，
 * 并写清守的是哪一句、为什么那一句是判据。
 */

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------
// 单实例锁
// ---------------------------------------------------------------------------

const { createSingleInstanceGuard } = await import('../src/main/singleInstance.js')

/** 够用的假 app：只实现 guard 用到的三样 */
function fakeApp({ lock = true } = {}) {
  const listeners = new Map()
  return {
    quits: 0,
    quit() { this.quits++ },
    requestSingleInstanceLock: () => lock,
    on(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, [])
      listeners.get(ev).push(fn)
    },
    fire(ev) { (listeners.get(ev) || []).forEach(f => f()) },
    has(ev) { return listeners.has(ev) }
  }
}

/** 假窗口：记下每个动作，用来判"叫到前面"的顺序对不对 */
function fakeWindow({ destroyed = false, minimized = false } = {}) {
  const calls = []
  return {
    calls,
    isDestroyed: () => destroyed,
    isMinimized: () => minimized,
    restore() { calls.push('restore') },
    show() { calls.push('show') },
    focus() { calls.push('focus') }
  }
}

describe('单实例锁', () => {
  it('拿不到锁 → 立刻 quit，且不注册 second-instance（那份进程什么都不该做）', () => {
    const app = fakeApp({ lock: false })
    const { gotLock } = createSingleInstanceGuard({ app, getWindow: () => fakeWindow() })
    expect(gotLock).toBe(false)
    expect(app.quits).toBe(1)
    expect(app.has('second-instance')).toBe(false)
  })

  it('拿到锁 → 不退出，并挂上 second-instance', () => {
    const app = fakeApp({ lock: true })
    const { gotLock } = createSingleInstanceGuard({ app, getWindow: () => fakeWindow() })
    expect(gotLock).toBe(true)
    expect(app.quits).toBe(0)
    expect(app.has('second-instance')).toBe(true)
  })

  it('第二次双击图标 → 把已有窗口还原、显示、置顶', () => {
    const app = fakeApp()
    const win = fakeWindow({ minimized: true })
    createSingleInstanceGuard({ app, getWindow: () => win })
    app.fire('second-instance')
    // 最小化时必须先 restore：只 show() 一个最小化的窗口不会把它还原回来
    expect(win.calls).toEqual(['restore', 'show', 'focus'])
  })

  it('窗口还没建出来 / 已经被关掉 → 什么也不做（不是抛错）', () => {
    const app = fakeApp()
    let win = null
    createSingleInstanceGuard({ app, getWindow: () => win })
    expect(() => app.fire('second-instance')).not.toThrow()

    win = fakeWindow({ destroyed: true })
    expect(() => app.fire('second-instance')).not.toThrow()
    expect(win.calls).toEqual([])
  })

  it('**接线**：index.js 真的用了它，而且未拿到锁时那一段（IPC / 窗口 / 崩溃兜底）不注册', () => {
    const idx = read('src/main/index.js')
    expect(idx).toContain('createSingleInstanceGuard')
    // 判据是"守卫的返回值被用来分支"，光 require 进来不用等于没接
    expect(idx).toMatch(/if\s*\(!isPrimaryInstance\)/)
    // 单实例判断必须在 whenReady 之前 —— 放在里面就晚了，窗口已经建出来了
    expect(idx.indexOf('createSingleInstanceGuard')).toBeLessThan(idx.indexOf('app.whenReady'))
  })
})

// ---------------------------------------------------------------------------
// dev server 端口
// ---------------------------------------------------------------------------

describe('dev server 端口：绑不上就退出，不许换一个口', () => {
  it('vite 的 port 与主进程加载的 DEV_ORIGIN 是同一个端口，且 strictPort 打开', async () => {
    const cfg = (await import('../vite.config.mjs')).default
    const { DEV_ORIGIN } = await import('../src/main/trust.js')
    expect(cfg.server.strictPort, 'Vite 默认会换端口，而主进程加载的是写死的那一个').toBe(true)
    expect(new URL(DEV_ORIGIN).port).toBe(String(cfg.server.port))
    expect(new URL(DEV_ORIGIN).hostname).toBe('localhost')
  })

  it('主进程里没有第二份开发地址字面量（CSP / loadURL / 可信来源必须同一个）', () => {
    const idx = read('src/main/index.js')
    expect(idx).not.toMatch(/localhost:5173/)
    expect(idx).toContain('DEV_ORIGIN')
  })

  it('electron:dev 等的是同一个地址（否则 vite 起在别的口上时它会一直等到超时）', () => {
    const pkg = JSON.parse(read('package.json'))
    const dev = pkg.scripts['electron:dev'] || ''
    expect(dev).toContain('http://localhost:5173')
  })
})

// ---------------------------------------------------------------------------
// 前端卫生：两条源码守卫
// ---------------------------------------------------------------------------

describe('取消与清理（守的是"有没有那一句"，不是写法）', () => {
  it('AnimatedNumber 会取消上一段 rAF，并在卸载时收干净', () => {
    const src = read('src/renderer/src/components/data-display/AnimatedNumber.vue')
    // 判据：句柄留着（不是 requestAnimationFrame(frame) 裸调用）且被 cancel
    expect(src).toMatch(/cancelAnimationFrame\(/)
    expect(src).toContain('onUnmounted')
    expect(src).toMatch(/onUnmounted\(stop\)/)
    // 每帧都要把新句柄写回变量，否则取消的是上一帧、循环仍在跑
    expect(src).toMatch(/rafId\s*=\s*progress\s*<\s*1\s*\?/)
  })

  it('Ctrl+K 监听归常驻 App 外壳，按需挂载的 CommandPalette 不再自挂 window', () => {
    const app = read('src/renderer/src/App.vue')
    const src = read('src/renderer/src/components/CommandPalette.vue')

    // 外壳整程只挂一次、卸载时摘掉；面板未加载时快捷键也必须能触发加载。
    expect(app).toContain("window.addEventListener('keydown', onGlobalKeydown)")
    expect(app).toContain('toggleCommandPalette()')
    expect(app).toContain('v-if="commandPaletteMounted"')

    // 面板按需挂载后若再监听，首次挂载的同一次 Ctrl+K 会和外壳各处理一次。
    expect(src).not.toContain("window.addEventListener('keydown'")
    expect(src).not.toContain('onMounted(() => window.addEventListener')
    // 模块顶层裸挂是不允许的：setup 之外挂 = 没人摘得掉
    expect(src).not.toMatch(/^window\.addEventListener/m)
  })
})

// ---------------------------------------------------------------------------
// 域注册：行为（不是源码守卫）
// ---------------------------------------------------------------------------

describe('registerDomain 重复 id', () => {
  it('丢弃后注册的那一个，但要在控制台报出 id 与名称', async () => {
    vi.resetModules()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { registerDomain, getDomains } = await import('../src/renderer/src/domains/registry.js')

    registerDomain({ id: 'dup', label: '第一个', group: 'a' })
    registerDomain({ id: 'dup', label: '第二个', group: 'a' })

    expect(getDomains().filter(d => d.id === 'dup')).toHaveLength(1)
    expect(getDomains().find(d => d.id === 'dup').label).toBe('第一个')
    // 判据：不报的话，菜单里少一项而控制台什么都没有，只能人肉比对 id
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain('dup')
    expect(warn.mock.calls[0][0]).toContain('第二个')
  })
})
