import { describe, expect, it } from 'vitest'
import { routeRequest } from '../src/main/cadre/syncServer.js'

describe('同步 /hello 正式水位与活动状态', () => {
  it('返回班级头摘要和当前是否有其他成员正在同步', async () => {
    const result = await routeRequest({
      getIdentity: () => ({ deviceId: 'hub', name: '班长机', isMonitor: true }),
      getClassId: () => 'cls_1',
      getHead: () => ({
        count: 12,
        updatedAt: '2026-10-30T01:00:00.000Z',
        lastOperationId: 'op-12'
      }),
      getActivity: () => ({ active: true }),
      pair: () => ({ ok: false }),
      authorize: () => ({ ok: false }),
      getSessionToken: () => '',
      applyOperations: () => ({ ok: true }),
      operationsSince: () => [],
      listAttachments: () => [],
      readAttachment: () => ({ ok: false }),
      getBlobTransferMode: () => 'preview'
    }, {
      method: 'POST',
      url: '/hello',
      body: { classId: 'cls_1' }
    })
    expect(result.status).toBe(200)
    expect(result.body.head).toMatchObject({ count: 12, lastOperationId: 'op-12' })
    expect(result.body.activity).toEqual({ active: true })
  })
})
