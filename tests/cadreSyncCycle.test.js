import { describe, expect, it, vi } from 'vitest'
import { runCadreSyncCycle } from '../src/renderer/src/apps/cadre/cadreSyncCycle.js'

function makeStore(overrides = {}) {
  const applyBatch = vi.fn(() => ({ ok: true }))
  return {
    students: [],
    attachments: [],
    mutations: {
      outbox: () => [],
      changeLog: () => [],
      applyBatch
    },
    ...overrides
  }
}

function makeDeps(overrides = {}) {
  return {
    status: vi.fn(async () => ({
      ok: true,
      status: {
        hub: { deviceId: 'hub', host: '127.0.0.1', port: 41234 },
        cursors: {}
      }
    })),
    hello: vi.fn(async () => ({
      ok: true,
      body: {
        head: { count: 0, updatedAt: '', lastOperationId: '' },
        activity: { active: false }
      }
    })),
    setAttachments: vi.fn(async () => ({ ok: true })),
    pull: vi.fn(async () => ({ ok: true, body: { operations: [], hasMore: false } })),
    push: vi.fn(async () => ({ ok: true, body: { ack: [] } })),
    prune: vi.fn(async () => ({ ok: true })),
    conflict: vi.fn(async () => ({ ok: true })),
    resolveConflict: vi.fn(async () => ({ ok: true })),
    advanceCursor: vi.fn(async () => ({ ok: true })),
    listAttachments: vi.fn(async () => ({ ok: true, body: { entries: [], nextCursor: null } })),
    downloadBlob: vi.fn(async () => ({ ok: false })),
    uploadBlob: vi.fn(async () => ({ ok: false })),
    ...overrides
  }
}

