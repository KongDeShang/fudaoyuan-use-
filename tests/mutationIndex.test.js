import { describe, it, expect } from 'vitest'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'

/**
 * 集合 id→下标索引与判重索引（2026-12-03 P1-1）。
 *
 * 此前 create 查重 / find 定位 / appendJournal 判重每条 O(n)，一万条批量导入
 * 就是 ~5×10⁷ 次比较。改造后尾部追加 O(1)、定位 O(1)、判重 O(1)。
 * 这些用例是**行为断言**：批量写入的最终状态与逐条语义完全一致，回滚后索引无脏项，
 * 外部绕过 mutation 改数组后索引能自愈 —— 不做毫秒级断言（机器差异太大），
 * 10000 条批量在 vitest 默认 5s 超时内完成本身就是复杂度的锚点。
 */

function makeService(collections) {
  /** @type {string[]} */
  const dirty = []
  let n = 0
  const service = createMutationService({
    getCollection: name => collections[name],
    markDirty: name => dirty.push(name),
    now: () => new Date('2026-12-03T08:00:00.000Z'),
    createOperationId: () => `op-${++n}`,
    createVersionId: () => `ver-${n}`,
    actor: '测试',
    role: 'cadre',
    deviceId: 'device-1',
    canWrite: () => true
  })
  return { dirty, service }
}

/** 不走 mutation、直接改数组——模拟"有人绕过闸门"（AGENTS.md 禁止但必须防御）。 */
/** @param {any[]} list @param {number} index */
function externalSplice(list, index) {
  list.splice(index, 1)
}

