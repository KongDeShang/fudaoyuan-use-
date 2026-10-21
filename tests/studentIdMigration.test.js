import { describe, it, expect } from 'vitest'
import { planStudentIdBackfill, backfillStudentIds } from '../src/renderer/src/utils/studentDataHealth'

/**
 * T3-C1：studentId 回填的 dry-run 与 300/3000 条 fixture。
 * 迁移必须能在不写库的情况下说清 fixable/ambiguous/orphan；真写后 0 丢失、幂等。
 */
function makeStore(n) {
  const students = []
  for (let i = 0; i < n; i++) students.push({ id: 's' + i, name: '学生' + i })
  students.push({ id: 'dup1', name: '重名' })
  students.push({ id: 'dup2', name: '重名' })
  const talks = []
  for (let i = 0; i < n; i++) {
    const p = i / n
    if (p < 0.7) talks.push({ id: 't' + i, studentId: 's' + i, studentName: '学生' + i })
    else if (p < 0.9) talks.push({ id: 't' + i, studentName: '学生' + i })
    else if (p < 0.95) talks.push({ id: 't' + i, studentName: '重名' })
    else talks.push({ id: 't' + i, studentName: '无此人' })
  }
  return { students, talks, scores: [], attendance: [], focus: [], markDirty: () => {} }
}

describe('planStudentIdBackfill（T3-C1 dry-run）', () => {
  it.each([300, 3000])('%i 条：分类计数正确，且不写库', (n) => {
    const store = makeStore(n)
    const before = JSON.stringify(store)
    const plan = planStudentIdBackfill(store)
    expect(JSON.stringify(store)).toBe(before)

    const fixable = Math.floor(n * 0.9) - Math.floor(n * 0.7) // 0.7n–0.9n 区间的唯一姓名
    expect(plan.totalRecords).toBe(n)
    expect(plan.validTotal).toBe(Math.floor(n * 0.7))
    expect(plan.fixableTotal).toBe(fixable)
    expect(plan.ambiguousTotal).toBe(Math.floor(n * 0.95) - Math.floor(n * 0.9))
    expect(plan.orphanTotal).toBe(n - Math.floor(n * 0.95))
    expect(plan.ambiguousTotal + plan.orphanTotal + plan.fixableTotal + plan.validTotal).toBe(n)
    expect(plan.fixes.length).toBe(plan.fixableTotal)
    expect(plan.fixes.every(f => f.after && /^s\d+$/.test(f.after))).toBe(true)
    expect(plan.collections.talks.total).toBe(n)
  })
})

describe('backfillStudentIds（T3-C1 真写）', () => {
  it.each([300, 3000])('%i 条：回填后 0 丢失，歧义/孤儿不猜，幂等', (n) => {
    const store = makeStore(n)
    const plan = planStudentIdBackfill(store)
    const r = backfillStudentIds(store)
    expect(r.fixed).toBe(plan.fixableTotal)
    expect(store.talks.length).toBe(n)
    expect(store.talks.filter(t => t.studentId).length).toBe(plan.validTotal + plan.fixableTotal)
    expect(store.talks.filter(t => t.studentName === '重名').every(t => !t.studentId)).toBe(true)
    expect(store.talks.filter(t => t.studentName === '无此人').every(t => !t.studentId)).toBe(true)
    const r2 = backfillStudentIds(store)
    expect(r2.fixed).toBe(0)
  })
})