describe('班委同步完整周期', () => {
  it('从班长地址拉取并应用分页记录，再推送本机待发操作', async () => {
    const operation = {
      operationId: 'op-1',
      deviceId: 'peer',
      sequence: 1,
      collection: 'students',
      recordId: 's1',
      action: 'create',
      record: { id: 's1', name: '张三' },
      revision: 1
    }
    const store = makeStore({
      students: [{ id: 's2', name: '李四' }],
      mutations: {
        outbox: () => [{
          operationId: 'local-op',
          status: 'pending',
          sequence: 1,
          collection: 'students',
          recordId: 's2',
          action: 'update',
          revision: 2,
          enqueuedAt: '2026-10-29T00:00:00.000Z',
          fields: [{ field: 'name', before: '李', after: '李四' }]
        }],
        changeLog: () => [],
        applyBatch: vi.fn(() => ({ ok: true }))
      }
    })
    const deps = makeDeps({
      pull: vi.fn(async () => ({
        ok: true,
        body: { operations: [operation], hasMore: false }
      })),
      push: vi.fn(async () => ({ ok: true, body: { ack: ['local-op'] } }))
    })
    const result = await runCadreSyncCycle({
      store,
      deviceId: 'local',
      isMonitor: false,
      deps
    })
    expect(result).toMatchObject({ ok: true, targetDeviceId: 'hub', pulled: 1, pushed: 1 })
    expect(store.mutations.applyBatch).toHaveBeenCalledTimes(1)
    expect(deps.advanceCursor).toHaveBeenCalledWith({ remoteDeviceId: 'peer', sequence: 1 })
    expect(deps.push).toHaveBeenCalledWith(expect.objectContaining({
      host: '127.0.0.1',
      port: 41234,
      peerDeviceId: 'hub'
    }))
  })

  it('远端附件落档后按全部业务归属写入，本地独有附件上传一次', async () => {
    const remoteSha = 'a'.repeat(64)
    const localSha = 'b'.repeat(64)
    const store = makeStore({
      attachments: [
        { id: 'local', sha256: localSha, ownerType: 'student', ownerId: 's1', name: '本机.pdf', bytes: 2 }
      ]
    })
    const deps = makeDeps({
      listAttachments: vi.fn(async () => ({
        ok: true,
        body: {
          entries: [{
            sha256: remoteSha,
            bytes: 4,
            name: '远端.pdf',
            ownerRefs: [
              { ownerType: 'honor', ownerId: 'h1' },
              { ownerType: 'student', ownerId: 's2' }
            ]
          }],
          nextCursor: null
        }
      })),
      downloadBlob: vi.fn(async () => ({
        ok: true,
        id: 'dl-1',
        sha256: remoteSha,
        storedName: `_blobs/${remoteSha}`,
        bytes: 4,
        references: [
          { fileId: 'dl-1', ownerType: 'honor', ownerId: 'h1' },
          { fileId: 'dl-2', ownerType: 'student', ownerId: 's2' }
        ]
      })),
      uploadBlob: vi.fn(async () => ({ ok: true }))
    })
    const result = await runCadreSyncCycle({
      store,
      deviceId: 'local',
      isMonitor: false,
      deps
    })
    expect(result).toMatchObject({ ok: true, downloaded: 1, uploaded: 1, failed: 0 })
    expect(deps.uploadBlob).toHaveBeenCalledTimes(1)
    expect(store.mutations.applyBatch).toHaveBeenCalledWith([
      expect.objectContaining({ recordId: 'dl-1' }),
      expect.objectContaining({ recordId: 'dl-2' })
    ], { reason: '附件同步', notifyAudit: false })
  })

  it('多个小附件走单次批量下载和批量上传，避免逐文件握手', async () => {
    const downloadShas = ['c'.repeat(64), 'd'.repeat(64)]
    const uploadShas = ['e'.repeat(64), 'f'.repeat(64)]
    const store = makeStore({
      attachments: uploadShas.map((sha256, index) => ({
        id: `up-${index + 1}`,
        sha256,
        ownerType: 'student',
        ownerId: `s${index + 1}`,
        name: `上传${index + 1}.txt`,
        bytes: 4
      }))
    })
    const deps = makeDeps({
      listAttachments: vi.fn(async () => ({
        ok: true,
        body: {
          entries: downloadShas.map((sha256, index) => ({
            sha256,
            bytes: 4,
            name: `下载${index + 1}.txt`,
            ownerRefs: [{ ownerType: 'honor', ownerId: `h${index + 1}` }]
          })),
          nextCursor: null
        }
      })),
      downloadSmallBlobs: vi.fn(async ({ items }) => ({
        ok: true,
        files: items.map((item) => ({
          sha256: item.sha256,
          ok: true,
          bytes: 4,
          name: item.name,
          storedName: `_blobs/${item.sha256}`,
          references: [{
            fileId: `dl-${item.sha256.slice(0, 4)}`,
            ownerType: item.ownerType,
            ownerId: item.ownerId
          }]
        }))
      })),
      uploadSmallBlobs: vi.fn(async ({ items }) => ({
        ok: true,
        uploaded: items.map((item) => ({ sha256: item.sha256, bytes: item.bytes })),
        failed: []
      }))
    })
    const result = await runCadreSyncCycle({
      store,
      deviceId: 'local',
      isMonitor: false,
      deps
    })
    expect(result).toMatchObject({ ok: true, downloaded: 2, uploaded: 2, failed: 0 })
    expect(deps.downloadSmallBlobs).toHaveBeenCalledTimes(1)
    expect(deps.uploadSmallBlobs).toHaveBeenCalledTimes(1)
    expect(deps.downloadBlob).not.toHaveBeenCalled()
    expect(deps.uploadBlob).not.toHaveBeenCalled()
  })

  it('只有目标是班长电脑时，对端 head 才作为班级正式水位', async () => {
    const store = makeStore()
    const normal = await runCadreSyncCycle({
      store,
      deviceId: 'local',
      isMonitor: false,
      deps: makeDeps({
        hello: vi.fn(async () => ({
          ok: true,
          body: {
            peer: { deviceId: 'hub', isMonitor: false },
            head: { count: 5, updatedAt: '2026-10-30T01:00:00.000Z' },
            activity: { active: true }
          }
        }))
      })
    })
    expect(normal.monitorHead).toBeNull()
    expect(normal.monitorBusy).toBe(false)

    const monitor = await runCadreSyncCycle({
      store,
      deviceId: 'local',
      isMonitor: false,
      deps: makeDeps({
        hello: vi.fn(async () => ({
          ok: true,
          body: {
            peer: { deviceId: 'hub', isMonitor: true },
            head: { count: 5, updatedAt: '2026-10-30T01:00:00.000Z' },
            activity: { active: true }
          }
        }))
      })
    })
    expect(monitor.monitorHead).toMatchObject({ count: 5 })
    expect(monitor.monitorBusy).toBe(true)
  })
})
