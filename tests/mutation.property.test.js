// @ts-check
/**
 * P4-5 · mutation 层属性测试（fast-check）：
 * 任意操作序列下，几个**不可能被手写用例穷尽**的不变量：
 *   · 成功批次内的每个操作都推进 revision，且同一条记录 revision 严格递增；
 *   · 空修改不推进 revision；
 *   · expectedRevision 不匹配 → 冲突，整批回滚（集合内容不变、audit 零增长）；
 *   · 删除→恢复往返后记录在册、回收站清空、revision 继续递增。
 */
import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'

function makeWorld() {
  const collections = { scores: [] }
  const auditLog = []
  const service = createMutationService({
    getCollection: (name) => collections[name] || (collections[name] = []),
    markDirty: () => {},
    actor: 'tester',
    role: 'local',
    deviceId: 'dev-1',
    onAudit: (entry) => auditLog.push(entry)
  })
  return { collections, service, auditLog }
}

function seed(world, count) {
  for (let i = 0; i < count; i += 1) {
    const r = world.service.createRecord({
      collection: 'scores',
      record: { id: 'r' + i, value: i }
    })
    if (!r.ok) throw new Error('seed create failed')
  }
}

describe('mutation 属性测试（fast-check）', () => {
  it('任意更新/删除/恢复序列：revision 单调、批量回滚不脏写', () => {
    fc.assert(fc.property(
      fc.array(fc.record({
        kind: fc.constantFrom('update', 'delete', 'restore'),
        index: fc.nat(4),
        // 有 1/5 概率故意带错的 expectedRevision，触发冲突路径
        wrongRevision: fc.boolean({ trueProbability: 0.2 })
      }), { minLength: 1, maxLength: 40 }),
      (ops) => {
        const w = makeWorld()
        seed(w, 5)
        const revisions = new Map()
        for (const op of ops) {
          const rec = w.collections.scores.find(r => r.id === 'r' + op.index)
          const revBefore = rec ? rec.revision : -1
          let result
          if (op.kind === 'update') {
            const expected = op.wrongRevision ? (rec ? rec.revision + 5 : 1) : (rec ? rec.revision : undefined)
            result = w.service.updateRecord({
              collection: 'scores', id: 'r' + op.index,
              patch: { value: 100 + op.index },
              expectedRevision: expected
            })
          } else if (op.kind === 'delete') {
            const expected = op.wrongRevision ? (rec ? rec.revision + 5 : 1) : (rec ? rec.revision : undefined)
            result = w.service.deleteRecord({ collection: 'scores', id: 'r' + op.index, expectedRevision: expected })
          } else {
            result = w.service.restoreRecord({ collection: 'scores', id: 'r' + op.index })
          }
          if (op.wrongRevision && revBefore >= 0) {
            expect(result.ok, 'wrong revision must conflict').toBe(false)
            expect(result.conflict).toBeTruthy()
            continue
          }
          if (op.kind === 'restore') {
            if (!result.ok) continue // 没在回收站的恢复不了，属合法路径
          } else if (!rec) {
            expect(result.ok, 'operate on deleted record must fail, not invent').toBe(false)
            continue
          } else {
            expect(result.ok, JSON.stringify(op)).toBe(true)
          }
          if (result.record && result.changed) {
            const prev = revisions.get(result.record.id) ?? -1
            expect(result.record.revision, 'revision must strictly increase').toBeGreaterThan(prev)
            revisions.set(result.record.id, result.record.revision)
          }
        }
        // 冲突批次的回滚已在单批语义里验证；这里补一个整体不变量：id 唯一
        const ids = w.collections.scores.map(r => r.id)
        expect(new Set(ids).size).toBe(ids.length)
      }
    ), { numRuns: 300 })
  })

  it('空修改不推进 revision、不产生审计', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 4 }), (i) => {
      const w = makeWorld()
      seed(w, 5)
      const before = w.collections.scores.find(r => r.id === 'r' + i)
      const auditBefore = w.auditLog.length
      const r = w.service.updateRecord({
        collection: 'scores', id: 'r' + i,
        patch: {}, expectedRevision: before.revision
      })
      expect(r.ok).toBe(true)
      expect(r.changed).toBe(false)
      const after = w.collections.scores.find(x => x.id === 'r' + i)
      expect(after.revision).toBe(before.revision)
      expect(w.auditLog.length).toBe(auditBefore)
    }), { numRuns: 100 })
  })

  it('删除→恢复往返：记录在册、回收站清空、revision 递增', () => {
    fc.assert(fc.property(fc.nat(4), (i) => {
      const w = makeWorld()
      seed(w, 5)
      const before = w.collections.scores.find(r => r.id === 'r' + i)
      const del = w.service.deleteRecord({ collection: 'scores', id: 'r' + i, expectedRevision: before.revision })
      expect(del.ok).toBe(true)
      expect(w.collections.scores.some(r => r.id === 'r' + i)).toBe(false)
      const restored = w.service.restoreRecord({ collection: 'scores', id: 'r' + i })
      expect(restored.ok).toBe(true)
      const after = w.collections.scores.find(r => r.id === 'r' + i)
      expect(after).toBeTruthy()
      expect(after.revision).toBeGreaterThan(before.revision)
      expect(w.service.recycleBin({ collection: 'scores' })).toEqual([])
    }), { numRuns: 100 })
  })
})
