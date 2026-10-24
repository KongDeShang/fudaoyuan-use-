import { describe, it, expect } from 'vitest'
import { applyBatchUpdate, batchUpdateDetail } from '../src/renderer/src/utils/batchUpdate.js'
import { undoImportMerge } from '../src/renderer/src/utils/importRows.js'

/**
 * 批量改**已有记录**的落地那一步（批次 3）。
 *
 * 与 batchEntry 是同一件事的两半：那边"每人新生成一条"，这边"把 N 条一起改成
 * 某个样子"。界面上同样一眼看不出对错 —— 条数对、提示语对，错的是"改了哪几条"
 * 或者"日志里写了什么"。所以这里钉住四件事：
 *   ① 只动选中的那几条（一条不多、一条不少）
 *   ② 先算齐再落库（中途出错不留半批）
 *   ③ 日志只记一条汇总，且带上"改前/改后"的字段差异
 *   ④ 留一份台账，撤销能把每条**逐字段**还原成改前的样子（新增的键要撤掉）
 */

/** 够用的假 store：applyBatchUpdate 只用到集合数组、markDirty、addLog */
function fakeStore(records) {
  const store = {
    logs: [],
    dirty: [],
    attendance: records,
    markDirty(key) { store.dirty.push(key) },
    addLog(entry) { store.logs.push(entry) }
  }
  return store
}

const RECS = () => [
  { id: 'a1', studentName: '张伟', type: '缺勤', reason: '', startDate: '2026-09-01' },
  { id: 'a2', studentName: '李娜', type: '缺勤', reason: '', startDate: '2026-09-01' },
  { id: 'a3', studentName: '王强', type: '迟到', reason: '堵车', startDate: '2026-09-02' },
  { id: 'a4', studentName: '赵敏', type: '缺勤', reason: '', startDate: '2026-09-03' }
]

describe('批次 3 · applyBatchUpdate —— 只动选中的那几条', () => {
  it('选中 3 条改类型 → 只有那 3 条变了，没选的那条一字不动', () => {
    const store = fakeStore(RECS())
    const r = applyBatchUpdate(store, {
      collection: 'attendance', ids: ['a1', 'a2', 'a3'], patch: { type: '请假' }
    })
    expect(r.updated).toBe(3)
    expect(r.changed).toBe(true)
    expect(store.attendance.map(x => x.type)).toEqual(['请假', '请假', '请假', '缺勤'])
    expect(store.attendance[3]).toEqual(RECS()[3])   // 没选中的那条完全没动
  })

  it('patch 只认给出的键：别的字段一个都不许被顺手带上', () => {
    const store = fakeStore(RECS())
    applyBatchUpdate(store, {
      collection: 'attendance', ids: ['a1'], patch: { reason: '已补请假条' }
    })
    expect(store.attendance[0]).toEqual({
      ...RECS()[0], reason: '已补请假条', revision: 1
    })
  })

  it('值本来就和目标一样的那些不算"改了"（不落库、不记日志、也不报成功）', () => {
    const store = fakeStore(RECS())
    const r = applyBatchUpdate(store, {
      collection: 'attendance', ids: ['a1', 'a2'], patch: { type: '缺勤' }
    })
    expect(r.updated).toBe(0)
    expect(r.changed).toBe(false)
    expect(store.logs).toHaveLength(0)
    expect(store.dirty).toHaveLength(0)
  })

  it('混着来：3 条里只有 2 条真的会变（a3 本来就是「迟到」）', () => {
    const store = fakeStore(RECS())
    const r = applyBatchUpdate(store, {
      collection: 'attendance', ids: ['a1', 'a2', 'a3'], patch: { type: '迟到' }
    })
    expect(r.updated).toBe(2)
    expect(store.attendance.map(x => x.type)).toEqual(['迟到', '迟到', '迟到', '缺勤'])
    // 日志里的条数是"真的动过的"条数，不是"选中过"的条数
    expect(store.logs[0].count).toBe(2)
  })

  it('选中的 id 里有已经在别处被删的 → 如实报数，不静默少改', () => {
    const store = fakeStore(RECS())
    const r = applyBatchUpdate(store, {
      collection: 'attendance', ids: ['a1', 'ghost'], patch: { type: '请假' }
    })
    expect(r.updated).toBe(1)
    expect(r.missing).toBe(1)
  })

  it('空选中 → 什么都不做（不是错误，是用户还没选）', () => {
    const store = fakeStore(RECS())
    const r = applyBatchUpdate(store, { collection: 'attendance', ids: [], patch: { type: '请假' } })
    expect(r).toMatchObject({ updated: 0, changed: false })
    expect(store.logs).toHaveLength(0)
  })

  it('集合名写错 / patch 是空的 → 抛错，不静默改到别的地方', () => {
    const store = fakeStore(RECS())
    expect(() => applyBatchUpdate(store, { collection: 'nope', ids: ['a1'], patch: { x: 1 } })).toThrow(/集合/)
    expect(() => applyBatchUpdate(store, { collection: 'attendance', ids: ['a1'], patch: {} })).toThrow(/patch/)
  })
})

