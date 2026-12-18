import { describe, expect, it } from 'vitest'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'

function makeService(seed = {}) {
  const collections = {
    focus: [],
    talks: [],
    ...seed
  }
  const dirty = []
  let n = 0
  const service = createMutationService({
    getCollection: name => collections[name],
    markDirty: name => dirty.push(name),
    now: () => new Date('2026-10-25T08:00:00.000Z'),
    createOperationId: () => `op-${++n}`,
    createVersionId: () => `ver-${n}`,
    actor: '张老师',
    role: 'counselor',
    deviceId: 'device-1'
  })
  return { collections, dirty, service }
}

describe('mutation contract · 设备写闸门（L-7）', () => {
  it('有 deviceId 且设备不可写时拒绝；无 deviceId / 可写时放行', () => {
    const students = []
    const service = createMutationService({
      getCollection: (name) => (name === 'students' ? students : undefined),
      markDirty: () => {},
      canDeviceWrite: (deviceId) => deviceId === 'dev-ok'
    })
    const denied = service.createRecord({
      collection: 'students', record: { id: 's1', name: '张三' }, deviceId: 'dev-revoked'
    })
    expect(denied.ok).toBe(false)
    expect(denied.conflict?.code).toBe('device-revoked')
    expect(service.createRecord({
      collection: 'students', record: { id: 's2', name: '李四' }, deviceId: 'dev-ok'
    }).ok).toBe(true)
    expect(service.createRecord({
      collection: 'students', record: { id: 's3', name: '王五' }
    }).ok).toBe(true)
  })
})

