import { describe, expect, it } from 'vitest'
import { routeRequest } from '../src/main/cadre/syncServer.js'

function deps(overrides = {}) {
  return {
    getIdentity: () => ({ deviceId: 'hub', name: '班长机', isMonitor: true }),
    getClassId: () => 'cls_1',
    pair: body => (body.pairCode === '234567'
      ? { ok: true, token: 'tok-node', hub: { deviceId: 'hub', isMonitor: true } }
      : { ok: false, reason: '配对码错误' }),
    authorize: body => (body.token === 'good' && body.classId === 'cls_1'
      ? { ok: true }
      : { ok: false, reason: '会话 token 无效' }),
    applyOperations: (ops, source) => ({
      applied: ops.length,
      operationIds: ops.map(op => op.operationId),
      conflicts: []
    }),
    operationsSince: cursors => [{ operationId: 'op-x', sequence: Number(cursors['dev-a'] || 0) + 1 }],
    ...overrides
  }
}

describe('局域网 HTTP 传输路由（ADR-011）', () => {
  it('health 返回本机身份', async () => {
    const res = await routeRequest(deps(), { method: 'GET', url: '/health' })
    expect(res.status).toBe(200)
    expect(res.body.deviceId).toBe('hub')
  })

  it('hello：同班放行，异班 409 拒绝', async () => {
    expect((await routeRequest(deps(), {
      method: 'POST', url: '/hello', body: { classId: 'cls_1' }
    })).status).toBe(200)
    expect((await routeRequest(deps(), {
      method: 'POST', url: '/hello', body: { classId: 'cls_2' }
    })).status).toBe(409)
  })

  it('pair：正确配对码返回 token，错误码 401', async () => {
    const ok = await routeRequest(deps(), {
      method: 'POST', url: '/pair', body: { deviceId: 'dev-a', classId: 'cls_1', pairCode: '234567' }
    })
    expect(ok.status).toBe(200)
    expect(ok.body.token).toBe('tok-node')

    const bad = await routeRequest(deps(), {
      method: 'POST', url: '/pair', body: { deviceId: 'dev-a', classId: 'cls_1', pairCode: '000000' }
    })
    expect(bad.status).toBe(401)
  })

  it('push：先鉴权再应用，返回 ack 与冲突', async () => {
    const ops = [{ operationId: 'op-1' }, { operationId: 'op-2' }]
    const ok = await routeRequest(deps(), {
      method: 'POST',
      url: '/push',
      body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good', operations: ops }
    })
    expect(ok.status).toBe(200)
    expect(ok.body).toMatchObject({ applied: 2, ack: ['op-1', 'op-2'], conflicts: [] })

    const denied = await routeRequest(deps(), {
      method: 'POST',
      url: '/push',
      body: { deviceId: 'dev-a', classId: 'cls_1', token: 'bad', operations: ops }
    })
    expect(denied.status).toBe(401)
  })

  it('pull：按游标返回增量，鉴权失败 401', async () => {
    const ok = await routeRequest(deps(), {
      method: 'POST',
      url: '/pull',
      body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good', cursors: { 'dev-a': 3 } }
    })
    expect(ok.status).toBe(200)
    expect(ok.body.operations).toEqual([expect.objectContaining({ operationId: 'op-x' })])

    expect((await routeRequest(deps(), {
      method: 'POST', url: '/pull', body: { deviceId: 'dev-a', classId: 'cls_2', token: 'good' }
    })).status).toBe(401)
  })

  it('未知端点 404', async () => {
    expect((await routeRequest(deps(), { method: 'POST', url: '/nope' })).status).toBe(404)
  })
})
