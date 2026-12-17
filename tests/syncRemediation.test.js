import { describe, expect, it, vi } from 'vitest'
import { createSyncStore } from '../src/main/cadre/syncStore.js'
import { createSyncRuntime } from '../src/main/cadre/syncRuntime.js'
import { routeRequest } from '../src/main/cadre/syncServer.js'
import { createSession, authorize } from '../src/main/cadre/syncAuth.js'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'
import {
  buildConflictResolution, buildWireOperationsDetailed, detectLocalConflicts, toIncomingMutationsDetailed
} from '../src/renderer/src/apps/cadre/cadreSync.js'
import { createCadreBackgroundSync } from '../src/renderer/src/apps/cadre/cadreBackgroundSync.js'
import {
  applyClassPackageImport, buildClassPackageImport, undoClassPackageImport
} from '../src/renderer/src/utils/cadre/classPackageImport.js'
import { CLASS_PACKAGE_MODULES } from '../src/renderer/src/utils/cadre/classPackageModules.js'
import { ALLOWED_MODULES } from '../src/main/cadre/classPackage.js'

/** 最小内存 fs：syncStore 只用到 readFileSync/writeFileSync。 */
function memFs() {
  const files = new Map()
  return {
    readFileSync: (target) => {
      const key = String(target)
      if (!files.has(key)) throw new Error('ENOENT')
      return files.get(key)
    },
    writeFileSync: (target, data) => { files.set(String(target), String(data)) },
    files
  }
}

function op(sequence, extra = {}) {
  return {
    operationId: `op-${sequence}`,
    deviceId: 'dev-a',
    sequence,
    collection: 'students',
    recordId: `s${sequence}`,
    action: 'create',
    record: { id: `s${sequence}`, name: `学生${sequence}` },
    revision: 1,
    ...extra
  }
}

describe('S-2 · 中继日志裁剪只认「对端已拉走」的位点', () => {
  it('没有任何对端确认时不按序号删；全部对端追平后才裁', () => {
    const fs = memFs()
    const store = createSyncStore({ dir: 'C:/tmp', fs, now: () => '2026-12-02T00:00:00.000Z' })
    store.bindClass('cls_1')
    store.putSession({ deviceId: 'dev-b', classId: 'cls_1', token: 'tb' })
    store.putSession({ deviceId: 'dev-c', classId: 'cls_1', token: 'tc' })
    store.appendOperations([op(1), op(2), op(3)], 'dev-a')

    // 还没有任何 peer 拉过：一条都不能删（这正是「A 推完就把日志划掉」的错误做法）。
    expect(store.pruneOperations({}).kept).toBe(3)

    store.recordPeerServed('dev-b', { 'dev-a': 3 })
    store.recordPeerServed('dev-c', { 'dev-a': 1 })
    expect(store.peerAck()).toEqual({ 'dev-a': 1 })
    // C 只拉到 1，2/3 必须继续留给 C。
    expect(store.pruneOperations({}).kept).toBe(2)

    store.recordPeerServed('dev-c', { 'dev-a': 3 })
    expect(store.peerAck()).toEqual({ 'dev-a': 3 })
    expect(store.pruneOperations({}).kept).toBe(0)
  })

  it('M-7：日志裁掉后，滚动窗口仍能判重', () => {
    const fs = memFs()
    const store = createSyncStore({ dir: 'C:/tmp', fs, now: () => '2026-12-02T00:00:00.000Z' })
    store.bindClass('cls_1')
    store.appendOperations([op(1), op(2)], 'dev-a')
    store.pruneOperations({ maxEntries: 1 })
    expect(store.snapshot().operations).toHaveLength(1)
    // 重放第一条：日志里已经没有了，但 seenOperationIds 记得。
    expect(store.appendOperations([op(1)], 'dev-a')).toMatchObject({ added: 0 })
  })
})

