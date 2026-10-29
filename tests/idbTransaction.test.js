import { describe, it, expect } from 'vitest'
import { waitForTx } from '../src/renderer/src/stores/persistence/idb.js'

/**
 * G-2：保存必须以「事务提交」为成功信号。
 *
 * 旧实现等每个 put 的 request 成功就 resolve —— request 成功不等于事务提交，
 * 配额/连接失效/中止都可能在之后回滚，而调用方已经当成保存成功。
 */
function fakeTx() {
  const target = new EventTarget()
  return {
    error: /** @type {any} */ (null),
    addEventListener(type, listener, options) { target.addEventListener(type, listener, options) },
    dispatch(type) { target.dispatchEvent(new Event(type)) }
  }
}

describe('waitForTx（IndexedDB 事务提交）', () => {
  it('只有 complete 才 resolve；事件到达前保持 pending', async () => {
    const tx = fakeTx()
    let settled = 'pending'
    const p = waitForTx(tx).then(() => { settled = 'ok' }, () => { settled = 'fail' })

    await Promise.resolve()
    expect(settled).toBe('pending')

    tx.dispatch('complete')
    await p
    expect(settled).toBe('ok')
  })

  it('abort 拒绝，并带上事务错误', async () => {
    const tx = fakeTx()
    tx.error = new Error('QuotaExceededError')
    const p = waitForTx(tx)
    tx.dispatch('abort')
    await expect(p).rejects.toThrow('QuotaExceededError')
  })

  it('error 同样拒绝', async () => {
    const tx = fakeTx()
    const p = waitForTx(tx)
    tx.dispatch('error')
    await expect(p).rejects.toThrow('事务写入失败')
  })
})
