import { describe, it, expect } from 'vitest'
import {
  auditStudentRelations,
  backfillStudentIds,
  syncStudentRename,
  detachStudent
} from '../src/renderer/src/utils/studentDataHealth'

function makeStore(overrides = {}) {
  const store = {
    students: [],
    talks: [],
    attendance: [],
    scores: [],
    focus: [],
    ...overrides
  }
  store.markDirty = () => {}
  return store
}

describe('auditStudentRelations', () => {
  it('识别缺ID、无主、同名学生三类问题', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张三' },
        { id: 's2', name: '张三' }, // 同名学生 → 串档风险
        { id: 's3', name: '李四' }
      ],
      // 有正确 id
      talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
      // 只有姓名且命中唯一 → 不算无主，但缺 id
      attendance: [{ id: 'a1', studentName: '李四' }],
      // 姓名对应两个同名学生 → 无主；赵六不存在 → 无主
      scores: [{ id: 'sc1', studentName: '张三' }, { id: 'sc2', studentName: '赵六' }],
      // 空姓名 → 无主
      focus: [{ id: 'f1' }]
    })

    const r = auditStudentRelations(store)
    expect(r.studentCount).toBe(3)
    // 缺 id：attendance 1 + scores 2 + focus 1 = 4（talks 有 id）
    expect(r.missingIdTotal).toBe(4)
    // 无主：scores 里"张三"(对应同名) + "赵六"(无此学生) + focus 空名 = 3
    expect(r.orphanTotal).toBe(3)
    expect(r.collections.talks.missingId).toBe(0)
    expect(r.collections.talks.orphan).toBe(0)
    expect(r.collections.attendance.orphan).toBe(0) // 李四唯一命中
    expect(r.collections.scores.orphan).toBe(2)
    expect(r.collections.focus.orphan).toBe(1)
    expect(r.ambiguousNames).toEqual([{ name: '张三', count: 2 }])
  })

  it('孤儿列表带出集合与 id，可据此清理', () => {
    const store = makeStore({ students: [], scores: [{ id: 'sc1', studentName: '孤儿' }] })
    const r = auditStudentRelations(store)
    expect(r.orphans).toEqual([{ collection: 'scores', name: '孤儿', id: 'sc1' }])
  })
})

describe('backfillStudentIds', () => {
  it('按姓名精确回填，同名跳过，幂等', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张三' },
        { id: 's2', name: '张三' }, // 同名 → 任何一条"张三"记录都不猜
        { id: 's3', name: '李四' }
      ],
      talks: [
        { id: 't1', studentName: '张三' }, // 同名，跳过
        { id: 't2', studentName: '李四' }  // 唯一命中，回填
      ],
      focus: [{ id: 'f1', studentName: '不存在的人' }]
    })

    const r = backfillStudentIds(store)
    expect(r.fixed).toBe(1) // 只有 t2
    expect(store.talks[0].studentId).toBeUndefined() // 张三同名，不猜
    expect(store.talks[1].studentId).toBe('s3')
    expect(store.focus[0].studentId).toBeUndefined() // 找不到人

    // 幂等：再跑一次不新增
    const r2 = backfillStudentIds(store)
    expect(r2.fixed).toBe(0)
  })
})

describe('syncStudentRename', () => {
  it('按 id 同步关联记录姓名，缺 id 用旧姓名兜底', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张大山' }],
      talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
      attendance: [{ id: 'a1', studentName: '张三' }], // 无 id，旧名兜底
      scores: [{ id: 'sc1', studentName: '李四' }]     // 无关，不动
    })
    const n = syncStudentRename(store, { id: 's1', name: '张大山' }, '张三')
    expect(n).toBe(2)
    expect(store.talks[0].studentName).toBe('张大山')
    expect(store.attendance[0].studentName).toBe('张大山')
    expect(store.scores[0].studentName).toBe('李四')
  })
})

describe('detachStudent', () => {
  it('cascade=false 保留记录但清空指向', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张三' }],
      talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
      attendance: [{ id: 'a1', studentName: '张三' }]
    })
    const affected = detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
    expect(affected).toBe(1)
    expect(store.talks.length).toBe(1)
    expect(store.talks[0].studentId).toBe('')
    // 无 id 的记录不动（attendance）
  })

  it('cascade=true 级联删除关联记录', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张三' }],
      talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
      attendance: [{ id: 'a1', studentId: 's1', studentName: '张三' }],
      scores: [{ id: 'sc1', studentName: '张三' }]
    })
    const affected = detachStudent(store, { id: 's1', name: '张三' }, { cascade: true })
    expect(affected).toBe(3)
    expect(store.talks.length).toBe(0)
    expect(store.attendance.length).toBe(0)
    expect(store.scores.length).toBe(0)
  })
})
