import { describe, it, expect, vi, afterEach } from 'vitest'
import { registerFeedsSchedule, TICK_MS } from '../src/main/feeds/scheduler.js'

/**
 * 采集的**时钟**（批次八 · 10b）。
 *
 * 这是个很小很笨的模块：一个 setInterval，到点往渲染层推一个时间戳。
 * 正因为笨才要钉住这几条 —— 它出错的形态都是"悄悄地不动了"：
 *   · 钟没武装上 → 定时抓取永远不会发生，而界面上一切正常
 *   · 钟没停掉 → 每 60 秒空转一次，进程还退不干净
 *   · 重复武装 → 每分钟推两次心跳，渲染层就对同一个地址抓两遍
 *
 * 它**不做任何采集**：抓取与解析都在渲染层（理由见该文件头）。所以这里
 * 一条网络相关的用例都没有 —— 有的只是"该不该响、响了推什么"。
 */

afterEach(() => {
  vi.useRealTimers()
})

/** 造一份假 ipcMain + 假窗口，把注册出来的 handler 收在手里 */
function setup() {
  const handlers = {}
  const trusted = []
  const sent = []
  const win = {
    destroyed: false,
    isDestroyed() { return this.destroyed },
    webContents: { send: (ch, payload) => sent.push({ ch, payload }) }
  }
  const ctrl = registerFeedsSchedule({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
    assertTrusted: (event, channel) => { trusted.push(channel) },
    getWindow: () => win,
    tickMs: 1000
  })
  return { handlers, trusted, sent, win, ctrl }
}

describe('feeds:schedule 通道', () => {
  it('先过来源校验，通道名如实传下去', async () => {
    const { handlers, trusted } = setup()
    const r = await handlers['feeds:schedule']({}, { enabled: true })
    expect(trusted).toEqual(['feeds:schedule'])
    expect(r).toEqual({ ok: true, armed: true })
  })

  it('关上就真的停了 —— armed 如实回答"现在有没有钟在走"', async () => {
    vi.useFakeTimers()
    const { handlers, sent, ctrl } = setup()
    await handlers['feeds:schedule']({}, { enabled: true })
    await handlers['feeds:schedule']({}, { enabled: false })
    expect(ctrl.isArmed()).toBe(false)

    vi.advanceTimersByTime(5000)
    expect(sent).toEqual([])
  })

  it('payload 缺字段 / 是 undefined 时当"关"处理，不抛', async () => {
    const { handlers, ctrl } = setup()
    const r = await handlers['feeds:schedule'](undefined, undefined)
    expect(r.armed).toBe(false)
    expect(ctrl.isArmed()).toBe(false)
  })
})

describe('心跳', () => {
  it('到点往渲染层推一个时间戳（这是这条通道上唯一跑的东西）', async () => {
    vi.useFakeTimers()
    const { handlers, sent } = setup()
    await handlers['feeds:schedule']({}, { enabled: true })

    vi.advanceTimersByTime(3000)
    expect(sent.map((s) => s.ch)).toEqual(['feeds:tick', 'feeds:tick', 'feeds:tick'])
    expect(typeof sent[0].payload.at).toBe('number')
  })

  it('重复武装不会变成两个钟 —— 那会让渲染层对同一个地址抓两遍', async () => {
    vi.useFakeTimers()
    const { handlers, sent } = setup()
    await handlers['feeds:schedule']({}, { enabled: true })
    await handlers['feeds:schedule']({}, { enabled: true })

    vi.advanceTimersByTime(2000)
    expect(sent).toHaveLength(2) // 两拍 = 两次，不是四次
  })

  it('窗口没了就自己停下 —— 继续空转没有意义，还会拖住进程退出', async () => {
    vi.useFakeTimers()
    const { handlers, sent, win, ctrl } = setup()
    await handlers['feeds:schedule']({}, { enabled: true })

    win.destroyed = true
    vi.advanceTimersByTime(1000) // 这一拍发现窗口没了，停掉
    expect(sent).toEqual([])
    expect(ctrl.isArmed()).toBe(false)
  })

  it('心跳间隔是一分钟。它不是"多久抓一次"，所以与源的频率无关', () => {
    expect(TICK_MS).toBe(60000)
  })
})