describe('批次 3 · 一条汇总日志（不是每条一行）', () => {
  it('改 3 条 → 恰好 1 条日志，带 count', () => {
    const store = fakeStore(RECS())
    applyBatchUpdate(store, {
      collection: 'attendance', ids: ['a1', 'a2', 'a3'], patch: { type: '请假' }
    })
    expect(store.logs).toHaveLength(1)
    expect(store.logs[0].count).toBe(3)
    expect(store.logs[0].action).toBe('编辑')
  })

  it('日志里有字段级差异（否则日志页那一行点开是空的）', () => {
    const store = fakeStore(RECS())
    applyBatchUpdate(store, {
      collection: 'attendance',
      ids: ['a1', 'a2', 'a3'],
      patch: { type: '请假' },
      fieldLabel: (k) => (k === 'type' ? '类型' : k)
    })
    const log = store.logs[0]
    expect(log.diff.map(d => d.field)).toEqual(['type'])
    expect(log.diff[0].label).toBe('类型')
    // 原值不同也只会给一个代表值 —— 但"共 3 条"必须在
    expect(log.diff[0].old).toBe('缺勤')
    expect(log.diff[0].new).toBe('请假')
    expect(log.detail).toContain('批量修改 3 条')
    expect(log.detail).toContain('类型改为「请假」')
  })

  it('patch 里那些"本来就等于目标值"的键不进 diff（否则日志多一行假改动）', () => {
    const store = fakeStore(RECS())
    applyBatchUpdate(store, {
      collection: 'attendance',
      ids: ['a1'],
      // reason 本来是 ''，目标也是 '' → 两边都算"没填"，不是改动
      patch: { type: '请假', reason: '' }
    })
    expect(store.logs[0].diff.map(d => d.field)).toEqual(['type'])
  })

  it('落库之后 markDirty 一次（少标一次，重启后这次改动就白丢了）', () => {
    const store = fakeStore(RECS())
    applyBatchUpdate(store, { collection: 'attendance', ids: ['a1'], patch: { type: '请假' } })
    expect(store.dirty).toEqual(['attendance'])
  })
})

describe('批次 3 · 批量改动能整体撤销（复用撤销导入那条链路）', () => {
  it('台账形状与导入一致，undoImportMerge 只做"还原被覆盖的字段"那一半', () => {
    const store = fakeStore(RECS())
    const before = RECS()
    applyBatchUpdate(store, {
      collection: 'attendance', ids: ['a1', 'a3'], patch: { type: '请假', reason: '已补条' }
    })
    const u = store.logs[0].undoImport
    expect(u).toBeTruthy()
    expect(u.kind).toBe('batch')
    expect(u.collection).toBe('attendance')
    expect(u.journal.addedIds).toEqual([])          // 这次没有新增，一条都不该删
    expect(u.journal.updated.map(e => e.id)).toEqual(['a1', 'a3'])

    const r = undoImportMerge(store.attendance, u.journal)
    expect(r.removed).toBe(0)
    expect(r.restored).toBe(2)
    // 逐字段还原：a3 被这个 patch **新加**的 reason 键也要撤掉，
    // 不能留下一个"还原过、却多长了一个字段"的记录
    expect(store.attendance).toEqual(before)
  })

  it('快照是深拷贝：之后又改这条记录，撤销仍回到**批量改之前**那一刻', () => {
    const store = fakeStore(RECS())
    const before = RECS()
    applyBatchUpdate(store, { collection: 'attendance', ids: ['a1'], patch: { type: '请假' } })
    const u = store.logs[0].undoImport
    // 撤销之前有人又改了同一条
    store.attendance[0].type = '迟到'
    undoImportMerge(store.attendance, u.journal)
    expect(store.attendance[0].type).toBe('缺勤')    // 回到批量改之前，而不是"上一次的值"
    expect(store.attendance[0]).toEqual(before[0])
  })
})

describe('批次 3 · batchUpdateDetail 的文案', () => {
  it('说清改了几条、改成了什么', () => {
    const text = batchUpdateDetail({
      label: '考勤', count: 12, patch: { type: '请假' }, fieldLabel: () => '类型'
    })
    expect(text).toBe('批量修改 12 条考勤记录：类型改为「请假」')
  })

  it('多个字段一次列全', () => {
    const text = batchUpdateDetail({
      count: 2, patch: { type: '请假', reason: '事假' }
    })
    expect(text).toContain('type改为「请假」')
    expect(text).toContain('reason改为「事假」')
  })
})
