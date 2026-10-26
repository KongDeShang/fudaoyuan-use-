import { describe, expect, it, vi } from 'vitest'
import { pairWith, pullFrom, pushTo, requestJson } from '../src/main/cadre/syncClient.js'

function fakeHttp(body) {
  return {
    request(options, cb) {
      const req = {
        on: vi.fn(),
        end: vi.fn(),
        destroy: vi.fn()
      }
      setTimeout(() => {
        cb({
          statusCode: 200,
          on(event, handler) {
            if (event === 'data') handler(Buffer.from(JSON.stringify(body)))
            if (event === 'end') setTimeout(handler, 0)
          }
        })
      }, 0)
      return req
    }
  }
}

describe('班内同步 HTTP 客户端（ADR-011）', () => {
  it('requestJson 正确解析响应，并把载荷编码成 JSON', async () => {
    const result = await requestJson({
      host: '192.168.1.9', port: 41234, pathname: '/hello',
      payload: { classId: 'cls_1' }, http: fakeHttp({ ok: true, peer: { deviceId: 'hub' } })
    })
    expect(result).toMatchObject({ ok: true, status: 200, body: { ok: true, peer: { deviceId: 'hub' } } })
  })

  it('pairWith/pushTo/pullFrom 走各自端点', async () => {
    expect(await pairWith({ host: 'h', port: 1, payload: {}, http: fakeHttp({ token: 't' }) })).toMatchObject({
      ok: true, body: { token: 't' }
    })
    expect(await pushTo({ host: 'h', port: 1, payload: { operations: [] }, http: fakeHttp({ ack: [] }) })).toMatchObject({
      ok: true, body: { ack: [] }
    })
    expect(await pullFrom({ host: 'h', port: 1, payload: {}, http: fakeHttp({ operations: [] }) })).toMatchObject({
      ok: true, body: { operations: [] }
    })
  })

  it('缺 host/port 直接失败，不发请求', async () => {
    const result = await requestJson({ host: '', port: 0, pathname: '/hello', http: fakeHttp({}) })
    expect(result).toMatchObject({ ok: false, reason: '缺少对端地址' })
  })
})
