import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

/**
 * 渲染端的更新客户端（批次五 · 7d）。
 *
 * 这一层最容易犯的错是**通道名/方法名对不上**：桥上没有那个方法时
 * `window.electronAPI.update.chekc()` 会抛 TypeError，被包成 { ok:false } 之后
 * 界面上就是"点了检查更新，什么也没发生" —— 而这正是本批次最想消灭的表现。
 * 所以每个动作都要有一条"真的打到了那个通道、参数真的传下去了"的用例。
 *
 * 另外两条与业务判断有关：
 *   · no-source（安装包没内置更新地址）**不能**被说成"已是最新"；
 *   · 主进程抛错要收敛成 { ok:false, error }，不能变成未捕获的 rejection。
 */

const MOD = '../src/renderer/src/utils/updaterClient.js'

let calls
/** 当前**还挂着**的订阅者。退订会把回调移出去 —— 这样 fire() 模拟的就是真实语义，
 *  而不是"回调闭包还在，直接调它照样生效"（那会让退订用例变成假绿灯）。 */
let subscribers

function stateOf(patch = {}) {
  return {
    status: 'idle',
    strategy: 'auto',
    currentVersion: '1.0.0',
    available: null,
    progress: null,
    error: '',
    checkedAt: '',
    source: { ok: true, file: 'C:/x/resources/app-update.yml' },
    skipVersion: '',
    history: [],
    ...patch
  }
}

/** 装一个假桥。每个方法都会把"被怎么调的"记进 calls。 */
function installBridge(overrides = {}) {
  calls = []
  subscribers = new Set()
  const mk = (name) => vi.fn(async (...args) => {
    calls.push({ name, args })
    if (Object.prototype.hasOwnProperty.call(overrides, name)) {
      const o = overrides[name]
      if (o instanceof Error) throw o
      return o
    }
    return { ok: true, state: stateOf() }
  })
  const update = {
    status: mk('status'),
    check: mk('check'),
    download: mk('download'),
    install: mk('install'),
    setStrategy: mk('setStrategy'),
    skipVersion: mk('skipVersion'),
    onStatus: vi.fn((cb) => {
      subscribers.add(cb)
      return () => { subscribers.delete(cb) }
    })
  }
  globalThis.window = { electronAPI: { update, isElectron: true } }
  return update
}

/** 主进程推一条状态给**当前还挂着**的订阅者 */
function fire(payload) {
  for (const cb of [...subscribers]) cb(payload)
}

/** 每个用例都重新 import：客户端的状态是模块级单例，不 resetModules 会串味。 */
async function load() {
  return await import(MOD)
}

beforeEach(() => { vi.resetModules() })
afterEach(() => {
  delete globalThis.window
  vi.restoreAllMocks()
})

describe('没有桥的时候（浏览器 dev）', () => {
  it('updateAvailable 为 false，动作返回 ok:false 而不是抛异常', async () => {
    delete globalThis.window
    const U = await load()
    expect(U.updateAvailable()).toBe(false)
    const r = await U.checkForUpdate()
    expect(r).toMatchObject({ ok: false, reason: 'no-electron' })
    expect(r.error).toMatch(/浏览器模式/)
  })

  it('startUpdateWatch 不订阅、也不 invoke，但要标记 ready（界面据此停止"加载中"）', async () => {
    delete globalThis.window
    const U = await load()
    await U.startUpdateWatch()
    expect(U.updateState.ready).toBe(true)
  })
})

describe('每个动作打到正确的通道，参数原样传下去', () => {
  it('check / download / install', async () => {
    installBridge()
    const U = await load()
    await U.checkForUpdate()
    await U.downloadUpdate()
    await U.installUpdate()
    expect(calls.map(c => c.name)).toEqual(['check', 'download', 'install'])
    expect(calls.every(c => c.args.length === 0)).toBe(true)
  })

  it('策略与跳过版本：字符串参数原样传（不许包装成对象）', async () => {
    installBridge()
    const U = await load()
    await U.setUpdateStrategy('notify')
    await U.skipUpdateVersion('1.2.0')
    expect(calls).toEqual([
      { name: 'setStrategy', args: ['notify'] },
      { name: 'skipVersion', args: ['1.2.0'] }
    ])
  })

  it('桥上有 update 但少了某个方法（写错名字）→ ok:false，不是 TypeError', async () => {
    installBridge()
    delete globalThis.window.electronAPI.update.download
    const U = await load()
    const r = await U.downloadUpdate()
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/浏览器模式|没有/)
  })
})

