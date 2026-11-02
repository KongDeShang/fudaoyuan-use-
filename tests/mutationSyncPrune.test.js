import { describe, expect, it } from 'vitest'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'

function makeService() {
  const collections = { focus: [] }
  const dirty = []
  let syncDirty = 0
  let n = 0
  const service = createMutationService({
    getCollection: name => collections[name],
    markDirty: name => dirty.push(name),
    onSyncDirty: () => { syncDirty += 1 },
    now: () => new Date('2026-10-25T08:00:00.000Z'),
    createOperationId: () => `op-${++n}`,
    createVersionId: () => `ver-${n}`,
    actor: '张老师',
    role: 'counselor',
    deviceId: 'device-1'
  })
  return { collections, dirty, service, syncDirtyOf: () => syncDirty }
}

describe('同步流水与撤销台账上界（G-3）', () => {
  it('同一记录已同步 changes 只保留最近 N 条，已确认 outbox 只保留最近 M 条', () => {
    const { service } = makeService()
    const created = service.createRecord({
      collection: 'focus',
      record: { id: 'f1', studentName: '张伟', level: 'L1' },
      reason: '初始建档'
    })
    const operationIds = [created.operationId]
    let revision = 1
    for (let index = 0; index < 12; index += 1) {
      const updated = service.updateRecord({
        collection: 'focus',
        id: 'f1',
        patch: { level: `L${index + 2}` },
        expectedRevision: revision
      })
      if (updated.ok) {
        operationIds.push(updated.operationId)
        revision = updated.revision
      }
    }
    service.markOutboxSynced(operationIds)

    const result = service.pruneSyncState({
      maxChangesPerRecord: 3,
      maxOutboxSynced: 2,
      maxAgeDays: 30
    })
    expect(result.removed.changes).toBeGreaterThan(0)
    expect(result.removed.outbox).toBeGreaterThan(0)
    expect(service.changeLog().filter(change => change.syncStatus === 'synced')).toHaveLength(3)
    expect(service.outbox().filter(item => item.status === 'synced')).toHaveLength(2)
  })

  it('窗口内的 pending changes 与 outbox 不裁剪；超期 pending 同窗裁掉（P-2）', () => {
    const { service } = makeService()
    const ids = []
    for (let index = 0; index < 6; index += 1) {
      const result = service.createRecord({
        collection: 'focus',
        record: { id: `f${index}`, studentName: `学生${index}` }
      })
      ids.push(result.operationId)
    }
    service.markOutboxSynced(ids.slice(0, 3))
    service.pruneSyncState({ maxChangesPerRecord: 1, maxOutboxSynced: 1, maxAgeDays: 30 })

    expect(service.outbox().filter(item => item.status === 'pending')).toHaveLength(3)
    expect(service.changeLog().filter(change => change.syncStatus === 'pending')).toHaveLength(3)

    // 60 天后：超期 pending 视作"无续传价值"被裁，流水不再无界增长
    service.pruneSyncState({ maxChangesPerRecord: 1, maxOutboxSynced: 1, maxAgeDays: 30, nowIso: '2026-12-25T08:00:00.000Z' })
    expect(service.outbox().filter(item => item.status === 'pending')).toHaveLength(0)
    expect(service.changeLog().filter(change => change.syncStatus === 'pending')).toHaveLength(0)
  })
})
