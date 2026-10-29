// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { applyReceivedBlobMetadata } from '../src/renderer/src/apps/cadre/syncIncomingService.js'

function makeStore(attachments = []) {
  const store = {
    attachments,
    mutations: null
  }
  store.mutations = {
    applyBatch: vi.fn((operations) => {
      for (const operation of operations || []) {
        if (operation.action === 'create' && operation.record) store.attachments.push(operation.record)
      }
      return { ok: true }
    })
  }
  return store
}

describe('常驻入站附件元数据接线', () => {
  it('附件落档后经 mutation 写入，并对同一归属幂等', () => {
    const store = makeStore()
    const payload = {
      id: 'att-1',
      sha256: 'a'.repeat(64),
      ownerType: 'honor',
      ownerId: 'h1',
      name: '证书.pdf',
      storedName: `_blobs/${'a'.repeat(64)}`,
      bytes: 32,
      ext: 'pdf',
      sourceDeviceId: 'hub'
    }
    expect(applyReceivedBlobMetadata(store, payload)).toBe(true)
    expect(applyReceivedBlobMetadata(store, payload)).toBe(false)
    expect(store.mutations.applyBatch).toHaveBeenCalledTimes(1)
    expect(store.mutations.applyBatch).toHaveBeenCalledWith([
      expect.objectContaining({
        collection: 'attachments',
        action: 'create',
        recordId: 'att-1',
        operationId: `blob-received-${'a'.repeat(64)}-honor-h1`
      })
    ], { reason: '附件同步落档', notifyAudit: false })
  })

  it('缺少 SHA 或业务归属时不写库', () => {
    const store = makeStore()
    expect(applyReceivedBlobMetadata(store, { sha256: '', ownerType: 'honor', ownerId: 'h1' })).toBe(false)
    expect(applyReceivedBlobMetadata(store, { sha256: 'a'.repeat(64), ownerType: '', ownerId: '' })).toBe(false)
    expect(store.mutations.applyBatch).not.toHaveBeenCalled()
  })
})
