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
})
