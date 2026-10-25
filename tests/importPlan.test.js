import { describe, expect, it } from 'vitest'
import { planRows } from '../src/renderer/src/utils/importRows.js'
import { DATA_SHEETS } from '../src/renderer/src/utils/dataSheets.js'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'

describe('D2 · 导入变更计划在副本上生成', () => {
  it('更新和新增都变成 mutation operations，正式集合不变', () => {
    const target = [
      {
        id: 'sc1',
        studentId: 's1',
        studentName: '张三',
        subject: '高等数学',
        term: '2026-2027学年第一学期',
        examName: '期中',
        score: 80,
        revision: 3
      }
    ]
    const rows = [
      { studentNo: '2026001', studentName: '张三', subject: '高等数学', term: '2026-2027学年第一学期', examName: '期中', score: 92 },
      { studentNo: '2026002', studentName: '李四', subject: '高等数学', term: '2026-2027学年第一学期', examName: '期中', score: 88 }
    ]
    const plan = planRows(target, rows, {
      collection: 'scores',
      sheet: DATA_SHEETS.scores,
      students: [
        { id: 's1', name: '张三', studentNo: '2026001' },
        { id: 's2', name: '李四', studentNo: '2026002' }
      ]
    })

    expect(plan.stat).toMatchObject({ added: 1, updated: 1, skipped: 0 })
    expect(plan.operations).toHaveLength(2)
    expect(plan.operations[0]).toMatchObject({
      type: 'update',
      collection: 'scores',
      id: 'sc1',
      expectedRevision: 3,
      patch: { score: 92 }
    })
    expect(plan.operations[1]).toMatchObject({ type: 'create', collection: 'scores' })
    expect(target).toHaveLength(1)
    expect(target[0].score).toBe(80)
  })

  it('同一操作生成结果只依赖输入，不在计划阶段写 target 或 students', () => {
    const target = []
    const students = [{ id: 's1', name: '张三', studentNo: '2026001' }]
    const options = {
      collection: 'attendance',
      sheet: DATA_SHEETS.attendance,
      students
    }
    const rows = [{ studentNo: '2026001', studentName: '张三', date: '2026-10-25', type: '迟到' }]
    const a = planRows(target, rows, options)
    const b = planRows(target, rows, options)

    expect(a.operations).toEqual(b.operations)
    expect(a.stat).toEqual(b.stat)
    expect(target).toEqual([])
    expect(students).toEqual([{ id: 's1', name: '张三', studentNo: '2026001' }])
  })

  it('跨集合批次任一操作失败时，前面的导入写入也会回滚', () => {
    const store = { students: [], scores: [] }
    const mutations = createMutationService({
      getCollection: name => store[name],
      markDirty: () => {}
    })
    const plan = planRows([], [{ studentNo: '2026001', name: '张三' }], {
      collection: 'students',
      sheet: DATA_SHEETS.students
    })
    const operations = [
      ...plan.operations,
      {
        type: 'update',
        collection: 'scores',
        id: 'missing-score',
        patch: { score: 90 }
      }
    ].map((operation, index) => ({ ...operation, operationId: `atomic-1:${index + 1}` }))

    const result = mutations.applyBatch(operations, { batchId: 'atomic-1' })

    expect(result.ok).toBe(false)
    expect(result.rollback.rolledBackOperations).toBe(1)
    expect(store.students).toEqual([])
    expect(store.scores).toEqual([])
    expect(mutations.changeLog()).toEqual([])
    expect(mutations.batches()).toEqual([])
  })

  it('同一 importBatchId 重放不会生成第二份数据或第二份批次台账', () => {
    const store = { students: [] }
    const mutations = createMutationService({
      getCollection: name => store[name],
      markDirty: () => {}
    })
    const operation = {
      type: 'create',
      collection: 'students',
      operationId: 'replay-1:1',
      record: { id: 's1', name: '张三' }
    }
    const options = {
      batchId: 'replay-1',
      batchJournal: {
        kind: 'import',
        label: '学生名单导入',
        journals: { students: { addedIds: ['s1'], updated: [] } }
      }
    }

    expect(mutations.applyBatch([operation], options).ok).toBe(true)
    const replay = mutations.applyBatch([operation], options)
    expect(replay.ok).toBe(true)
    expect(replay.changed).toBe(false)
    expect(store.students).toHaveLength(1)
    expect(mutations.changeLog()).toHaveLength(1)
    expect(mutations.batches()).toHaveLength(1)
  })
})