describe('mutation contract · 创建', () => {
  it('返回稳定结果形状，并写入 revision、操作号和审计元数据', () => {
    const { collections, dirty, service } = makeService()
    const result = service.createRecord({
      collection: 'focus',
      record: { id: 'f1', studentName: '张伟', level: 'L1' },
      reason: '手工建档'
    })

    expect(result).toMatchObject({
      ok: true,
      operationId: 'op-1',
      revision: 1,
      changed: true,
      conflict: null
    })
    expect(Object.keys(result).sort()).toEqual([
      'changed', 'conflict', 'ok', 'operationId', 'record', 'revision'
    ])
    expect(result.record).toMatchObject({ id: 'f1', studentName: '张伟', revision: 1 })
    expect(collections.focus).toEqual([result.record])
    expect(dirty).toEqual(['focus'])
    expect(service.auditEntries()).toEqual([
      expect.objectContaining({
        operationId: 'op-1',
        recordId: 'f1',
        action: '添加',
        actor: '张老师',
        role: 'counselor',
        deviceId: 'device-1',
        revision: 1,
        syncStatus: 'pending',
        reason: '手工建档'
      })
    ])
  })

  it('operationId 每次唯一', () => {
    const { service } = makeService()
    const ids = Array.from({ length: 20 }, (_, i) => service.createRecord({
      collection: 'focus',
      record: { id: `f${i}`, studentName: `学生${i}` }
    }).operationId)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('重复记录 id 明确冲突，不追加第二条', () => {
    const { collections, service } = makeService({
      focus: [{ id: 'f1', studentName: '张伟', revision: 1 }]
    })
    const result = service.createRecord({
      collection: 'focus',
      record: { id: 'f1', studentName: '李娜' }
    })
    expect(result.ok).toBe(false)
    expect(result.conflict.code).toBe('duplicate-record-id')
    expect(collections.focus).toHaveLength(1)
  })
})

describe('mutation contract · 更新', () => {
  it('空修改不生成操作、不增加 revision、不写审计', () => {
    const record = { id: 'f1', studentName: '张伟', level: 'L1', revision: 1 }
    const { dirty, service } = makeService({ focus: [record] })
    const result = service.updateRecord({
      collection: 'focus',
      id: 'f1',
      patch: { level: 'L1', notes: '' },
      expectedRevision: 1
    })
    expect(result).toMatchObject({
      ok: true,
      changed: false,
      operationId: null,
      revision: 1,
      conflict: null
    })
    expect(service.auditEntries()).toEqual([])
    expect(dirty).toEqual([])
  })

  it('revision 不匹配时拒绝覆盖并保留当前记录', () => {
    const record = { id: 'f1', studentName: '张伟', level: 'L2', revision: 3 }
    const { service } = makeService({ focus: [record] })
    const result = service.updateRecord({
      collection: 'focus',
      id: 'f1',
      patch: { level: 'L1' },
      expectedRevision: 2
    })
    expect(result.ok).toBe(false)
    expect(result.conflict).toMatchObject({ code: 'revision-mismatch', expected: 2, actual: 3 })
    expect(record.level).toBe('L2')
  })

  it('敏感字段变化只记录“发生过变化”，审计里不留原值', () => {
    const record = {
      id: 'f1',
      studentName: '张伟',
      phone: '13800000001',
      idCard: '130101200001010011',
      revision: 1
    }
    const { service } = makeService({ focus: [record] })
    const result = service.updateRecord({
      collection: 'focus',
      id: 'f1',
      patch: { phone: '13900000002', idCard: '130101200001010022' },
      expectedRevision: 1
    })
    expect(result.revision).toBe(2)
    const [entry] = service.auditEntries()
    const serialized = JSON.stringify(entry)
    expect(serialized).not.toContain('13800000001')
    expect(serialized).not.toContain('13900000002')
    expect(serialized).not.toContain('130101200001010011')
    expect(serialized).not.toContain('130101200001010022')
    expect(entry.diff.map(item => item.field)).toEqual(['phone', 'idCard'])
    expect(entry.diff.every(item => item.redacted === true)).toBe(true)
  })
})

describe('mutation contract · 软删除与恢复', () => {
  it('删除移入回收站，恢复回原位置并继续递增 revision', () => {
    const { collections, service } = makeService({
      focus: [
        { id: 'f1', studentName: '张伟', revision: 1 },
        { id: 'f2', studentName: '李娜', revision: 1 }
      ]
    })
    const deleted = service.deleteRecord({ collection: 'focus', id: 'f1', expectedRevision: 1 })
    expect(deleted).toMatchObject({ ok: true, revision: 2, versionId: 'ver-1' })
    expect(collections.focus.map(item => item.id)).toEqual(['f2'])
    expect(service.recycleBin()).toHaveLength(1)

    const restored = service.restoreRecord({
      collection: 'focus',
      id: 'f1',
      versionId: deleted.versionId
    })
    expect(restored).toMatchObject({ ok: true, revision: 3 })
    expect(collections.focus.map(item => item.id)).toEqual(['f1', 'f2'])
    expect(service.recycleBin()).toEqual([])
  })

  it('同一条记录不能恢复两次', () => {
    const { service } = makeService({
      focus: [{ id: 'f1', studentName: '张伟', revision: 1 }]
    })
    const deleted = service.deleteRecord({ collection: 'focus', id: 'f1', expectedRevision: 1 })
    service.restoreRecord({ collection: 'focus', id: 'f1', versionId: deleted.versionId })
    const again = service.restoreRecord({ collection: 'focus', id: 'f1', versionId: deleted.versionId })
    expect(again.ok).toBe(false)
    expect(again.conflict.code).toBe('record-already-active')
  })
})

describe('mutation contract · 批处理原子性', () => {
  it('成功批次一次标脏，并返回全部操作号', () => {
    const { collections, dirty, service } = makeService({
      focus: [{ id: 'f1', studentName: '张伟', level: 'L1', revision: 1 }]
    })
    const result = service.applyBatch([
      {
        type: 'update',
        collection: 'focus',
        id: 'f1',
        patch: { level: 'L2' },
        expectedRevision: 1
      },
      {
        type: 'create',
        collection: 'focus',
        record: { id: 'f2', studentName: '李娜' }
      }
    ], { reason: '批量调整' })

    expect(result.ok).toBe(true)
    expect(result.operationIds).toHaveLength(2)
    expect(collections.focus).toHaveLength(2)
    expect(dirty).toEqual(['focus'])
    expect(service.auditEntries()).toHaveLength(2)
  })

  it('批量操作可只保留内部审计，不逐条推送用户日志', () => {
    const audited = []
    const collections = { focus: [{ id: 'f1', studentName: '张伟', level: 'L1', revision: 1 }] }
    const service = createMutationService({
      getCollection: name => collections[name],
      onAudit: entry => audited.push(entry)
    })
    const result = service.applyBatch([
      {
        type: 'update',
        collection: 'focus',
        id: 'f1',
        patch: { level: 'L2' },
        expectedRevision: 1
      }
    ], { notifyAudit: false })

    expect(result.ok).toBe(true)
    expect(audited).toEqual([])
    expect(service.auditEntries()).toHaveLength(1)
  })

  it('后续操作冲突时整批回滚，不留下半截记录或审计', () => {
    const first = { id: 'f1', studentName: '张伟', level: 'L1', revision: 1 }
    const { collections, dirty, service } = makeService({ focus: [first] })
    const result = service.applyBatch([
      {
        type: 'update',
        collection: 'focus',
        id: 'f1',
        patch: { level: 'L2' },
        expectedRevision: 1
      },
      {
        type: 'update',
        collection: 'focus',
        id: 'missing',
        patch: { level: 'L3' },
        expectedRevision: 1
      }
    ])

    expect(result.ok).toBe(false)
    expect(result.conflict.code).toBe('record-not-found')
    expect(collections.focus).toEqual([{ ...first }])
    expect(dirty).toEqual([])
    expect(service.auditEntries()).toEqual([])
  })

  it('执行器意外抛错时同样整批回滚，不让异常绕过原子性', () => {
    const record = { id: 'f1', studentName: '张伟', level: 'L1', revision: 1 }
    const collections = { focus: [record] }
    const dirty = []
    let calls = 0
    const service = createMutationService({
      getCollection: name => collections[name],
      markDirty: name => dirty.push(name),
      createOperationId: () => {
        calls += 1
        if (calls === 2) throw new Error('操作号生成失败')
        return `op-${calls}`
      }
    })

    const result = service.applyBatch([
      {
        type: 'update',
        collection: 'focus',
        id: 'f1',
        patch: { level: 'L2' },
        expectedRevision: 1
      },
      {
        type: 'update',
        collection: 'focus',
        id: 'f1',
        patch: { level: 'L3' },
        expectedRevision: 2
      }
    ])

    expect(result.ok).toBe(false)
    expect(result.conflict.code).toBe('mutation-failed')
    expect(collections.focus).toEqual([{ ...record }])
    expect(dirty).toEqual([])
    expect(service.auditEntries()).toEqual([])
  })
})

describe('mutation contract · 失败路径', () => {
  it('集合不存在时明确失败', () => {
    const { service } = makeService()
    const result = service.createRecord({ collection: 'nope', record: { id: 'x' } })
    expect(result.ok).toBe(false)
    expect(result.conflict.code).toBe('collection-not-found')
  })

  it('无 id 的新记录明确失败，不生成空 id', () => {
    const { service } = makeService()
    const result = service.createRecord({ collection: 'focus', record: { studentName: '张伟' } })
    expect(result.ok).toBe(false)
    expect(result.conflict.code).toBe('record-id-required')
  })
})

describe('mutation contract · 回收站持久化（S1-2）', () => {
  function makePersistentService(syncState, collections) {
    let n = 0
    const service = createMutationService({
      getCollection: name => collections[name],
      getSyncState: () => syncState,
      markDirty: () => {},
      now: () => new Date('2026-10-25T08:00:00.000Z'),
      createOperationId: () => `op-${++n}`,
      createVersionId: () => `ver-${n}`,
      actor: '张老师',
      role: 'counselor',
      deviceId: 'device-1'
    })
    return service
  }

  it('墓碑随 getSyncState 对象持久化，服务重建（模拟重启）后仍可 restoreRecord', () => {
    // 共享同一个 syncState 对象 = 模拟 IndexedDB 持久化的那份状态。
    const syncState = { schemaVersion: 1, changes: [], outbox: [], batches: [] }
    const collections = { focus: [{ id: 'f1', studentName: '张伟', revision: 1 }] }

    const before = makePersistentService(syncState, collections)
    const deleted = before.deleteRecord({ collection: 'focus', id: 'f1', expectedRevision: 1 })
    expect(deleted.ok).toBe(true)
    // 墓碑已写入持久化 syncState，而不是挂在实例内存里。
    expect(Array.isArray(syncState.recycleBin)).toBe(true)
    expect(syncState.recycleBin).toHaveLength(1)

    // 重建服务（新实例）= 模拟重启后内存态丢失、仅剩持久化状态。
    const after = makePersistentService(syncState, collections)
    const restored = after.restoreRecord({
      collection: 'focus',
      id: 'f1',
      versionId: deleted.versionId
    })
    expect(restored.ok).toBe(true)
    expect(restored.revision).toBe(3)
    expect(collections.focus.map(item => item.id)).toEqual(['f1'])
    expect(syncState.recycleBin).toEqual([])
  })

  it('损坏/缺省 recycleBin 时 syncState 归一化兜底，不抛错', () => {
    const syncState = { schemaVersion: 1, changes: [], outbox: [], batches: [] }
    const collections = { focus: [] }
    const service = makePersistentService(syncState, collections)
    // syncState() 首次调用即把 recycleBin 归一化为数组。
    expect(service.recycleBin()).toEqual([])
    expect(Array.isArray(syncState.recycleBin)).toBe(true)
  })
})
