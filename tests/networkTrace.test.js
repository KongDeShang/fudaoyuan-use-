import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  installNetworkTrace,
  recordNetworkFailure,
  tracedFetch
} from '../src/renderer/src/utils/diagnostics/networkTrace.js'

function traceWindow() {
  return {
    electronAPI: {
      diag: {
        network: vi.fn(async () => ({ ok: true })),
        event: vi.fn(async () => ({ ok: true }))
      }
    }
  }
}

beforeEach(() => {
  vi.stubGlobal('window', traceWindow())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('tracedFetch', () => {
  it('记录开始、完成和响应字节数', async () => {
    const fetchImpl = vi.fn(async () => ({
      status: 200,
      headers: { get: (name) => name === 'content-length' ? '42' : null }
    }))
    const response = await tracedFetch('/api/data', { method: 'POST', body: 'hello' }, {
      fetchImpl,
      operation: 'ai.query',
      component: 'ai'
    })
    expect(response.status).toBe(200)
    const events = window.electronAPI.diag.network.mock.calls.map(([event]) => event)
    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({
      phase: 'started',
      operation: 'ai.query',
      component: 'ai',
      request_bytes: 5
    })
    expect(events[1]).toMatchObject({
      phase: 'completed',
      status_code: 200,
      response_bytes: 42
    })
  })

  it('非 2xx 额外记录 failed，但仍返回响应', async () => {
    const fetchImpl = vi.fn(async () => ({ status: 503, headers: { get: () => null } }))
    const response = await tracedFetch('/api/down', undefined, { fetchImpl })
    expect(response.status).toBe(503)
    const events = window.electronAPI.diag.network.mock.calls.map(([event]) => event)
    expect(events.map((event) => event.phase)).toEqual(['started', 'completed', 'failed'])
    expect(events[2]).toMatchObject({ error_code: 'HTTP_503', status_code: 503 })
  })

  it('请求异常会记录错误码并继续抛出', async () => {
    const error = Object.assign(new Error('offline'), { code: 'ENETDOWN' })
    const fetchImpl = vi.fn(async () => { throw error })
    await expect(tracedFetch('/api/fail', undefined, { fetchImpl })).rejects.toBe(error)
    const events = window.electronAPI.diag.network.mock.calls.map(([event]) => event)
    expect(events.map((event) => event.phase)).toEqual(['started', 'failed'])
    expect(events[1]).toMatchObject({ error_code: 'ENETDOWN' })
  })

  it('没有 fetch 时明确失败，避免发出无终点请求', async () => {
    vi.stubGlobal('fetch', undefined)
    await expect(tracedFetch('/api/none', undefined, { fetchImpl: null })).rejects.toThrow('NETWORK_FETCH_UNAVAILABLE')
  })
})

describe('installNetworkTrace', () => {
  it('按过滤器包装全局 fetch，卸载后恢复原函数', async () => {
    const original = vi.fn(async () => ({ status: 200, headers: { get: () => null } }))
    window.fetch = original
    const off = installNetworkTrace({
      filter: (url) => url.includes('/api/'),
      fetchImpl: original
    })
    const wrapped = window.fetch
    expect(wrapped).not.toBe(original)
    await wrapped('/static/logo.png')
    await wrapped('/api/students')
    expect(original).toHaveBeenNthCalledWith(1, '/static/logo.png', undefined)
    expect(window.electronAPI.diag.network).toHaveBeenCalledTimes(2)
    off()
    expect(window.fetch).toBe(original)
  })

  it('缺少 window.fetch 时返回安全卸载函数', () => {
    delete window.fetch
    expect(() => installNetworkTrace()()).not.toThrow()
  })
})

describe('recordNetworkFailure', () => {
  it('只记错误码与消息，不携带 URL 或正文', async () => {
    await recordNetworkFailure(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }), {
      feature: 'update',
      operation: 'update.check'
    })
    expect(window.electronAPI.diag.event).toHaveBeenCalledWith(expect.objectContaining({
      level: 'warn',
      feature: 'update',
      operation: 'update.check',
      code: 'ETIMEDOUT',
      message: 'timeout'
    }))
    expect(JSON.stringify(window.electronAPI.diag.event.mock.calls[0][0])).not.toContain('http')
  })
})
