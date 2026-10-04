import { describe, it, expect, beforeEach } from 'vitest'
import {
  installRendererErrorHandlers,
  recordVueError,
  recordError,
  getRuntimeErrors,
  clearRuntimeErrors
} from '../src/renderer/src/utils/rendererErrors.js'

/**
 * 界面报错的收集。
 *
 * 这些断言盯的是"攒不到"和"攒爆"两种失败：
 *   · Vue 的组件错误**不冒泡到 window.error**，只勾 window 的话一条都收不到 ——
 *     而那恰好是最常见的一类（模板里 undefined 取值、生命周期里抛错）
 *   · 模板里抛错会每帧刷一次，不封顶会把内存吃掉；而要查的信息就在最近几条里
 */

/** 极简 EventTarget 替身：jsdom 都没必要上，这里只关心事件有没有接到 */
function fakeTarget() {
  const map = new Map()
  return {
    addEventListener(name, fn) {
      if (!map.has(name)) map.set(name, new Set())
      map.get(name).add(fn)
    },
    removeEventListener(name, fn) {
      if (map.has(name)) map.get(name).delete(fn)
    },
    dispatch(name, payload) {
      for (const fn of map.get(name) || []) fn(payload)
    },
    count(name) {
      return (map.get(name) || new Set()).size
    }
  }
}

beforeEach(() => {
  clearRuntimeErrors()
})

describe('window 的 error / unhandledrejection', () => {
  it('两条都接上', () => {
    const t = fakeTarget()
    installRendererErrorHandlers({ target: t })
    t.dispatch('error', { error: new Error('模板炸了'), filename: 'a.js', lineno: 3 })
    t.dispatch('unhandledrejection', { reason: new Error('promise 挂了') })

    const errs = getRuntimeErrors()
    expect(errs).toHaveLength(2)
    expect(errs[0]).toMatchObject({ source: 'window', message: '模板炸了' })
    expect(errs[0].where).toContain('a.js:3')
    expect(errs[1]).toMatchObject({ source: 'promise', message: 'promise 挂了' })
  })

  it('抛出来的不是 Error 也记得下来（不会是 [object Object]）', () => {
    const t = fakeTarget()
    installRendererErrorHandlers({ target: t })
    t.dispatch('error', { message: 'Resource load failed' })
    t.dispatch('unhandledrejection', { reason: '一句字符串' })
    t.dispatch('unhandledrejection', { reason: { code: 42 } })

    const msgs = getRuntimeErrors().map((e) => e.message)
    expect(msgs[0]).toBe('Resource load failed')
    expect(msgs[1]).toBe('一句字符串')
    expect(msgs[2]).toContain('42')
  })

  it('返回的卸载函数真的摘掉监听（热更新 / 测试里不重复挂）', () => {
    const t = fakeTarget()
    const off = installRendererErrorHandlers({ target: t })
    expect(t.count('error')).toBe(1)
    off()
    expect(t.count('error')).toBe(0)
    expect(t.count('unhandledrejection')).toBe(0)
  })
})

describe('recordVueError：Vue 的组件错误单独一条路', () => {
  it('记下来源是 vue，并带上 info', () => {
    recordVueError(new Error('render 里炸了'), {}, 'render function')
    const e = getRuntimeErrors()[0]
    expect(e).toMatchObject({ source: 'vue', message: 'render 里炸了', where: 'render function' })
    expect(e.stack).toContain('render 里炸了')
  })

  it('Vue 的错误不经过 window —— 只装有 window 的钩子是收不到的', () => {
    const t = fakeTarget()
    installRendererErrorHandlers({ target: t })
    recordVueError(new Error('组件错误'), null, 'setup')
    // 只有 recordVueError 这一条，说明它确实是独立通道而不是靠 window 冒泡
    expect(getRuntimeErrors()).toHaveLength(1)
    expect(t.count('error')).toBe(1) // 监听还在，只是没被触发
  })
})

describe('环形缓冲：封顶 50 条，保留最近的', () => {
  it('超过 50 条时丢最旧的，条数不涨', () => {
    for (let i = 0; i < 120; i++) recordError('storage', `错误 ${i}`)
    const errs = getRuntimeErrors()
    expect(errs).toHaveLength(50)
    expect(errs[0].message).toBe('错误 70')
    expect(errs[49].message).toBe('错误 119')
  })

  it('每条都有 ISO 时间戳（事后要能对上"哪一下"）', () => {
    recordError('app', new Error('x'))
    expect(getRuntimeErrors()[0].time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
  })
})

describe('getRuntimeErrors 返回的是快照', () => {
  it('调用方改不动内部缓冲', () => {
    recordError('app', new Error('原始'))
    const snapshot = getRuntimeErrors()
    snapshot[0].message = '被改了'
    snapshot.push({ message: '多出来的' })
    expect(getRuntimeErrors()).toHaveLength(1)
    expect(getRuntimeErrors()[0].message).toBe('原始')
  })
})
