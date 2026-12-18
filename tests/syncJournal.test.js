import { describe, expect, it, vi } from 'vitest'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'
import {
  applyBackup, buildBackupPayload, migrateBackup, SCHEMA_VERSION
} from '../src/renderer/src/utils/backup.js'

function setup() {
  const store = { students: [], scores: [] }
  const syncState = { schemaVersion: 1, changes: [], outbox: [] }
  const userLogs = []
  let seq = 0
  const service = createMutationService({
    getCollection: name => store[name],
    markDirty: vi.fn(),
    actor: () => '王老师',
    role: () => 'counselor',
    deviceId: () => 'device-a',
    now: () => '2026-10-25T03:00:00.000Z',
    createOperationId: () => `auto-${++seq}`,
    onAudit: entry => userLogs.push(entry),
    getSyncState: () => syncState,
    onSyncDirty: vi.fn()
  })
  return { store, syncState, userLogs, service }
}

describe('C4 · 独立 change-log 与 outbox', () => {
  it('变更流水与用户日志分开保存，revision 单调，敏感值不进入流水', () => {
    const { store, syncState, userLogs, service } = setup()
    const created = service.createRecord({
      collection: 'students',
      record: {
        id: 's1',
        name: '张三',
        studentNo: '2026001',
        phone: '13800138000',
        note: '家庭隐私'
      }
    })
    const updated = service.updateRecord({
      collection: 'students',
      id: 's1',
      patch: { phone: '13900139000', name: '张三丰' },
      expectedRevision: created.revision
    })

    expect(updated).toMatchObject({ ok: true, revision: 2, changed: true })
    expect(store.students[0].revision).toBe(2)
    expect(userLogs).toHaveLength(2)
    expect(syncState.changes).toHaveLength(2)
    expect(syncState.outbox).toHaveLength(2)
    expect(syncState.changes.map(item => item.revision)).toEqual([1, 2])
    expect(syncState.changes[1].fields.map(item => item.field)).toContain('phone')
    expect(JSON.stringify(syncState.changes)).not.toContain('13800138000')
    expect(JSON.stringify(syncState.changes)).not.toContain('13900139000')
    expect(JSON.stringify(syncState.changes)).not.toContain('家庭隐私')
  })

  it('固定 operationId 重放时幂等，不重复推进 revision 或追加 outbox', () => {
    const { store, syncState, service } = setup()
    const operation = {
      type: 'create',
      collection: 'students',
      operationId: 'import-row-1',
      record: { id: 's1', name: '张三' }
    }
    const first = service.applyBatch([operation], { batchId: 'batch-1' })
    const second = service.applyBatch([operation], { batchId: 'batch-1' })

    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    expect(second.changed).toBe(false)
    expect(second.results[0]).toMatchObject({
      ok: true,
      duplicate: true,
      operationId: 'import-row-1'
    })
    expect(store.students).toHaveLength(1)
    expect(store.students[0].revision).toBe(1)
    expect(syncState.changes).toHaveLength(1)
    expect(syncState.outbox).toHaveLength(1)
    expect(syncState.changes[0].batchId).toBe('batch-1')
  })

  it('同一 operationId 被另一条操作复用时明确冲突', () => {
    const { syncState, service } = setup()
    service.createRecord({
      collection: 'students',
      operationId: 'same-id',
      record: { id: 's1', name: '张三' }
    })
    const conflict = service.createRecord({
      collection: 'scores',
      operationId: 'same-id',
      record: { id: 'sc1', studentId: 's1', score: 90 }
    })

    expect(conflict.ok).toBe(false)
    expect(conflict.conflict.code).toBe('operation-id-conflict')
    expect(syncState.changes).toHaveLength(1)
  })

  it('批量写入的每个操作带同一个 batchId，整批重放不重复写入', () => {
    const { store, syncState, service } = setup()
    const operations = [
      { type: 'create', collection: 'students', operationId: 'op-s1', record: { id: 's1', name: '张三' } },
      { type: 'create', collection: 'students', operationId: 'op-s2', record: { id: 's2', name: '李四' } }
    ]
    expect(service.applyBatch(operations, { batchId: 'import-1' }).ok).toBe(true)
    expect(service.applyBatch(operations, { batchId: 'import-1' }).ok).toBe(true)

    expect(store.students).toHaveLength(2)
    expect(syncState.changes.map(item => item.batchId)).toEqual(['import-1', 'import-1'])
    expect(syncState.outbox.map(item => item.batchId)).toEqual(['import-1', 'import-1'])
  })

  it('批量回退台账单独保存，不改动 change-log 的脱敏字段', () => {
    const { service } = setup()
    const result = service.applyBatch([
      {
        type: 'create',
        collection: 'students',
        operationId: 'batch-op-1',
        record: { id: 's1', name: '张三', phone: '13800138000' }
      }
    ], {
      batchId: 'batch-1',
      batchJournal: {
        kind: 'import',
        label: '学生名单导入',
        journals: {
          students: { addedIds: ['s1'], updated: [] }
        }
      }
    })

    expect(result).toMatchObject({ ok: true, batchId: 'batch-1', changed: true })
    expect(service.batches()).toEqual([{
      schemaVersion: 1,
      batchId: 'batch-1',
      kind: 'import',
      label: '学生名单导入',
      operationIds: ['batch-op-1'],
      journals: {
        students: { addedIds: ['s1'], updated: [] }
      },
      actor: '王老师',
      timestamp: '2026-10-25T03:00:00.000Z'
    }])
    expect(JSON.stringify(service.changeLog())).not.toContain('13800138000')
  })

  it('删除流水明确标记 deleted，并可从回收站恢复', () => {
    const { service } = setup()
    service.createRecord({
      collection: 'students',
      operationId: 'create-s1',
      record: { id: 's1', name: '张三' }
    })
    const deleted = service.deleteRecord({
      collection: 'students',
      id: 's1',
      operationId: 'delete-s1'
    })
    const change = service.changeLog().find(item => item.operationId === 'delete-s1')

    expect(deleted.ok).toBe(true)
    expect(change).toMatchObject({ action: 'delete', deleted: true, recordId: 's1' })
    expect(change.versionId).toBeTruthy()
    expect(service.outbox().find(item => item.operationId === 'delete-s1')).toMatchObject({
      deleted: true,
      versionId: change.versionId
    })
    expect(service.recycleBin()).toHaveLength(1)
  })

  it('本地确认可以更新 outbox 与 change 的状态，且返回副本不可反向修改内部状态', () => {
    const { service } = setup()
    service.createRecord({
      collection: 'students',
      operationId: 'create-s1',
      record: { id: 's1', name: '张三' }
    })
    service.updateRecord({
      collection: 'students',
      id: 's1',
      operationId: 'update-s1',
      patch: { name: '张三丰' }
    })
    const copy = service.changeLog()
    copy[1].fields.length = 0
    expect(service.changeLog()[1].fields.length).toBeGreaterThan(0)

    const ack = service.markOutboxSynced(['create-s1'], { syncedAt: '2026-10-25T04:00:00.000Z' })
    expect(ack).toEqual({ ok: true, count: 1 })
    expect(service.outbox()[0]).toMatchObject({
      status: 'synced',
      syncedAt: '2026-10-25T04:00:00.000Z'
    })
    expect(service.changeLog()[0].syncStatus).toBe('synced')
  })

  it('v4 旧数据补空同步结构，不改用户业务数据', () => {
    const old = {
      schemaVersion: 4,
      students: [{ id: 's1', name: '张三' }],
      settings: { schemaVersion: 4, userName: '王老师' }
    }
    const migrated = migrateBackup(old)

    expect(SCHEMA_VERSION).toBe(10)
    expect(migrated.data.schemaVersion).toBe(10)
    expect(migrated.data.students).toEqual(old.students)
    expect(migrated.data.syncState).toEqual({ schemaVersion: 1, changes: [], outbox: [], batches: [] })
  })

  it('备份往返保留独立同步流水', async () => {
    const syncState = {
      schemaVersion: 1,
      changes: [{ changeId: 'op-1', operationId: 'op-1', action: 'create', collection: 'students' }],
      outbox: [{ id: 'outbox-op-1', operationId: 'op-1', status: 'pending' }]
    }
    const source = { syncState, settings: {}, students: [{ id: 's1', name: '张三' }] }
    const backup = buildBackupPayload(source)
    let restored = null
    const target = {
      settings: {},
      async restoreFromSnapshot(data) { restored = data }
    }

    expect(backup.syncState).toEqual(syncState)
    const applied = await applyBackup(target, backup)
    expect(applied.ok).toBe(true)
    expect(restored.syncState).toEqual(syncState)
  })
})
