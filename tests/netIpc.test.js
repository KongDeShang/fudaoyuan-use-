import { describe, it, expect, vi, beforeEach } from 'vitest'
import { registerNetIpc } from '../src/main/netIpc.js'

/**
 * 网络开关的 IPC 接线。
 *
 * 与 tests/updateIpc.test.js 同一个来由：那个文件抓到的真 bug 是
 * `if (!win || win.isDestroyed || win.isDestroyed()) return` —— `win.isDestroyed`
 * 是函数对象、永远为真，于是**一次也没推送成功过**，而两边各自看着都正常。
 * 这里把同一条判据再钉一遍，因为开关比更新更依赖推送：外链那一路是主进程
 * 自己弹的原生对话框，渲染层不经手，只能靠 `net:changed` 知道状态变了。
 *
 * 另外两条是这个功能特有的：
 *   · 载荷归一（`'model'` 与 `{kind:'model'}` 都得认），否则界面传对象、
 *     实现收字符串，表现是"弹窗放行了但请求还是被拒"；
 *   · `onEnabledChange` 只在**真的打开**时触发（启动更新检查靠它补跑）。
 */

function collector() {
  const handlers = new Map()
  const sent = []
  const ipcMain = { handle: (ch, fn) => handlers.set(ch, fn) }
  const assertTrusted = vi.fn()
  const event = { senderFrame: { url: 'file:///app/index.html' } }
  const win = {
    destroyed: false,
    isDestroyed() { return this.destroyed },
    webContents: { send: (ch, payload) => sent.push({ ch, payload }) }
  }
  return { handlers, sent, ipcMain, assertTrusted, event, win, call: (ch, ...a) => handlers.get(ch)(event, ...a) }
}

/** 真的 guard 比假的更有价值：这里验的就是它的状态真的跟着动 */
function fakeGuard() {
  const pending = new Set()
  let enabled = false
  return {
    isEnabled: () => enabled,
    setEnabled: vi.fn((v) => { enabled = v === true; if (!enabled) pending.clear(); return { ok: true, enabled, persisted: true } }),
    grantOnce: vi.fn((k) => { pending.add(k); return { ok: true, kind: k, expiresAt: 1 } }),
    consumeOnce: () => '',
    refuseIfOff: () => null,
    getState: () => ({ enabled, ttlMs: 60000, pending: [...pending] })
  }
}

let ctx
beforeEach(() => { ctx = collector() })

function setup(guard = fakeGuard(), extra = {}) {
  const { push } = registerNetIpc({
    ipcMain: ctx.ipcMain,
    assertTrusted: ctx.assertTrusted,
    guard,
    getWindow: () => ctx.win,
    ...extra
  })
  return { guard, push }
}

describe('注册的通道', () => {
  it('三个一问一答的通道都在（preload 会调的每一个）', () => {
    setup()
    expect([...ctx.handlers.keys()].sort()).toEqual(['net:getState', 'net:grantOnce', 'net:setEnabled'])
  })

  it('每个通道都过一遍来源校验', async () => {
    setup()
    for (const [ch, fn] of ctx.handlers) {
      await fn(ctx.event, 'model')
      expect(ctx.assertTrusted, ch).toHaveBeenCalled()
    }
  })

  it('每个返回值都带 ok 和 state（界面一次刷新到位）', async () => {
    setup()
    for (const ch of ctx.handlers.keys()) {
      const r = await ctx.call(ch, 'model')
      expect(r, ch).toHaveProperty('ok')
      expect(r.state, ch).toHaveProperty('enabled')
      expect(r.state, ch).toHaveProperty('pending')
    }
  })
})

