import { describe, expect, it } from 'vitest'
import { createSyncStore } from '../src/main/cadre/syncStore.js'

function makeFs() {
  const files = new Map()
  return {
    files,
    readFileSync(p) {
      if (!files.has(p)) throw new Error('ENOENT')
      return files.get(p)
    },
    writeFileSync(p, d) {
      files.set(p, d)
    }
  }
}

describe('班内同步持久化 store（ADR-011）', () => {
  it('首次加载为空状态，写回后可往返还原', () => {
    const fs = makeFs()
    const store = createSyncStore({ dir: 'C:/tmp', fs, now: () => '2026-10-26T00:00:00.000Z' })
    expect(store.snapshot().sessions).toEqual({})

    store.bindClass('cls_1')
    store.putSession({ deviceId: 'dev-a', classId: 'cls_1', token: 'tok-a', isMonitor: true })
    store.advanceCursor('dev-a', 5)
    store.enqueueConflict({
      collection: 'students',
      recordId: 's1',
      field: 'name',
      local: '张三丰',
      remote: '张三三',
      peerDeviceId: 'dev-b'
    })
    store.addTombstone('students', 's2', 'op-9')

    const reloaded = createSyncStore({ dir: 'C:/tmp', fs, now: () => '2026-10-26T00:00:00.000Z' })
    expect(reloaded.snapshot().classId).toBe('cls_1')
    expect(reloaded.getSession('dev-a')).toMatchObject({ deviceId: 'dev-a', isMonitor: true })
    expect(reloaded.getCursor('dev-a')).toEqual({ sequence: 5, syncedAt: '2026-10-26T00:00:00.000Z' })
    expect(reloaded.listConflicts()).toHaveLength(1)
    expect(reloaded.isTombstoned('students', 's2')).toBe(true)
  })

  it('游标单调不倒退，倒退调用不改状态', () => {
    const store = createSyncStore({ dir: 'C:/tmp', fs: makeFs(), now: () => '2026-10-26T00:00:00.000Z' })
    expect(store.advanceCursor('dev-a', 7)).toMatchObject({ sequence: 7, changed: true })
    expect(store.advanceCursor('dev-a', 3)).toMatchObject({ sequence: 7, changed: false })
    expect(store.getCursor('dev-a').sequence).toBe(7)
  })

  it('会话撤销后仍保留会话记录并带 revokedAt', () => {
    const store = createSyncStore({ dir: 'C:/tmp', fs: makeFs(), now: () => '2026-10-26T00:00:00.000Z' })
    store.putSession({ deviceId: 'dev-a', classId: 'cls_1', token: 'tok-a' })
    expect(store.revokeSession('dev-a').ok).toBe(true)
    expect(store.getSession('dev-a').revokedAt).toBe('2026-10-26T00:00:00.000Z')
  })

  it('冲突可裁定并留痕，非法裁定方式拒绝', () => {
    const store = createSyncStore({ dir: 'C:/tmp', fs: makeFs(), now: () => '2026-10-26T00:00:00.000Z' })
    const { conflict } = store.enqueueConflict({
      collection: 'scores', recordId: 'sc1', field: 'score', local: 90, remote: 88, peerDeviceId: 'dev-b'
    })
    expect(store.resolveConflict(conflict.id, 'remote').ok).toBe(true)
    expect(store.listConflicts()[0]).toMatchObject({ status: 'resolved', resolution: 'remote' })
    expect(store.resolveConflict(conflict.id, 'whatever').ok).toBe(false)
  })

  it('P0-2：同一 (集合/记录/字段/对端) 的冲突幂等入账，重发只更新快照不叠加', () => {
    const store = createSyncStore({ dir: 'C:/tmp', fs: makeFs(), now: () => '2026-10-26T00:00:00.000Z' })
    const first = store.enqueueConflict({
      collection: 'scores', recordId: 'sc1', field: 'score', local: 90, remote: 88, peerDeviceId: 'dev-b'
    })
    const second = store.enqueueConflict({
      collection: 'scores', recordId: 'sc1', field: 'score', local: 90, remote: 91, peerDeviceId: 'dev-b'
    })
    expect(second.ok).toBe(true)
    expect(second.duplicate).toBe(true)
    expect(second.conflict.id).toBe(first.conflict.id)
    expect(store.listConflicts()).toHaveLength(1)
    // 远端快照被刷新成第二次的值
    expect(store.listConflicts()[0].remote).toBe(91)
    // 不同字段仍各入各账
    store.enqueueConflict({ collection: 'scores', recordId: 'sc1', field: 'rank', local: 1, remote: 2, peerDeviceId: 'dev-b' })
    expect(store.listConflicts()).toHaveLength(2)
  })

  it('D-2：appendOperations 幂等落盘，重启后日志仍在', () => {
    const fs = makeFs()
    const dir = 'C:/tmp'
    const store = createSyncStore({ dir, fs, now: () => '2026-10-26T00:00:00.000Z' })
    const op = { operationId: 'op-1', deviceId: 'dev-a', sequence: 1, collection: 'students', recordId: 's1', action: 'create', record: { id: 's1', name: '张三' }, revision: 1 }
    expect(store.appendOperations([op], 'dev-a')).toMatchObject({ ok: true, added: 1, total: 1 })
    // operationId 幂等：重复追加不新增。
    expect(store.appendOperations([op], 'dev-a')).toMatchObject({ ok: true, added: 0, total: 1 })

    const reloaded = createSyncStore({ dir, fs, now: () => '2026-10-26T00:00:00.000Z' })
    expect(reloaded.operationsSince({})).toHaveLength(1)
    expect(reloaded.operationsSince({})[0]).toMatchObject({ operationId: 'op-1', deviceId: 'dev-a' })
  })

  it('D-2：operationsSince 只给「超过来源设备游标」的增量', () => {
    const store = createSyncStore({ dir: 'C:/tmp', fs: makeFs(), now: () => '2026-10-26T00:00:00.000Z' })
    const mk = (operationId, deviceId, sequence) => ({ operationId, deviceId, sequence, collection: 'students', recordId: 's1', action: 'update', revision: sequence })
    store.appendOperations([mk('a1', 'dev-a', 1), mk('a2', 'dev-a', 2), mk('b1', 'dev-b', 1)], 'hub')
    expect(store.operationsSince({ 'dev-a': 1, 'dev-b': 0 })).toHaveLength(2)
    expect(store.operationsSince({ 'dev-a': 2, 'dev-b': 1 })).toHaveLength(0)
    expect(store.operationsSince({})).toHaveLength(3)
  })

  it('operationsSincePage 在映射解密前按条数和字节截止，避免一次构造全部历史', () => {
    const store = createSyncStore({ dir: 'C:/tmp', fs: makeFs(), now: () => '2026-10-26T00:00:00.000Z' })
    const mk = (operationId, deviceId, sequence) => ({
      operationId,
      deviceId,
      sequence,
      collection: 'talks',
      recordId: `t-${sequence}`,
      action: 'update',
      record: { id: `t-${sequence}`, content: 'x'.repeat(120) },
      revision: sequence
    })
    store.appendOperations([
      mk('a1', 'dev-a', 1),
      mk('a2', 'dev-a', 2),
      mk('a3', 'dev-a', 3),
      mk('a4', 'dev-a', 4)
    ], 'hub')
    const page = store.operationsSincePage({}, { limit: 2, maxBytes: 4096 })
    expect(page.operations.map((item) => item.operationId)).toEqual(['a1', 'a2'])
    expect(page.hasMore).toBe(true)
    const next = store.operationsSincePage({ 'dev-a': 2 }, { limit: 10, maxBytes: 4096 })
    expect(next.operations.map((item) => item.operationId)).toEqual(['a3', 'a4'])
    expect(next.hasMore).toBe(false)
    expect(store.operationsSincePage({
      'dev-a': { sequence: 2, syncedAt: '2026-10-26T00:00:00.000Z' }
    }, { limit: 10, maxBytes: 4096 }).operations.map((item) => item.operationId)).toEqual(['a3', 'a4'])
  })

  it('D-3：中枢地址落盘可回读，缺 deviceId 拒绝', () => {
    const fs = makeFs()
    const store = createSyncStore({ dir: 'C:/tmp', fs, now: () => '2026-10-26T00:00:00.000Z' })
    expect(store.setHub({ deviceId: '', host: '192.168.1.9', port: 41234 }).ok).toBe(false)
    expect(store.setHub({ deviceId: 'hub', host: '192.168.1.9', port: 41234 }).ok).toBe(true)
    expect(store.getHub()).toMatchObject({ deviceId: 'hub', host: '192.168.1.9', port: 41234 })

    const reloaded = createSyncStore({ dir: 'C:/tmp', fs, now: () => '2026-10-26T00:00:00.000Z' })
    expect(reloaded.getHub()).toMatchObject({ deviceId: 'hub', port: 41234 })
  })

  it('D-8：pruneOperations 按各设备游标裁历史，并有总条数上界', () => {
    const store = createSyncStore({ dir: 'C:/tmp', fs: makeFs(), now: () => '2026-10-26T00:00:00.000Z' })
    const mk = (operationId, deviceId, sequence) => ({ operationId, deviceId, sequence, collection: 'students', recordId: 's1', action: 'update', revision: sequence })
    store.appendOperations([mk('a1', 'dev-a', 1), mk('a2', 'dev-a', 2), mk('b1', 'dev-b', 1), mk('b2', 'dev-b', 2)], 'hub')

    // dev-a 追平到 2、dev-b 追平到 1：a1/a2/b1 都被追平，只剩 b2。
    const pruned = store.pruneOperations({ minSeqPerDevice: { 'dev-a': 2, 'dev-b': 1 } })
    expect(pruned).toMatchObject({ before: 4, kept: 1, removed: 3 })
    expect(store.operationsSince({})[0].operationId).toBe('b2')

    // 总量上界：超过 maxEntries 时保留最新。
    const many = []
    for (let i = 0; i < 120; i += 1) many.push(mk(`m${i}`, 'dev-c', i + 1))
    store.appendOperations(many, 'hub')
    expect(store.pruneOperations({ minSeqPerDevice: {}, maxEntries: 50 })).toMatchObject({ kept: 50 })
  })

  it('D-5：有 secret 时 token/冲突快照/操作日志密文落盘，读取还原为明文', () => {
    const fs = makeFs()
    const secret = 'ab'.repeat(32)
    const store = createSyncStore({ dir: 'C:/tmp', fs, secret, now: () => '2026-10-26T00:00:00.000Z' })
    store.putSession({ deviceId: 'dev-a', classId: 'cls_1', token: 'tok-plain' })
    store.enqueueConflict({ collection: 'scores', recordId: 'sc1', local: { score: 90 }, remote: { score: 88 }, peerDeviceId: 'dev-b' })
    store.appendOperations([{ operationId: 'op-1', deviceId: 'dev-a', sequence: 1, collection: 'students', recordId: 's1', action: 'create', record: { id: 's1', name: '张三' }, revision: 1 }], 'dev-a')

    const raw = [...fs.files.values()][0]
    expect(raw).not.toContain('tok-plain')
    expect(raw).not.toContain('"score":90')
    expect(raw).not.toContain('张三')

    // 读取路径还原明文：会话 token、冲突快照、增量操作都可用。
    expect(store.getSession('dev-a').token).toBe('tok-plain')
    expect(store.listConflicts()[0].local).toEqual({ score: 90 })
    expect(store.operationsSince({})[0].record.name).toBe('张三')
    // 列表不外泄 token。
    expect(store.listSessions()[0].token).toBeUndefined()

    // 重启（同 secret）后仍能解密。
    const reloaded = createSyncStore({ dir: 'C:/tmp', fs, secret, now: () => '2026-10-26T00:00:00.000Z' })
    expect(reloaded.getSession('dev-a').token).toBe('tok-plain')
  })

  it('生产路径用原子写：保存后不留临时文件，重启能读回（G-10）', async () => {
    const fsReal = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const dir = fsReal.mkdtempSync(path.join(os.tmpdir(), 'cadre-sync-store-'))
    try {
      const store = createSyncStore({ dir, now: () => '2026-10-29T00:00:00.000Z' })
      store.bindClass('class-1')
      store.putSession({ deviceId: 'dev-a', token: 'tok', isMonitor: true })
      store.save()

      const file = path.join(dir, 'cadre-sync.json')
      expect(fsReal.existsSync(file)).toBe(true)
      // 临时文件必须已经被 rename 掉，不能留下半截 .tmp
      expect(fsReal.readdirSync(dir).filter((n) => n.endsWith('.tmp'))).toEqual([])

      const reloaded = createSyncStore({ dir }).load()
      expect(reloaded.classId).toBe('class-1')
      expect(reloaded.sessions['dev-a'].deviceId).toBe('dev-a')
    } finally {
      fsReal.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('主节点接管申请：同设备只保留一条 pending，可确认/拒绝并持久化', () => {
    const fs = makeFs()
    const store = createSyncStore({ dir: 'C:/tmp', fs, now: () => '2026-10-30T00:00:00.000Z' })
    const first = store.requestNodeRole({ fromDeviceId: 'dev-b', fromName: '李四' })
    expect(first.ok).toBe(true)
    expect(first.request.status).toBe('pending')
    const second = store.requestNodeRole({ fromDeviceId: 'dev-b', fromName: '李四（学委）' })
    expect(second.existing).toBe(true)
    expect(store.listNodeRoleRequests()).toHaveLength(1)
    expect(store.nodeRoleState('dev-b')).toMatchObject({ status: 'pending', fromName: '李四（学委）' })

    expect(store.decideNodeRoleRequest(first.request.id, 'granted', 'dev-a').request.status).toBe('granted')
    expect(store.decideNodeRoleRequest(first.request.id, 'rejected').ok).toBe(false)

    const other = store.requestNodeRole({ fromDeviceId: 'dev-c', fromName: '王五' })
    expect(store.decideNodeRoleRequest(other.request.id, 'rejected', 'dev-a').request.status).toBe('rejected')

    const reloaded = createSyncStore({ dir: 'C:/tmp', fs, now: () => '2026-10-30T00:00:00.000Z' })
    expect(reloaded.nodeRoleState('dev-b')).toMatchObject({ status: 'granted', decidedBy: 'dev-a' })
    expect(reloaded.nodeRoleState('dev-c')).toMatchObject({ status: 'rejected' })
  })
})