describe('返回值里的 state 一律刷进共享状态', () => {
  it('check 返回带新状态 → updateState.data 跟着变', async () => {
    installBridge({
      check: { ok: true, state: stateOf({ status: 'available', available: { version: '1.2.0', notes: '修了三个问题' } }) }
    })
    const U = await load()
    await U.checkForUpdate()
    expect(U.updateState.data.status).toBe('available')
    expect(U.updateState.data.available.version).toBe('1.2.0')
  })

  it('返回值里没有 state 时不炸，也不清空已有状态', async () => {
    installBridge({ check: { ok: false, reason: 'error', error: 'ENOTFOUND' } })
    const U = await load()
    await U.startUpdateWatch()          // 先取一次全量（status 里有完整 state）
    await U.checkForUpdate()
    expect(U.updateState.data.currentVersion).toBe('1.0.0')
  })

  it('通道抛错 → 收敛成 { ok:false, error }，不冒泡成未捕获的 rejection', async () => {
    installBridge({ check: new Error('ipc 断了') })
    const U = await load()
    const r = await U.checkForUpdate()
    expect(r.ok).toBe(false)
    expect(r.error).toBe('ipc 断了')
  })
})

describe('订阅与推送', () => {
  it('startUpdateWatch 幂等：调两次只订阅一个、只问一次全量', async () => {
    const update = installBridge()
    const U = await load()
    await U.startUpdateWatch()
    await U.startUpdateWatch()
    expect(update.onStatus).toHaveBeenCalledTimes(1)
    expect(update.status).toHaveBeenCalledTimes(1)
  })

  it('推送过来的快照直接更新状态（字段名不重命名）', async () => {
    installBridge()
    const U = await load()
    await U.startUpdateWatch()
    fire(stateOf({ status: 'downloading', progress: { percent: 40, bytesPerSecond: 2048 } }))
    expect(U.updateState.data.status).toBe('downloading')
    expect(U.updateState.data.progress.percent).toBe(40)
  })

  it('推送里缺字段时回落到默认值（不会把界面渲染成 undefined）', async () => {
    installBridge()
    const U = await load()
    await U.startUpdateWatch()
    fire({ status: 'error', error: '网断了' })
    expect(U.updateState.data.error).toBe('网断了')
    expect(U.updateState.data.history).toEqual([])
    expect(U.updateState.data.source).toEqual({ ok: false, reason: '', detail: '' })
  })

  it('推送一个垃圾值不改变状态（不把 undefined 当状态用）', async () => {
    installBridge()
    const U = await load()
    await U.startUpdateWatch()
    const before = U.updateState.data.status
    fire(undefined)
    fire(null)
    expect(U.updateState.data.status).toBe(before)
  })

  it('stopUpdateWatch 之后推送不再生效，且可以重新开始', async () => {
    const update = installBridge()
    const U = await load()
    await U.startUpdateWatch()
    U.stopUpdateWatch()
    fire(stateOf({ status: 'downloaded' }))
    expect(U.updateState.data.status).toBe('idle')

    await U.startUpdateWatch()
    expect(update.onStatus).toHaveBeenCalledTimes(2)
  })
})

describe('状态文案：说得对，比说得好听重要', () => {
  it('no-source 不许说成"已是最新"', async () => {
    const U = await load()
    const text = U.updateStatusText({ status: 'no-source' })
    expect(text).not.toMatch(/最新/)
    expect(text).toMatch(/没有内置更新地址/)
  })

  it('disabled 是"你关的"，不是"失败了"', async () => {
    const U = await load()
    expect(U.updateStatusText({ status: 'disabled' })).not.toMatch(/失败/)
  })

  it('available 把版本号带出来（用户判断要不要升就靠它）', async () => {
    const U = await load()
    expect(U.updateStatusText({ status: 'available', available: { version: '1.2.3' } })).toContain('1.2.3')
  })

  it('每个状态都有话说（没有落到 undefined）', async () => {
    const U = await load()
    for (const st of ['disabled', 'no-source', 'checking', 'up-to-date', 'available', 'downloading', 'downloaded', 'error', 'idle', '不认识的']) {
      const t = U.updateStatusText({ status: st })
      expect(typeof t).toBe('string')
      expect(t.length).toBeGreaterThan(0)
    }
  })

  it('canCheckNow：没源 / 关了 / 正在忙 / 没桥，四种都不能点', async () => {
    installBridge()
    const U = await load()
    expect(U.canCheckNow({ status: 'no-source' })).toBe(false)
    expect(U.canCheckNow({ status: 'disabled' })).toBe(false)
    expect(U.canCheckNow({ status: 'checking' })).toBe(false)
    expect(U.canCheckNow({ status: 'downloading' })).toBe(false)
    expect(U.canCheckNow({ status: 'idle' })).toBe(true)
    expect(U.canCheckNow({ status: 'up-to-date' })).toBe(true)
    expect(U.canCheckNow({ status: 'error' })).toBe(true)

    delete globalThis.window
    const U2 = await load()
    expect(U2.canCheckNow({ status: 'idle' })).toBe(false)
  })
})
