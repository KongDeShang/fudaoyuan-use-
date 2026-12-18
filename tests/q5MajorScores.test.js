import { describe, it, expect } from 'vitest'
import { getSheet } from '../src/renderer/src/utils/dataSheets.js'
import { buildWireOperations, applyIncomingOperations } from '../src/renderer/src/apps/cadre/cadreSync.js'

/** Q-5：专业成绩池——sheet 存在、集合入库、不进同步。 */
describe('Q-5 专业成绩池', () => {
  it('dataSheets 提供 majorScores sheet（跨班、落独立集合）', () => {
    const sheet = getSheet('majorScores')
    expect(sheet).toBeTruthy()
    expect(sheet.collection).toBe('majorScores')
    expect(sheet.key).toEqual(['className', 'studentNo', 'term', 'subject'])
    expect(sheet.student).toBeFalsy() // 允许本班之外的学生
    expect(sheet.template.map((t) => t.key)).toEqual(expect.arrayContaining(['major', 'className', 'studentNo', 'term', 'subject', 'score']))
  })

  it('专业成绩池不进班内同步（出站过滤 / 入站忽略）', () => {
    const store = {
      // 出站操作的内容现在从**本地集合**取（buildWireOperations 的既有契约：
      // 记录被删了就不发，附原因）。夹具因此要带上被改的那条成绩记录。
      scores: [{ id: 's1', studentNo: '2024010001', score: 92 }],
      mutations: {
        outbox: () => [
          { operationId: 'op-a', status: 'pending', sequence: 1, collection: 'scores', recordId: 's1', action: 'update', revision: 2, enqueuedAt: '2026-01-01' },
          { operationId: 'op-b', status: 'pending', sequence: 2, collection: 'majorScores', recordId: 'm1', action: 'create', revision: 1, enqueuedAt: '2026-01-01' }
        ],
        changeLog: () => [],
        applyBatch: () => ({ ok: true })
      }
    }
    const ops = buildWireOperations(store, 'dev-1')
    expect(ops).toHaveLength(1)
    expect(ops[0].collection).toBe('scores')
  })

  it('对端发来的 majorScores 操作整批忽略', () => {
    let applied = null
    const store = { mutations: { applyBatch: (ops) => { applied = ops; return { ok: true } } } }
    // update 必须带 patch（S-3 的字段差异契约）：不带 patch 的 update 现在按
    // 「没有可应用的字段」跳过，与"是否忽略 majorScores"是两件事 —— 夹具补上 patch，
    // 这条用例才只在验它想验的那件事。
    applyIncomingOperations(store, [
      { collection: 'scores', action: 'update', recordId: 's1', operationId: 'i1', patch: { score: 92 } },
      { collection: 'majorScores', action: 'create', recordId: 'm9', operationId: 'i2', record: { id: 'm9' } }
    ], 'dev-2')
    expect(applied).toHaveLength(1)
    expect(applied[0].operationId).toBe('i1')
  })
})
