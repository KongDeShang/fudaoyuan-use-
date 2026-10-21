import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { isVNode } from 'vue'

/**
 * 渲染层那个"问一句"的门面（批次八 · 8A）。
 *
 * 这里验的是**三条出口一一对应**那件事：
 *   「只这一次」→ 开关保持关闭 + grantOnce 一次
 *   「打开并继续」→ 开关真的被打开
 *   「取消」→ 什么都不做
 *
 * 会出错的地方是把后两条弄反（内联按钮走的 'close'，而 EP 的取消也走
 * 'cancel' —— 只要 showClose/closeOnClickModal/closeOnPressEscape 有一处
 * 没关掉，'close' 就有了第二个来路），所以这里把每条出口都钉住。
 *
 * 另一半是**弹窗正文的形状**：交给 EP 的 `message` 必须是 VNode，不能是
 * `(h) => h(...)` 渲染函数（EP 收到函数会拿一组动作句柄去调它，见
 * src/renderer/src/utils/netAccess.js 里 netGuardMessage 的注释）。
 * 这条错只在运行时现形，而当初那个 mock 又把 element-plus 整个换了 ——
 * 两边一起漏，于是打包产物上「下载」点了毫无反应。所以这里既钉
 * **真的跑一遍 ensureNet 时交出去的那个参数**，也钉**纯函数本身**。
 */

// vi.mock 的工厂会被提升到 import 之前，所以共享状态只能用 vi.hoisted 造。
const h = vi.hoisted(() => ({
  choice: { value: 'confirm' },
  confirmCalls: 0,
  closeCalls: 0,
  /** EP 收到的那个 message 参数：形状对不对，全靠它 */
  message: { value: null }
}))

vi.mock('element-plus', () => ({
  ElMessageBox: {
    confirm: vi.fn(async (message) => {
      h.confirmCalls++
      h.message.value = message
      if (h.choice.value !== 'confirm') throw h.choice.value
      return 'confirm'
    }),
    // 内联按钮调的就是它 —— 模拟"用户点了那颗按钮"
    close: vi.fn(() => { h.closeCalls++; h.choice.value = 'close' })
  }
}))

/** 一份最少能用的假 electronAPI */
function fakeApi(state = { enabled: false, persisted: true }) {
  const calls = []
  return {
    calls,
    isElectron: true,
    net: {
      getState: async () => { calls.push('getState'); return { ok: true, state } },
      setEnabled: async (v) => {
        calls.push(`setEnabled:${v}`)
        state = { ...state, enabled: v === true }
        return { ok: true, enabled: v === true, persisted: true, state }
      },
      grantOnce: async (k) => { calls.push(`grantOnce:${k}`); return { ok: true, kind: k, state } },
      onChanged: (cb) => { calls.push('onChanged'); return () => calls.push('off') }
    }
  }
}

/** 每个用例都重新加载模块（它读 isElectron() 是在模块作用域求值的） */
async function load(api) {
  vi.resetModules()
  globalThis.window = api === null ? {} : { electronAPI: api }
  return await import('../../src/renderer/src/utils/netAccess.js')
}

beforeEach(() => {
  h.choice.value = 'confirm'; h.confirmCalls = 0; h.closeCalls = 0; h.message.value = null
})
afterEach(() => { delete globalThis.window })

describe('默认值与非 Electron 环境', () => {
  it('桌面端：还没问到主进程之前是「关着」（唯一不能出错的方向）', async () => {
    const m = await load(fakeApi())
    expect(m.netEnabled()).toBe(false)
  })

  it('不是 Electron（web 预览）：报「开着」—— 那边本来就没有任何闸门', async () => {
    const m = await load(null)
    expect(m.netEnabled()).toBe(true)
    // 而且不弹窗、直接放行
    await expect(m.ensureNet('model')).resolves.toBe(true)
    expect(h.confirmCalls).toBe(0)
  })

  it('refreshNetState 把主进程那份状态取回来', async () => {
    const api = fakeApi({ enabled: true, persisted: true })
    const m = await load(api)
    await m.refreshNetState()
    expect(m.netEnabled()).toBe(true)
    expect(api.calls).toContain('getState')
  })

  it('问不到主进程时**不改**本地状态（既不假装开着、也不假装关着）', async () => {
    const api = fakeApi()
    api.net.getState = async () => { throw new Error('IPC 挂了') }
    const m = await load(api)
    await m.refreshNetState()
    expect(m.netEnabled()).toBe(false)
  })
})

