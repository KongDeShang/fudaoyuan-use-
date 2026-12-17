import { describe, expect, it } from 'vitest'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'

/**
 * 写权限闸门（2026-12-03）：普通浏览身份（学号进入）整站只读。
 * canWrite 由 appStore 注入；这里验证 mutation 层对四类交互写入的拦截，
 * 以及 applyBatch 的新语义（2026-12-03 P0）：默认走闸门，只有班内同步入站
 * 显式传 skipWriteGate 才跳过（设备级协作）。
 */
function makeService(canWrite) {
  const collections = {
    talks: [],
    zongce: [],
    focus: []
  }
  const dirty = []
  let n = 0
  const service = createMutationService({
    getCollection: name => collections[name],
    markDirty: name => dirty.push(name),
    now: () => new Date('2026-12-03T08:00:00.000Z'),
    createOperationId: () => `op-${++n}`,
    createVersionId: () => `ver-${n}`,
    actor: '浏览同学',
    role: 'cadre',
    deviceId: 'device-1',
    canWrite
  })
  return { collections, dirty, service }
}

describe('mutation 写权限闸门 · 浏览模式只读', () => {
  const denyAll = () => false

  it('create / update / delete / restore 都被拒绝，且不留审计与脏标记', () => {
    const { collections, dirty, service } = makeService(denyAll)

    const created = service.createRecord({
      collection: 'talks',
      record: { id: 't1', topic: '不该写进来' },
      reason: 'guest'
    })
    expect(created).toMatchObject({ ok: false, changed: false })
    expect(created.conflict?.message).toContain('不能修改数据')
    expect(collections.talks).toHaveLength(0)

    const updated = service.updateRecord({ collection: 'talks', id: 't1', patch: { topic: 'x' } })
    expect(updated.ok).toBe(false)
    const deleted = service.deleteRecord({ collection: 'talks', id: 't1' })
    expect(deleted.ok).toBe(false)
    const restored = service.restoreRecord({ collection: 'talks', id: 't1' })
    expect(restored.ok).toBe(false)

    expect(dirty).toEqual([])
  })

  it('放行时行为与从前完全一致', () => {
    const { collections, service } = makeService(() => true)
    const created = service.createRecord({
      collection: 'talks',
      record: { id: 't1', topic: '正常写入' },
      reason: 'cadre'
    })
    expect(created).toMatchObject({ ok: true, revision: 1 })
    expect(collections.talks[0].topic).toBe('正常写入')
  })

  it('综测本人材料例外：按 canWrite 的归属判定放行 zongce、拦截其他集合', () => {
    const ownZongceOnly = (input) => String(input?.collection || '') === 'zongce'
    const { collections, service } = makeService(ownZongceOnly)

    const ok = service.createRecord({
      collection: 'zongce',
      record: { id: 'z1', studentName: '本人', total: 80 },
      reason: 'my-zongce'
    })
    expect(ok).toMatchObject({ ok: true })
    expect(collections.zongce[0].studentName).toBe('本人')

    const denied = service.createRecord({
      collection: 'focus',
      record: { id: 'f1', studentName: '本人' },
      reason: 'my-zongce'
    })
    expect(denied.ok).toBe(false)
  })

  it('applyBatch 默认走闸门：AI 写/导入等批量入口不能再绕过浏览只读（2026-12-03 P0）', () => {
    const { collections, dirty, service } = makeService(denyAll)
    const result = service.applyBatch([
      {
        operationId: 'op-1',
        collection: 'talks',
        recordId: 't1',
        type: 'create',
        record: { id: 't1', topic: '不该写进来' },
        revision: 1
      }
    ])
    // 整批拒绝（未传 continueOnError）：库无变化、无脏标记
    expect(result).toMatchObject({ ok: false })
    expect(result.conflict?.code).toBe('read-only')
    expect(collections.talks).toHaveLength(0)
    expect(dirty).toEqual([])
  })

  it('continueOnError 下被闸门拒绝的条目计入 skipped，不拖累其他条目', () => {
    // canWrite 只放行 focus：同批一条 talks（拒）+ 一条 focus（过）
    const focusOnly = (input) => String(input?.collection || '') === 'focus'
    const { collections, service } = makeService(focusOnly)
    const result = service.applyBatch([
      {
        operationId: 'op-1',
        collection: 'talks',
        recordId: 't1',
        type: 'create',
        record: { id: 't1', topic: '来自 AI' },
        revision: 1
      },
      {
        operationId: 'op-2',
        collection: 'focus',
        recordId: 'f1',
        type: 'create',
        record: { id: 'f1', studentName: '张三' },
        revision: 1
      }
    ], { continueOnError: true })
    expect(result.ok).toBe(true)
    expect(result.applied).toBe(1)
    expect(result.skipped).toHaveLength(1)
    expect(result.skipped[0]).toMatchObject({ code: 'read-only', collection: 'talks' })
    expect(collections.talks).toHaveLength(0)
    expect(collections.focus[0].studentName).toBe('张三')
  })

  it('同步入站的 applyBatch 显式 skipWriteGate：设备级协作保持原有放行', () => {
    const { collections, service } = makeService(denyAll)
    const result = service.applyBatch([
      {
        operationId: 'op-1',
        collection: 'talks',
        recordId: 't1',
        type: 'create',
        record: { id: 't1', topic: '来自同步' },
        revision: 1
      }
    ], { skipWriteGate: true })
    expect(result).toMatchObject({ ok: true })
    expect(collections.talks[0].topic).toBe('来自同步')
  })

  it('canWrite 放行时 applyBatch 行为与从前完全一致（不引入新差异）', () => {
    const { collections, service } = makeService(() => true)
    const result = service.applyBatch([
      {
        operationId: 'op-1',
        collection: 'talks',
        recordId: 't1',
        type: 'create',
        record: { id: 't1', topic: '正常批量' },
        revision: 1
      }
    ])
    expect(result).toMatchObject({ ok: true, applied: 1 })
    expect(collections.talks[0].topic).toBe('正常批量')
  })
})