describe('S-2 · /pull 记录对端位点，/push 限流并回传跳过原因', () => {
  function deps(overrides = {}) {
    return {
      getIdentity: () => ({ deviceId: 'hub' }),
      getClassId: () => 'cls_1',
      pair: () => ({ ok: true }),
      authorize: () => ({ ok: true }),
      applyOperations: vi.fn(async () => ({ ok: true, applied: 1, operationIds: ['op-1'], skipped: [] })),
      operationsSince: () => [],
      operationsSincePage: async () => ({ operations: [{ deviceId: 'dev-b', sequence: 5 }], hasMore: false }),
      recordServed: vi.fn(),
      ...overrides
    }
  }

  it('拉取成功后按来源设备记录已服务序号', async () => {
    const d = deps()
    const result = await routeRequest(d, {
      method: 'POST', url: '/pull', body: { deviceId: 'dev-a', classId: 'cls_1', token: 't', cursors: {} }
    })
    expect(result.status).toBe(200)
    expect(d.recordServed).toHaveBeenCalledWith('dev-a', { 'dev-b': 5 })
  })

  it('L-4：单批超过 500 条直接要求分批', async () => {
    const d = deps()
    const operations = Array.from({ length: 501 }, (_, i) => op(i + 1))
    const result = await routeRequest(d, {
      method: 'POST', url: '/push', body: { deviceId: 'dev-a', classId: 'cls_1', token: 't', operations }
    })
    expect(result.status).toBe(413)
    expect(result.body.code).toBe('PAGE_REQUIRED')
    expect(d.applyOperations).not.toHaveBeenCalled()
  })

  it('S-3：把 applyOperations 返回的 skipped 透传给发送方', async () => {
    const d = deps({
      applyOperations: async () => ({
        ok: true,
        applied: 0,
        operationIds: [],
        skipped: [{ operationId: 'op-9', code: 'record-required', message: '缺少记录内容' }]
      })
    })
    const result = await routeRequest(d, {
      method: 'POST', url: '/push', body: { deviceId: 'dev-a', classId: 'cls_1', token: 't', operations: [op(1)] }
    })
    expect(result.body.skipped).toHaveLength(1)
    expect(result.body.skipped[0].code).toBe('record-required')
  })
})

describe('M-9 · 入站操作身份与序号净化', () => {
  it('伪造 deviceId 被改写为认证设备，越界序号被拒', async () => {
    const runtime = createSyncRuntime({ dir: 'C:/tmp', deviceId: 'hub', fs: memFs() })
    runtime.init({ classId: 'cls_1', name: '班长机', isMonitor: true })
    const result = await runtime.serverDeps().applyOperations([
      op(1, { deviceId: 'evil' }),
      op(9_999_999, { operationId: 'op-poison' })
    ], 'dev-a')
    expect(result.skipped).toEqual([expect.objectContaining({ operationId: 'op-poison', code: 'sequence-invalid' })])
    const log = runtime.store.snapshot().operations
    expect(log).toHaveLength(1)
    // 对端自报的 deviceId 不采信，一律记在认证设备名下。
    expect(log[0].deviceId).toBe('dev-a')
  })
})

describe('S-5 / S-3 · wire 操作只带字段 diff，坏操作单独回传', () => {
  it('update 只发改动字段 + baseRevision', () => {
    const store = {
      students: [{ id: 's1', name: '张三', phone: '111', revision: 3 }],
      mutations: {
        outbox: () => [{ operationId: 'op-u', collection: 'students', recordId: 's1', action: 'update', status: 'pending', sequence: 2, revision: 3, enqueuedAt: 't' }],
        changeLog: () => [{ operationId: 'op-u', actor: '李四', fields: [{ field: 'name', old: '张', new: '张三' }], previousRevision: 2 }]
      }
    }
    const { operations } = buildWireOperationsDetailed(store, 'dev-a')
    expect(operations[0].patch).toEqual({ name: '张三' })
    expect(operations[0].record).toBeUndefined()
    expect(operations[0].baseRevision).toBe(2)
  })

  it('记录已被删除的 create 不再进 wire，而是进 dropped（S-3 卡死根因）', () => {
    const store = {
      students: [],
      mutations: {
        outbox: () => [{ operationId: 'op-c', collection: 'students', recordId: 'gone', action: 'create', status: 'pending', sequence: 1 }],
        changeLog: () => []
      }
    }
    const { operations, dropped } = buildWireOperationsDetailed(store, 'dev-a')
    expect(operations).toHaveLength(0)
    expect(dropped[0]).toMatchObject({ operationId: 'op-c', code: 'record-required' })
  })

  it('缺少记录内容的入站 create 被跳过而不是拖垮整批', () => {
    const { mutations, skipped } = toIncomingMutationsDetailed([
      { operationId: 'op-1', collection: 'students', recordId: 's1', action: 'create' },
      { operationId: 'op-2', collection: 'students', recordId: 's1', action: 'delete' }
    ], 'dev-b')
    expect(mutations).toHaveLength(1)
    expect(skipped[0]).toMatchObject({ operationId: 'op-1', code: 'record-required' })
  })
})