describe('ensureNet 的三条出口', () => {
  it('已经开着 → 直接放行，不弹窗', async () => {
    const api = fakeApi({ enabled: true, persisted: true })
    const m = await load(api)
    // 真实调用顺序：App.vue 挂载时先 refreshNetState，用户点按钮时才 ensureNet
    await m.refreshNetState()
    await expect(m.ensureNet('model')).resolves.toBe(true)
    expect(h.confirmCalls).toBe(0)
    expect(api.calls.some((c) => c.startsWith('grantOnce'))).toBe(false)
  })

  it('「只这一次」→ 放行 + grantOnce，而且**开关保持关闭**、不落盘', async () => {
    h.choice.value = 'confirm'
    const api = fakeApi({ enabled: false, persisted: true })
    const m = await load(api)
    await expect(m.ensureNet('model')).resolves.toBe(true)
    expect(api.calls).toContain('grantOnce:model')
    expect(api.calls.some((c) => c.startsWith('setEnabled'))).toBe(false)
    expect(m.netEnabled()).toBe(false)
  })

  it('「打开并继续」→ 开关真的被打开', async () => {
    h.choice.value = 'close'
    const api = fakeApi({ enabled: false, persisted: true })
    const m = await load(api)
    await expect(m.ensureNet('feed')).resolves.toBe(true)
    expect(api.calls).toContain('setEnabled:true')
    expect(api.calls.some((c) => c.startsWith('grantOnce'))).toBe(false)
    expect(m.netEnabled()).toBe(true)
  })

  it('「取消」→ 什么都不做，界面也不会以为已经放行', async () => {
    h.choice.value = 'cancel'
    const api = fakeApi({ enabled: false, persisted: true })
    const m = await load(api)
    await expect(m.ensureNet('update')).resolves.toBe(false)
    expect(api.calls.filter((c) => c.startsWith('grantOnce') || c.startsWith('setEnabled'))).toEqual([])
    expect(m.netEnabled()).toBe(false)
  })

  it('kind 原样传给主进程（写错一个字母 = 那条路永远被拒）', async () => {
    h.choice.value = 'confirm'
    const api = fakeApi()
    const m = await load(api)
    for (const k of ['model', 'update', 'feed', 'link', 'mailto', 'feedback']) {
      await m.ensureNet(k)
    }
    for (const k of ['model', 'update', 'feed', 'link', 'mailto', 'feedback']) {
      expect(api.calls, k).toContain(`grantOnce:${k}`)
    }
  })
})

describe('弹窗正文的形状：必须交 VNode，不能交渲染函数', () => {
  it('真的跑一遍 ensureNet 时，EP 收到的 message 是 VNode（函数会让三颗按钮一个都不出现）', async () => {
    h.choice.value = 'confirm'
    const m = await load(fakeApi())
    await m.ensureNet('model')
    expect(h.message.value, '没走到弹窗').not.toBeNull()
    // 这一条是 EP 自己的判据：它 `isVNode(props.message)` 才走对的那条路，
    // 是**函数**就走 `props.message({confirm, cancel, close})` —— 我们的 h 会变成那个句柄对象
    expect(typeof h.message.value).not.toBe('function')
    expect(isVNode(h.message.value)).toBe(true)
  })

  it('netGuardMessage：正文那句话 + 「打开并继续（一直开着）」那颗按钮，点了就回调', async () => {
    const m = await load(fakeApi())
    const text = m.netKindText('feed')
    let clicked = 0
    const vnode = m.netGuardMessage(text, () => { clicked++ })
    expect(isVNode(vnode)).toBe(true)
    expect(vnode.props.class).toBe('net-guard')

    const [body, btn] = vnode.children
    expect(body.props.class).toBe('net-guard__body')
    expect(body.children).toBe(text.body)
    expect(btn.type).toBe('button')
    expect(btn.props.class).toBe('net-guard__always')
    expect(btn.children).toBe('打开并继续（一直开着）')
    // 按钮必须真的挂着回调：挂到别处（比如忘传 onAlways）就成了一个点了没反应的框
    btn.props.onClick()
    expect(clicked).toBe(1)
  })

  it('源码里不许再把函数当 message 交出去（这次踩的就是它，长的完全正常）', () => {
    const src = readFileSync(new URL('../../src/renderer/src/utils/netAccess.js', import.meta.url), 'utf8')
    expect(src).toMatch(/ElMessageBox\.confirm\(\s*\n?\s*netGuardMessage\(/)
    expect(src).not.toMatch(/ElMessageBox\.confirm\(\s*\(?\s*\w*\s*\)?\s*=>/)
  })
})

describe('文案', () => {
  it('六种动作都有话说，且都不是兜底那条', async () => {
    const m = await load(fakeApi())
    const texts = ['model', 'update', 'feed', 'link', 'mailto', 'feedback'].map((k) => m.netKindText(k))
    for (const t of texts) {
      expect(t.body.length).toBeGreaterThan(10)
      expect(t.title).toContain('外部网络')
    }
    // 六条各不相同（复制粘贴漏改一个字，六条会一样长一样的内容）
    expect(new Set(texts.map((t) => t.body)).size).toBe(6)
  })

  it('都不含阿拉伯数字（全仓的兜底话术都守着这条）', async () => {
    const m = await load(fakeApi())
    for (const k of ['model', 'update', 'feed', 'link', 'mailto', 'feedback']) {
      expect(m.netKindText(k).body, k).not.toMatch(/\d/)
    }
  })

  it('unknown kind 兜到 link 那条（不返回 undefined 让界面炸）', async () => {
    const m = await load(fakeApi())
    expect(m.netKindText('telemetry')).toEqual(m.netKindText('link'))
    expect(m.netKindText(undefined)).toEqual(m.netKindText('link'))
  })

  it('mailto 那条要交代"取消后内容还在"（用户此刻正站在反馈窗口前面）', async () => {
    const m = await load(fakeApi())
    expect(m.netKindText('mailto').body).toContain('还留在反馈窗口里')
  })
})

describe('订阅与写盘', () => {
  it('startNetWatch 订的是 onChanged，并原样交回退订函数', async () => {
    const api = fakeApi()
    const m = await load(api)
    const off = m.startNetWatch()
    expect(api.calls).toContain('onChanged')
    expect(typeof off).toBe('function')
    off()
    expect(api.calls).toContain('off')
  })

  it('setNetEnabled 打开后再读是开着；写不进磁盘时如实记下来', async () => {
    const api = fakeApi()
    api.net.setEnabled = async (v) => {
      api.calls.push(`setEnabled:${v}`)
      return { ok: true, enabled: true, persisted: false, state: { enabled: true, persisted: false } }
    }
    const m = await load(api)
    await m.setNetEnabled(true)
    expect(m.netEnabled()).toBe(true)
    // 界面要能说"重启后会回到关闭"
    expect(m.netState().persisted).toBe(false)
  })
})