describe('载荷归一（契约漂移的兜底）', () => {
  it('setEnabled 认 true / {enabled:true} / "on"', async () => {
    for (const payload of [true, { enabled: true }, 'on']) {
      const { guard } = setup()
      const r = await ctx.call('net:setEnabled', payload)
      expect(r.enabled, JSON.stringify(payload)).toBe(true)
      expect(guard.isEnabled()).toBe(true)
    }
  })

  it('setEnabled 不认的东西一律当"关"（绝不因为收到怪东西就打开）', async () => {
    for (const payload of [false, undefined, null, '', 'off', {}, { enabled: 'yes' }]) {
      const { guard } = setup()
      const r = await ctx.call('net:setEnabled', payload)
      expect(r.enabled, JSON.stringify(payload)).toBe(false)
      expect(guard.isEnabled(), JSON.stringify(payload)).toBe(false)
    }
  })

  it('grantOnce 认 "model" 与 {kind:"model"}', async () => {
    for (const payload of ['model', { kind: 'model' }]) {
      const { guard } = setup()
      const r = await ctx.call('net:grantOnce', payload)
      expect(r.ok, JSON.stringify(payload)).toBe(true)
      expect(guard.grantOnce).toHaveBeenCalledWith('model')
    }
  })

  it('grantOnce 收到空载荷 → 把空串交给 guard（由 guard 去拒）', async () => {
    const { guard } = setup()
    await ctx.call('net:grantOnce', undefined)
    expect(guard.grantOnce).toHaveBeenCalledWith('')
  })
})

describe('状态推送', () => {
  it('改开关 → 真的 send 出去，而且是 guard 给的那份快照', async () => {
    const { guard } = setup()
    await ctx.call('net:setEnabled', true)
    expect(ctx.sent).toHaveLength(1)
    expect(ctx.sent[0].ch).toBe('net:changed')
    expect(ctx.sent[0].payload.enabled).toBe(true)
    expect(ctx.sent[0].payload).toEqual(guard.getState())
  })

  it('isDestroyed 是**函数**这件事不该被当成"窗口没了"', () => {
    const { push } = setup()
    expect(typeof ctx.win.isDestroyed).toBe('function')
    push()
    expect(ctx.sent).toHaveLength(1)
  })

  it('窗口已销毁 → 安静跳过，不报错', () => {
    const { push } = setup()
    ctx.win.destroyed = true
    expect(() => push()).not.toThrow()
    expect(ctx.sent).toHaveLength(0)
  })

  it('还没有窗口（启动早期）→ 跳过，不报错', () => {
    registerNetIpc({
      ipcMain: ctx.ipcMain, assertTrusted: ctx.assertTrusted,
      guard: fakeGuard(), getWindow: () => null
    }).push()
    expect(ctx.sent).toHaveLength(0)
  })

  it('send 抛错（窗口正在拆）不把主进程带崩', () => {
    const { push } = setup()
    ctx.win.webContents.send = () => { throw new Error('Object has been destroyed') }
    expect(() => push()).not.toThrow()
  })

  it('grantOnce 只回话、不推送（放行是私事，没改开关状态）', async () => {
    setup()
    await ctx.call('net:grantOnce', 'model')
    expect(ctx.sent).toHaveLength(0)
  })
})

describe('onEnabledChange：只在真的打开时补跑该补的事', () => {
  it('打开 → 回调收到 true', async () => {
    const onEnabledChange = vi.fn()
    setup(fakeGuard(), { onEnabledChange })
    await ctx.call('net:setEnabled', true)
    expect(onEnabledChange).toHaveBeenCalledWith(true)
  })

  it('关闭 → 回调收到 false（调用方据此不作任何事）', async () => {
    const onEnabledChange = vi.fn()
    setup(fakeGuard(), { onEnabledChange })
    await ctx.call('net:setEnabled', false)
    expect(onEnabledChange).toHaveBeenCalledWith(false)
  })

  it('没提供回调也不崩（单测与探针里常这样用）', () => {
    setup()
    // handler 是同步的：ctx.call 直接给出结果对象，不是 Promise
    expect(ctx.call('net:setEnabled', true)).toHaveProperty('ok', true)
  })
})
