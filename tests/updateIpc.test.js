import { describe, it, expect, vi, beforeEach } from 'vitest'
import { registerUpdateIpc } from '../src/main/updateIpc.js'

/**
 * 更新通道的 IPC 接线。
 *
 * 这个文件存在的直接原因是一个**真的漏过去了**的 bug：推送函数写成了
 * `if (!win || win.isDestroyed || win.isDestroyed()) return` ——
 * `win.isDestroyed` 是函数对象、永远为真，于是**一次也没推送成功过**。
 * 主进程那边状态一切正常，界面永远停在"尚未检查"，两边各自看着都没错。
 *
 * 所以这里最要紧的一条不是"通道返回了什么"，而是
 * **状态真的被推到窗口上了**，以及判断窗口死活时用的是调用结果、不是函数本身。
 */

function collector() {
  const handlers = new Map()
  const sent = []
  const ipcMain = { handle: (ch, fn) => handlers.set(ch, fn) }
  const assertTrusted = vi.fn()
  const event = { senderFrame: { url: 'http://localhost:5173/#/' } }
  const win = {
    destroyed: false,
    isDestroyed() { return this.destroyed },
    webContents: { send: (ch, payload) => sent.push({ ch, payload }) }
  }
  return { handlers, sent, ipcMain, assertTrusted, event, win, call: (ch, ...args) => handlers.get(ch)(event, ...args) }
}

function fakeController(overrides = {}) {
  const state = { status: 'idle', strategy: 'auto', history: [] }
  return {
    state,
    getState: () => ({ ...state, ...(overrides.statePatch || {}) }),
    getStrategy: () => state.strategy,
    check: vi.fn(async () => ({ ok: true })),
    download: vi.fn(async () => ({ ok: true })),
    install: vi.fn(() => ({ ok: false, error: '还没下完' })),
    setStrategy: vi.fn((s) => { state.strategy = s; return { ok: true } }),
    setSkipVersion: vi.fn((v) => ({ ok: true, version: v })),
    start: vi.fn(),
    ...overrides
  }
}

let ctx
beforeEach(() => {
  ctx = collector()
})

function setup(controller = fakeController()) {
  const { push } = registerUpdateIpc({
    ipcMain: ctx.ipcMain,
    assertTrusted: ctx.assertTrusted,
    controller,
    getWindow: () => ctx.win
  })
  return { controller, push }
}

describe('注册的通道', () => {
  it('六个通道都在（preload 会调的每一个）', () => {
    setup()
    expect([...ctx.handlers.keys()].sort()).toEqual([
      'update:check', 'update:download', 'update:getState',
      'update:install', 'update:setStrategy', 'update:skipVersion'
    ])
  })

  it('每个通道都过一遍来源校验', async () => {
    setup()
    for (const [ch, fn] of ctx.handlers) {
      await fn(ctx.event, 'x')
      expect(ctx.assertTrusted, ch).toHaveBeenCalled()
    }
  })

  it('每个返回值都带 ok 和 state（界面靠 state 一次刷新到位）', async () => {
    const controller = fakeController()
    setup(controller)
    for (const ch of ctx.handlers.keys()) {
      const r = await ctx.call(ch, 'notify')
      expect(r, ch).toHaveProperty('ok')
      expect(r, ch).toHaveProperty('state')
      expect(r.state).toHaveProperty('status')
    }
  })
})

describe('动作透传', () => {
  it('check 走的是"用户点的"那一档（失败必须带原因回来）', async () => {
    const controller = fakeController()
    setup(controller)
    await ctx.call('update:check')
    expect(controller.check).toHaveBeenCalledWith({ manual: true })
  })

  it('check 的失败原因原样带回去（不能吞成"什么也没发生"）', async () => {
    const controller = fakeController({ check: vi.fn(async () => ({ ok: false, reason: 'no-source', error: '没有内置更新地址' })) })
    setup(controller)
    const r = await ctx.call('update:check')
    expect(r).toMatchObject({ ok: false, reason: 'no-source', error: '没有内置更新地址' })
  })

  it('install 返回控制器说的那句"还不能装"', async () => {
    setup()
    const r = await ctx.call('update:install')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/还没下完/)
  })

  it('skipVersion 把版本号原样传下去', async () => {
    const controller = fakeController()
    setup(controller)
    await ctx.call('update:skipVersion', '1.2.0')
    expect(controller.setSkipVersion).toHaveBeenCalledWith('1.2.0')
  })
})

describe('改策略：顺手把启动检查重新挂上', () => {
  it('改成 notify/auto → 调 start()（这次开机还没查过）', async () => {
    const controller = fakeController()
    setup(controller)
    await ctx.call('update:setStrategy', 'notify')
    expect(controller.start).toHaveBeenCalledTimes(1)
  })

  it('改成 off → 不调 start()（关了就是关了）', async () => {
    const controller = fakeController()
    setup(controller)
    await ctx.call('update:setStrategy', 'off')
    expect(controller.start).not.toHaveBeenCalled()
  })

  it('策略不认识（setStrategy 失败）→ 也不调 start()', async () => {
    const controller = fakeController({ setStrategy: vi.fn(() => ({ ok: false, error: '不认识的更新策略' })) })
    setup(controller)
    const r = await ctx.call('update:setStrategy', 'whatever')
    expect(r.ok).toBe(false)
    expect(controller.start).not.toHaveBeenCalled()
  })
})

describe('状态推送（这一组就是那个真 bug 的回归）', () => {
  it('窗口活着 → 真的 send 出去', () => {
    const { push } = setup()
    push({ status: 'downloading', history: [] })
    expect(ctx.sent).toHaveLength(1)
    expect(ctx.sent[0].ch).toBe('update:status')
    expect(ctx.sent[0].payload.status).toBe('downloading')
  })

  it('isDestroyed 是**函数**这件事不该被当成"窗口没了"', () => {
    const { push } = setup()
    // 单独把这一条写清楚：`win.isDestroyed` 本身是个对象、永远为真，
    // 写成 `if (win.isDestroyed || ...)` 就会一次也推不出去，而且不报错。
    expect(typeof ctx.win.isDestroyed).toBe('function')
    push({ status: 'idle' })
    expect(ctx.sent).toHaveLength(1)
  })

  it('窗口已销毁 → 安静跳过，不报错', () => {
    const { push } = setup()
    ctx.win.destroyed = true
    expect(() => push({ status: 'downloaded' })).not.toThrow()
    expect(ctx.sent).toHaveLength(0)
  })

  it('还没有窗口（启动早期）→ 跳过，不报错', () => {
    registerUpdateIpc({
      ipcMain: ctx.ipcMain, assertTrusted: ctx.assertTrusted,
      controller: fakeController(), getWindow: () => null
    }).push({ status: 'checking' })
    expect(ctx.sent).toHaveLength(0)
  })

  it('send 抛错（窗口正在拆）不把主进程带崩', () => {
    const { push } = setup()
    ctx.win.webContents.send = () => { throw new Error('Object has been destroyed') }
    expect(() => push({ status: 'error' })).not.toThrow()
  })

  it('推出去的是控制器给的快照，不是另造一个对象', () => {
    const controller = fakeController({ getState: () => ({ status: 'downloaded', available: { version: '9.9.9' } }) })
    const { push } = setup(controller)
    push(controller.getState())
    expect(ctx.sent[0].payload.available.version).toBe('9.9.9')
  })
})