describe('批量写入的 O(1) 定位与判重（P1-1）', () => {
  it('10000 条一次性 create：条数正确，随机 id 的 update/delete 定位准确', () => {
    const collections = { scores: [] }
    const { service } = makeService(collections)
    const ids = []
    const operations = []
    for (let i = 1; i <= 10000; i += 1) {
      const id = `sc-${i}`
      ids.push(id)
      operations.push({
        operationId: `op-${i}`,
        collection: 'scores',
        recordId: id,
        type: 'create',
        record: { id, studentName: `学生${i}`, score: i % 100 }
      })
    }
    const result = service.applyBatch(operations, { reason: 'bulk' })
    expect(result.ok).toBe(true)
    expect(result.applied).toBe(10000)
    expect(collections.scores).toHaveLength(10000)

    // 随机抽样的 id 都能按 id 定位到正确记录（索引与数组一致）
    for (const probe of [1, 77, 5000, 9999, 10000]) {
      const updated = service.updateRecord({
        collection: 'scores',
        id: `sc-${probe}`,
        patch: { score: 0 }
      })
      expect(updated.ok).toBe(true)
      expect(collections.scores.find(r => r.id === `sc-${probe}`).score).toBe(0)
    }

    // 同 id 重复 create 被拒（O(1) 查重的行为不变）
    const dup = service.createRecord({ collection: 'scores', record: { id: 'sc-5000' } })
    expect(dup).toMatchObject({ ok: false })
    expect(dup.conflict?.code).toBe('duplicate-record-id')
    expect(collections.scores).toHaveLength(10000)
  })

  it('批次中途失败整批回滚：数组回到原状，再写同 id 不受索引残留影响', () => {
    const collections = { talks: [] }
    const { service } = makeService(collections)
    // 先放一条占位，制造一个 revision 冲突点
    service.createRecord({ collection: 'talks', record: { id: 't0', topic: '已有' } })

    /** @type {any[]} */
    const operations = []
    // 冲突点放在中间：前面 250 条 create 已落库，失败后必须被整批回滚
    for (let i = 1; i <= 250; i += 1) {
      operations.push({ collection: 'talks', recordId: `tk-${i}`, type: 'create', record: { id: `tk-${i}`, topic: `t${i}` } })
    }
    operations.push({ collection: 'talks', recordId: 't0', type: 'update', id: 't0', patch: { topic: 'x' }, expectedRevision: 999 })
    for (let i = 251; i <= 500; i += 1) {
      operations.push({ collection: 'talks', recordId: `tk-${i}`, type: 'create', record: { id: `tk-${i}`, topic: `t${i}` } })
    }
    const result = service.applyBatch(operations, { reason: 'rollback-case' })
    expect(result.ok).toBe(false)
    expect(result.rollback?.rolledBackOperations).toBe(250)
    expect(collections.talks).toHaveLength(1)
    expect(collections.talks[0].topic).toBe('已有')

    // 回滚后同 id 再写：索引无脏项（若回滚漏记账，这里会被 duplicate 误拒）
    const again = service.createRecord({ collection: 'talks', record: { id: 'tk-1', topic: '重来' } })
    expect(again).toMatchObject({ ok: true })
    expect(collections.talks).toHaveLength(2)

    // 占位记录的 update 定位仍正确
    const upd = service.updateRecord({ collection: 'talks', id: 't0', patch: { topic: '改过了' } })
    expect(upd.ok).toBe(true)
    expect(collections.talks[0].topic).toBe('改过了')
  })

  it('delete → restore → update 往返：索引跟着中间插删走', () => {
    const collections = { focus: [] }
    const { service } = makeService(collections)
    for (let i = 1; i <= 50; i += 1) {
      service.createRecord({ collection: 'focus', record: { id: `f-${i}`, studentName: `s${i}` } })
    }
    const del = service.deleteRecord({ collection: 'focus', id: 'f-25' })
    expect(del.ok).toBe(true)
    expect(collections.focus).toHaveLength(49)

    const restored = service.restoreRecord({ collection: 'focus', id: 'f-25' })
    expect(restored.ok).toBe(true)
    expect(collections.focus).toHaveLength(50)
    // 恢复回原位置（tombstone.index=24），顺序语义不变
    expect(collections.focus[24].id).toBe('f-25')

    // 逆序回滚（批量 delete+create 混合失败）后的索引一致性
    service.deleteRecord({ collection: 'focus', id: 'f-1' })
    /** @type {any[]} */
    const operations = [
      { collection: 'focus', recordId: 'f-2', type: 'delete', id: 'f-2' },
      { collection: 'focus', recordId: 'new-1', type: 'create', record: { id: 'new-1', studentName: 'n1' } },
      { collection: 'focus', recordId: 'f-2', type: 'update', id: 'f-2', patch: { studentName: 'x' } }
    ]
    const batch = service.applyBatch(operations, { reason: 'mixed' })
    expect(batch.ok).toBe(false)
    // 回滚后：f-1 是批外删除、不参与本批回滚（仍在回收站）；f-2 随批回滚回来；
    // new-1 被回滚移除。49 = 50 - 1（f-1 的批外删除）。
    expect(collections.focus).toHaveLength(49)
    expect(collections.focus.some(r => r.id === 'f-1')).toBe(false)
    expect(collections.focus.some(r => r.id === 'f-2')).toBe(true)
    expect(collections.focus.some(r => r.id === 'new-1')).toBe(false)
    // 索引无脏项：按 id 的 update 仍定位准确
    const upd = service.updateRecord({ collection: 'focus', id: 'f-2', patch: { studentName: '改' } })
    expect(upd.ok).toBe(true)
    expect(collections.focus.find(r => r.id === 'f-2').studentName).toBe('改')
  })

  it('外部绕过 mutation 改数组：索引自愈，不持续错位', () => {
    const collections = { students: [] }
    const { service } = makeService(collections)
    for (let i = 1; i <= 100; i += 1) {
      service.createRecord({ collection: 'students', record: { id: `st-${i}`, name: `n${i}` } })
    }
    // 绕过 mutation 删掉一条（长度哨兵检测 → 下次定位重建）
    externalSplice(collections.students, 49)
    expect(collections.students).toHaveLength(99)

    // 被外部删掉的 id：定位不到（record-not-found），而不是错位命中
    const gone = service.updateRecord({ collection: 'students', id: 'st-50', patch: { name: 'x' } })
    expect(gone.ok).toBe(false)
    expect(gone.conflict?.code).toBe('record-not-found')

    // 其余 id 定位仍准确
    const upd = service.updateRecord({ collection: 'students', id: 'st-51', patch: { name: '存活' } })
    expect(upd.ok).toBe(true)
    expect(collections.students.find(r => r.id === 'st-51').name).toBe('存活')
    // 重建后的写入仍正常
    const fresh = service.createRecord({ collection: 'students', record: { id: 'st-101', name: '新' } })
    expect(fresh.ok).toBe(true)
    expect(collections.students).toHaveLength(100)
  })

  it('appendJournal 判重：同一 operationId 跨批重复不入流水（幂等语义不变）', () => {
    const collections = { talks: [] }
    let n = 0
    const sync = { changes: [], outbox: [], batches: [], deadLetters: [], seenOperationIds: [], seq: 0 }
    const service = createMutationService({
      getCollection: name => collections[name],
      markDirty: () => {},
      now: () => new Date('2026-12-03T08:00:00.000Z'),
      createOperationId: () => `op-${++n}`,
      createVersionId: () => `ver-${n}`,
      getSyncState: () => sync,
      canWrite: () => true
    })
    const op = { operationId: 'fixed-op', collection: 'talks', recordId: 'x1', type: 'create', record: { id: 'x1', topic: '一次' } }
    const first = service.applyBatch([{ ...op, record: { ...op.record, topic: '一次' } }], { reason: 'r1' })
    expect(first.ok).toBe(true)
    expect(sync.changes).toHaveLength(1)

    // 同 operationId 再来一次（对端重发）：幂等跳过，流水与库都不变
    const second = service.applyBatch([{ ...op, record: { id: 'x2', topic: '两次' } }], { reason: 'r2' })
    expect(second.ok).toBe(true)
    expect(second.results[0].duplicate).toBe(true)
    expect(sync.changes).toHaveLength(1)
    expect(collections.talks).toHaveLength(1)
  })
})
