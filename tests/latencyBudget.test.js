import { describe, it, expect, vi } from 'vitest'
import { createTurnBudget } from '../src/renderer/src/utils/ai/latencyBudget.js'

describe('单轮时间预算', () => {
  it('正常完成时返回结果，不标记超时', async () => {
    const b = createTurnBudget('rag', { firstFeedbackMs: 300, totalMs: 100 })
    const r = await b.run(Promise.resolve('ok'))
    expect(r).toBe('ok')
    expect(b.timedOut).toBe(false)
  })

  it('超时会返回 null、触发取消，并标记超时', async () => {
    const cancel = vi.fn()
    const b = createTurnBudget('rag', { firstFeedbackMs: 300, totalMs: 25 })
    const r = await b.run(new Promise(() => {}), cancel)
    expect(r).toBeNull()
    expect(b.timedOut).toBe(true)
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('模型失败不是超时', async () => {
    const b = createTurnBudget('rag', { firstFeedbackMs: 300, totalMs: 100 })
    const r = await b.run(Promise.reject(new Error('boom')))
    expect(r).toBeNull()
    expect(b.timedOut).toBe(false)
  })

  it('预算耗尽后后续步骤不会再等待', async () => {
    const cancel = vi.fn()
    const b = createTurnBudget('rag', { firstFeedbackMs: 300, totalMs: 10 })
    await b.run(new Promise(() => {}), cancel)
    const again = await b.run(new Promise(() => {}), cancel)
    expect(again).toBeNull()
    expect(cancel).toHaveBeenCalledTimes(2)
  })

  it('剩余时间会随消耗减少', async () => {
    const b = createTurnBudget('pra', { firstFeedbackMs: 8000, totalMs: 20000 })
    const before = b.remainingMs()
    await new Promise(r => setTimeout(r, 12))
    expect(b.remainingMs()).toBeLessThan(before)
  })
})
