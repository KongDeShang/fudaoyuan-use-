import { describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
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
    listAttachments: async () => [{
      sha256: 'a'.repeat(64),
      name: '证书.jpg',
      ownerType: 'honor',
      ownerId: 'h1',
      storedName: 'honor/h1/u.jpg'
    }],
    readAttachment: async sha256 => (sha256 === 'a'.repeat(64)
      ? { ok: true, sha256, name: '证书.jpg', data: 'abc' }
      : { ok: false, reason: '附件不存在' }),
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

  it('D-1：hello 空 classId 放行，并返回中枢 classId 与身份', async () => {
    const res = await routeRequest(deps(), { method: 'POST', url: '/hello', body: {} })
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
    expect(res.body.classId).toBe('cls_1')
    expect(res.body.peer.deviceId).toBe('hub')
  })

  it('hello：同步协议主版本不兼容时明确拒绝', async () => {
    const res = await routeRequest(deps(), {
      method: 'POST',
      url: '/hello',
      body: { classId: 'cls_1', protocolVersion: 99 }
    })
    expect(res.status).toBe(409)
    expect(res.body).toMatchObject({
      ok: false,
      protocolVersion: 1,
      requestedProtocolVersion: 99
    })
    expect(res.body.reason).toContain('协议版本不兼容')
  })

  it('v2 关闭时 hello 降级到 v1，批量端点返回 404 供旧链路回退', async () => {
    const d = deps({ getBlobTransferMode: () => 'off' })
    const helloResult = await routeRequest(d, { method: 'POST', url: '/hello', body: {} })
    expect(helloResult.body).toMatchObject({
      blobTransferMode: 'off',
      protocolVersions: [1],
      blobProtocol: 1,
      capabilities: []
    })
    expect((await routeRequest(d, {
      method: 'POST',
      url: '/v2/blobs/batch-download',
      body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good', items: [] }
    })).status).toBe(404)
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

  it('pull：按条数和字节上限分页，返回 hasMore', async () => {
    const d = deps({
      operationsSince: () => Array.from({ length: 5 }, (_, index) => ({
        operationId: `op-${index}`,
        sequence: index + 1,
        collection: 'talks',
        recordId: `t-${index}`,
        record: { id: `t-${index}`, content: 'x'.repeat(100) }
      }))
    })
    const page = await routeRequest(d, {
      method: 'POST', url: '/pull',
      body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good', cursors: {}, limit: 2, maxBytes: 4096 }
    })
    expect(page.status).toBe(200)
    expect(page.body.operations).toHaveLength(2)
    expect(page.body.hasMore).toBe(true)
  })

  it('未知端点 404', async () => {
    expect((await routeRequest(deps(), { method: 'POST', url: '/nope' })).status).toBe(404)
  })

  it('attachments/list：鉴权后返回清单；attachments/get 按 sha256 取字节', async () => {
    const list = await routeRequest(deps(), {
      method: 'POST', url: '/attachments/list', body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good' }
    })
    expect(list.status).toBe(200)
    expect(list.body.manifest).toHaveLength(1)

    const get = await routeRequest(deps(), {
      method: 'POST', url: '/attachments/get', body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good', sha256: 'a'.repeat(64) }
    })
    expect(get.status).toBe(200)
    expect(get.body).toMatchObject({ ok: true, name: '证书.jpg', data: 'abc' })

    const miss = await routeRequest(deps(), {
      method: 'POST', url: '/attachments/get', body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good', sha256: 'b'.repeat(64) }
    })
    expect(miss.status).toBe(404)

    const denied = await routeRequest(deps(), {
      method: 'POST', url: '/attachments/list', body: { deviceId: 'dev-a', classId: 'cls_1', token: 'bad' }
    })
    expect(denied.status).toBe(401)
  })

  it('attachments/stat 与 attachments/chunk：分块传输与鉴权', async () => {
    const d = deps({
      statAttachment: async sha256 => (sha256 === 'a'.repeat(64)
        ? { ok: true, sha256, bytes: 5, name: '证书.jpg' }
        : { ok: false, reason: '附件不存在' }),
      readAttachmentChunk: async (sha256, offset, length) => (sha256 === 'a'.repeat(64) && offset < 5
        ? { ok: true, sha256, offset, bytes: Math.min(length, 5 - offset), total: 5, data: Buffer.from([1, 2, 3, 4, 5]).subarray(offset, offset + Math.min(length, 5 - offset)).toString('base64') }
        : { ok: false, reason: '附件分块读取失败' })
    })
    const stat = await routeRequest(d, {
      method: 'POST', url: '/attachments/stat', body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good', sha256: 'a'.repeat(64) }
    })
    expect(stat.status).toBe(200)
    expect(stat.body).toMatchObject({ ok: true, bytes: 5 })

    const chunk = await routeRequest(d, {
      method: 'POST', url: '/attachments/chunk', body: { deviceId: 'dev-a', classId: 'cls_1', token: 'good', sha256: 'a'.repeat(64), offset: 1, length: 2 }
    })
    expect(chunk.status).toBe(200)
    expect(Buffer.from(chunk.body.data, 'base64')).toEqual(Buffer.from([2, 3]))

    const denied = await routeRequest(d, {
      method: 'POST', url: '/attachments/chunk', body: { deviceId: 'dev-a', classId: 'cls_1', token: 'bad', sha256: 'a'.repeat(64), offset: 0, length: 2 }
    })
    expect(denied.status).toBe(401)
  })

  it('v2 小附件批量下载在一个加密请求中返回多个文件', async () => {
    const shaA = 'a'.repeat(64)
    const shaB = 'b'.repeat(64)
    const d = deps({
      readAttachment: async (sha256) => ({
        ok: true,
        sha256,
        name: sha256 === shaA ? '甲.txt' : '乙.txt',
        data: Buffer.from(sha256 === shaA ? '甲' : '乙').toString('base64')
      })
    })
    const result = await routeRequest(d, {
      method: 'POST',
      url: '/v2/blobs/batch-download',
      body: {
        deviceId: 'dev-a',
        classId: 'cls_1',
        token: 'good',
        items: [
          { sha256: shaA, ownerType: 'honor', ownerId: 'h1', name: '甲.txt' },
          { sha256: shaB, ownerType: 'student', ownerId: 's1', name: '乙.txt' }
        ]
      }
    })
    expect(result.status).toBe(200)
    expect(result.body.files).toHaveLength(2)
    expect(Buffer.from(result.body.files[0].data, 'base64').toString('utf8')).toBe('甲')
    expect(Buffer.from(result.body.files[1].data, 'base64').toString('utf8')).toBe('乙')
  })

  it('v2 小附件批量上传校验 SHA 后一次落档多个文件', async () => {
    const bytesA = Buffer.from('a1')
    const bytesB = Buffer.from('b2')
    const shaA = createHash('sha256').update(bytesA).digest('hex')
    const shaB = createHash('sha256').update(bytesB).digest('hex')
    const writeBlobChunk = vi.fn(async () => ({ ok: true, committed: true }))
    const registerBlobMetadata = vi.fn(async () => ({ ok: true }))
    const d = deps({
      getBlobState: () => null,
      writeBlobChunk,
      registerBlobMetadata
    })
    const result = await routeRequest(d, {
      method: 'POST',
      url: '/v2/blobs/batch-upload',
      body: {
        deviceId: 'dev-a',
        classId: 'cls_1',
        token: 'good',
        items: [
          {
            sha256: shaA, bytes: 2, data: bytesA.toString('base64'),
            fileId: 'a', ownerType: 'honor', ownerId: 'h1', name: '甲.txt'
          },
          {
            sha256: shaB, bytes: 2, data: bytesB.toString('base64'),
            fileId: 'b', ownerType: 'student', ownerId: 's1', name: '乙.txt'
          }
        ]
      }
    })
    expect(result.status).toBe(200)
    expect(result.body.uploaded).toHaveLength(2)
    expect(writeBlobChunk).toHaveBeenCalledTimes(2)
    expect(registerBlobMetadata).toHaveBeenCalledTimes(2)
  })

  it('A-3b-2：/node-role/request 认证后登记申请，/node-role/state 返回最新状态', async () => {
    const d = deps({
      requestNodeRole: input => ({
        ok: true,
        request: { id: 'r1', status: 'pending', fromDeviceId: input.fromDeviceId, fromName: input.fromName }
      }),
      nodeRoleState: deviceId => ({ id: 'r1', status: 'granted', fromDeviceId: deviceId })
    })
    const denied = await routeRequest(d, {
      method: 'POST', url: '/node-role/request',
      body: { deviceId: 'dev-b', token: 'bad', classId: 'cls_1' }
    })
    expect(denied.status).toBe(401)

    const ok = await routeRequest(d, {
      method: 'POST', url: '/node-role/request',
      body: { deviceId: 'dev-b', token: 'good', classId: 'cls_1', name: '李四' }
    })
    expect(ok.status).toBe(200)
    expect(ok.body.request).toMatchObject({ id: 'r1', status: 'pending', fromDeviceId: 'dev-b' })

    const state = await routeRequest(d, {
      method: 'POST', url: '/node-role/state',
      body: { deviceId: 'dev-b', token: 'good', classId: 'cls_1' }
    })
    expect(state.status).toBe(200)
    expect(state.body.request.status).toBe('granted')
  })

  it('A-3b-2：本端未实现接管时返回 501', async () => {
    const res = await routeRequest(deps(), {
      method: 'POST', url: '/node-role/request',
      body: { deviceId: 'dev-b', token: 'good', classId: 'cls_1' }
    })
    expect(res.status).toBe(501)
  })
})
