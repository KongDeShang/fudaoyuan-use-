import { describe, expect, it, vi } from 'vitest'
import {
  applyIncomingOperations, buildConflictResolution, buildWireOperations,
  detectLocalConflicts, maxSequenceByDevice, toIncomingMutations
} from '../src/renderer/src/apps/cadre/cadreSync.js'

describe('班内同步渲染层纯逻辑（ADR-011）', () => {
  it('buildWireOperations：只取 pending 且有 sequence 的 outbox，create 带快照、update 只带字段 diff', () => {
    const store = {
      students: [{ id: 's1', name: '张三', revision: 2 }],
      mutations: {
        outbox: () => [
          { operationId: 'op-1', collection: 'students', recordId: 's1', action: 'create', status: 'pending', sequence: 1, revision: 1, enqueuedAt: 't1' },
          { operationId: 'op-2', collection: 'students', recordId: 's1', action: 'update', status: 'pending', sequence: 2, revision: 2, enqueuedAt: 't2' },
          { operationId: 'op-3', collection: 'students', recordId: 's2', action: 'delete', status: 'pending', sequence: 3, revision: 3, enqueuedAt: 't3' },
          { operationId: 'op-4', collection: 'students', recordId: 's1', action: 'update', status: 'synced', sequence: 4, revision: 3, enqueuedAt: 't4' }
        ],
        changeLog: () => [
          { operationId: 'op-1', actor: '张三（班长）', role: 'cadre' },
          { operationId: 'op-2', actor: '张三（班长）', role: 'cadre', fields: [{ field: 'name', old: '张', new: '张三' }] },
          { operationId: 'op-3', actor: '张三（班长）', role: 'cadre' }
        ]
      }
    }
    const wires = buildWireOperations(store, 'dev-a')
    expect(wires).toHaveLength(3)
    expect(wires[0]).toMatchObject({ operationId: 'op-1', action: 'create', record: { name: '张三' } })
    // S-5：update 只发字段 diff，不再整条快照覆盖对端其他字段。
    expect(wires[1]).toMatchObject({ operationId: 'op-2', action: 'update', patch: { name: '张三' } })
    expect(wires[1].record).toBeUndefined()
    expect(wires[1].fields).toEqual(['name'])
    expect(wires[2]).toMatchObject({ operationId: 'op-3', action: 'delete' })
    expect(wires[2].record).toBeUndefined()
    expect(wires[0].actor).toBe('张三（班长）')
    expect(wires[0].role).toBe('cadre')
  })

  it('toIncomingMutations：保留 operationId，动作映射正确', () => {
    const mutations = toIncomingMutations([
      { operationId: 'op-1', collection: 'students', recordId: 's1', action: 'create', record: { id: 's1' } },
      { operationId: 'op-2', collection: 'students', recordId: 's1', action: 'update', record: { id: 's1', name: '张三丰' } },
      { operationId: 'op-3', collection: 'students', recordId: 's2', action: 'delete' }
    ], 'dev-b')
    expect(mutations[0]).toMatchObject({ type: 'create', operationId: 'op-1', record: { id: 's1' } })
    expect(mutations[1]).toMatchObject({ type: 'update', patch: { name: '张三丰' } })
    expect(mutations[2]).toMatchObject({ type: 'delete', id: 's2' })
    expect(mutations[0].originDeviceId).toBe('dev-b')
  })

  it('toIncomingMutations：把来源操作人一起带进结构化留痕', () => {
    const mutations = toIncomingMutations([
      { operationId: 'op-1', collection: 'students', recordId: 's1', action: 'update', record: { id: 's1', name: '张三丰' }, actor: '李四（班委）', role: 'cadre' }
    ], 'dev-b')
    expect(mutations[0]).toMatchObject({ originDeviceId: 'dev-b', originActor: '李四（班委）', originRole: 'cadre' })
  })

  it('detectLocalConflicts：字段级检测，各改各的不误判，同字段/删除才算冲突', () => {
    const store = {
      students: [{ id: 's1', name: '张三', phone: '111', note: 'a' }],
      mutations: {
        changeLog: () => [
          { collection: 'students', recordId: 's1', syncStatus: 'pending', fields: [{ field: 'name' }] }
        ]
      }
    }
    // 本地改了 name，远端只改 phone → 不冲突
    const noConflict = detectLocalConflicts(store, [
      { operationId: 'op-1', collection: 'students', recordId: 's1', action: 'update', record: { id: 's1', name: '张三', phone: '222' } }
    ], 'dev-b')
    expect(noConflict.conflicts).toHaveLength(0)
    expect(noConflict.toApply).toHaveLength(1)

    // 本地改了 name，远端也改 name → 冲突
    const conflict = detectLocalConflicts(store, [
      { operationId: 'op-2', collection: 'students', recordId: 's1', action: 'update', record: { id: 's1', name: '张三三', phone: '111' }, deviceId: 'dev-b', sequence: 7 }
    ], 'dev-b')
    expect(conflict.conflicts).toHaveLength(1)
    expect(conflict.conflicts[0]).toMatchObject({ field: 'name', peerDeviceId: 'dev-b', deviceId: 'dev-b', sequence: 7 })

    // create 永远先应用；delete 在本地有未同步改动时进冲突
    const mixed = detectLocalConflicts(store, [
      { operationId: 'op-3', collection: 'students', recordId: 's2', action: 'create', record: { id: 's2', name: '李四' } },
      { operationId: 'op-4', collection: 'students', recordId: 's1', action: 'delete' }
    ], 'dev-b')
    expect(mixed.toApply.map(o => o.action)).toEqual(['create'])
    expect(mixed.conflicts).toHaveLength(1)
  })

  it('applyIncomingOperations 经 mutation.applyBatch 落地，缺失服务时如实报错', () => {
    const applyBatch = vi.fn(() => ({ ok: true, changed: true }))
    const store = { mutations: { applyBatch } }
    const result = applyIncomingOperations(store, [
      { operationId: 'op-1', collection: 'students', recordId: 's1', action: 'create', record: { id: 's1' } }
    ], 'dev-b')
    expect(result.ok).toBe(true)
    expect(applyBatch).toHaveBeenCalledTimes(1)
    expect(applyBatch.mock.calls[0][1]).toMatchObject({ reason: '局域网同步', notifyAudit: false })

    expect(applyIncomingOperations({}, [], 'dev-b')).toEqual({ ok: false, reason: 'no-mutation-service', skipped: [] })
  })

  it('maxSequenceByDevice：按设备取最大 sequence', () => {
    const result = maxSequenceByDevice([
      { deviceId: 'dev-a', sequence: 2 },
      { deviceId: 'dev-a', sequence: 5 },
      { deviceId: 'dev-b', sequence: 3 }
    ])
    expect(result).toEqual({ 'dev-a': 5, 'dev-b': 3 })
  })

  it('buildConflictResolution：local 不写，remote 覆盖，merge 只补本地空字段', () => {
    const conflict = {
      collection: 'students',
      recordId: 's1',
      local: { id: 's1', name: '张三丰', phone: '', note: null },
      remote: { id: 's1', name: '张三三', phone: '138', note: '远程备注' }
    }
    expect(buildConflictResolution({}, conflict, 'local')).toBeNull()
    expect(buildConflictResolution({}, conflict, 'remote')).toEqual({
      type: 'update', collection: 'students', id: 's1', patch: { name: '张三三', phone: '138', note: '远程备注' }
    })
    expect(buildConflictResolution({}, conflict, 'merge')).toEqual({
      type: 'update', collection: 'students', id: 's1', patch: { phone: '138', note: '远程备注' }
    })
  })

  it('P0-2：入账的冲突也要推进游标（对端不再无限重发）', async () => {
    const { receiveIncomingOperations } = await import('../src/renderer/src/apps/cadre/cadreSyncCycle.js')
    const advanced = []
    const store = {
      students: [{ id: 's1', name: '张三', phone: '111' }],
      mutations: {
        changeLog: () => [{ collection: 'students', recordId: 's1', syncStatus: 'pending', fields: [{ field: 'name' }] }],
        applyBatch: () => ({ ok: true, changed: true })
      }
    }
    const result = await receiveIncomingOperations({
      store,
      operations: [
        { operationId: 'op-1', collection: 'students', recordId: 's1', action: 'update', record: { id: 's1', name: '张三三' }, deviceId: 'dev-b', sequence: 9 }
      ],
      sourceDeviceId: 'dev-b',
      isMonitor: false,
      deps: {
        conflict: async (c) => ({ ok: true, conflict: { ...c, id: 'cf-1' } }),
        resolveConflict: async () => ({ ok: true }),
        advanceCursor: async ({ remoteDeviceId, sequence }) => { advanced.push([remoteDeviceId, sequence]) },
        prune: async () => {}
      }
    })
    expect(result.ok).toBe(true)
    expect(advanced).toContainEqual(['dev-b', 9])
  })
})