describe('S-3 · applyBatch 逐条跳过 + 未能同步清单', () => {
  it('continueOnError 时坏操作只跳过自己，其余照常落地', () => {
    const store = { students: [] }
    const mutation = createMutationService({ getCollection: (name) => store[name], markDirty: () => {} })
    const result = mutation.applyBatch([
      { type: 'create', collection: 'students', id: 's1', record: { id: 's1', name: '张三' }, operationId: 'op-1' },
      { type: 'create', collection: 'students', id: 's2', record: { id: 's2', name: '李四' }, operationId: 'op-1' },
      { type: 'update', collection: 'students', id: 'nope', patch: { name: 'x' }, operationId: 'op-3' }
    ], { continueOnError: true })
    expect(result.ok).toBe(true)
    expect(result.skipped.map((item) => item.code)).toEqual(['operation-id-conflict', 'record-not-found'])
    expect(store.students).toHaveLength(1)

    mutation.recordDeadLetters(result.skipped, { direction: 'push' })
    expect(mutation.deadLetters()).toHaveLength(2)
    expect(mutation.clearDeadLetters().removed).toBe(2)
    expect(mutation.deadLetters()).toHaveLength(0)
  })

  it('M-7：operationId 在 change-log 裁剪后仍判重', () => {
    const store = { students: [] }
    const mutation = createMutationService({ getCollection: (name) => store[name], markDirty: () => {} })
    mutation.createRecord({ collection: 'students', record: { id: 's1', name: '张三' }, operationId: 'op-keep' })
    // 把 change-log 裁空，模拟 30 天后窗口滚动。
    const state = mutation.syncState()
    state.changes = []
    const duplicate = mutation.createRecord({ collection: 'students', record: { id: 's1', name: '张三' }, operationId: 'op-keep' })
    expect(duplicate).toMatchObject({ ok: true, duplicate: true, changed: false })
  })
})

describe('M-3 / M-4 · 冲突按字段裁定，删除冲突单独分支', () => {
  const store = {
    students: [{ id: 's1', name: '张三', phone: '111' }],
    mutations: {
      changeLog: () => [{ collection: 'students', recordId: 's1', syncStatus: 'pending', fields: [{ field: 'name' }, { field: 'phone' }] }]
    }
  }

  it('多字段冲突落 fields 数组，按字段写回', () => {
    const { conflicts } = detectLocalConflicts(store, [{
      operationId: 'op-1', deviceId: 'dev-b', sequence: 4, collection: 'students', recordId: 's1',
      action: 'update', patch: { name: '张三三', phone: '222' }
    }], 'dev-b')
    expect(conflicts[0].fields).toEqual(['name', 'phone'])
    const plan = buildConflictResolution(store, conflicts[0], 'remote')
    expect(plan).toMatchObject({ type: 'update', patch: { name: '张三三', phone: '222' } })
    expect(Object.keys(plan.patch)).not.toContain('name、phone')
  })

  it('删除冲突：接受删除才会删，保留本地不写', () => {
    const { conflicts } = detectLocalConflicts(store, [{
      operationId: 'op-2', deviceId: 'dev-b', sequence: 5, collection: 'students', recordId: 's1', action: 'delete'
    }], 'dev-b')
    expect(conflicts[0].kind).toBe('delete')
    expect(buildConflictResolution(store, conflicts[0], 'local')).toBeNull()
    expect(buildConflictResolution(store, conflicts[0], 'remote')).toEqual({
      type: 'delete', collection: 'students', id: 's1'
    })
  })
})

describe('M-8 / L-9 · 会话有效期与加密随机', () => {
  it('过期会话被拒，未过期放行', () => {
    const expired = createSession({ deviceId: 'dev-a', classId: 'cls_1', token: 't' }, 'tok', { ttlMs: 1000, now: Date.now() - 5000 })
    expect(authorize({ classId: 'cls_1', deviceId: 'dev-a', token: 'tok' }, expired, []))
      .toEqual({ ok: false, code: 'SESSION_EXPIRED', reason: '会话已过期，请重新输入加入码' })
    const fresh = createSession({ deviceId: 'dev-a', classId: 'cls_1', token: 't' }, 'tok')
    expect(authorize({ classId: 'cls_1', deviceId: 'dev-a', token: 'tok' }, fresh, [])).toEqual({ ok: true })
  })
})

describe('S-4 · 主节点后台也要发布本机改动', () => {
  it('主节点 tick 会 setOutbox，且不向自己 runCycle', async () => {
    const store = {
      students: [{ id: 's1', name: '张三', revision: 2 }],
      dbReady: true,
      settings: {
        cadreWorkspace: { classId: 'cls_1', isMonitor: true, name: '机械2401班' },
        userName: '张三'
      },
      mutations: {
        outbox: () => [{ operationId: 'op-1', collection: 'students', recordId: 's1', action: 'update', status: 'pending', sequence: 1, revision: 2, enqueuedAt: 't' }],
        changeLog: () => [{ operationId: 'op-1', fields: [{ field: 'name' }] }],
        outboxCount: () => 1
      }
    }
    const deps = {
      init: vi.fn(async () => ({ ok: true })),
      start: vi.fn(async () => ({ ok: true })),
      status: vi.fn(async () => ({ ok: true, status: { classId: 'cls_1', hub: null, head: { count: 1, updatedAt: '', lastOperationId: '' } } })),
      hello: vi.fn(),
      setOutbox: vi.fn(async () => ({ ok: true })),
      runCycle: vi.fn()
    }
    const background = createCadreBackgroundSync({ store, deviceId: () => 'dev-a', deps })
    const result = await background.tick()
    expect(result).toMatchObject({ ok: true, isMonitor: true })
    expect(deps.setOutbox).toHaveBeenCalled()
    expect(deps.setOutbox.mock.calls[0][0][0]).toMatchObject({ operationId: 'op-1', patch: { name: '张三' } })
    expect(deps.runCycle).not.toHaveBeenCalled()
  })
})

describe('M-10 / M-12 / M-13 · 交接包模块清单、校验与撤销', () => {
  it('渲染层模块清单与主进程白名单一致', () => {
    expect([...CLASS_PACKAGE_MODULES].sort()).toEqual([...ALLOWED_MODULES].sort())
  })

  function importFixture() {
    const store = { students: [], talks: [] }
    const mutation = createMutationService({ getCollection: (name) => store[name], markDirty: () => {} })
    store.mutations = mutation
    const manifest = { packageId: 'pkg-9', classId: 'cls_1', className: '计算机1班', moduleList: ['students'], exportedBy: '班长', exportedAt: '2026-12-01' }
    const modules = { students: [{ id: 's1', studentNo: '2024001', name: '张三', class: '计算机1班' }] }
    return { store, manifest, modules }
  }

  it('缺姓名的学生被拦下并进 invalidRows', () => {
    const { store, manifest } = importFixture()
    const plan = buildClassPackageImport(store, manifest, {
      students: [{ id: 's2', studentNo: '2024002', class: '计算机1班' }]
    })
    expect(plan.operations).toHaveLength(0)
    expect(plan.invalidRows[0]).toMatchObject({ recordId: 's2', message: '缺少学生姓名' })
  })

  it('M-6：同包内容变了二次导入能更新，不再是静默跳过', () => {
    const { store, manifest, modules } = importFixture()
    expect(applyClassPackageImport(store, buildClassPackageImport(store, manifest, modules)).ok).toBe(true)
    expect(store.students[0].name).toBe('张三')
    // 本机改名后，同一个包（内容仍是「张三」）再导一次应改回来。
    store.students[0].name = '张三丰'
    store.students[0].revision = 2
    const second = applyClassPackageImport(store, buildClassPackageImport(store, manifest, modules))
    expect(second.ok).toBe(true)
    expect(store.students[0].name).toBe('张三')
  })

  it('M-13：整批撤销删除新增记录、恢复更新前的值', () => {
    const { store, manifest, modules } = importFixture()
    const plan = buildClassPackageImport(store, manifest, modules)
    applyClassPackageImport(store, plan)
    expect(store.students).toHaveLength(1)
    const undone = undoClassPackageImport(store, plan.batchId)
    expect(undone.ok).toBe(true)
    expect(store.students).toHaveLength(0)
  })
})
