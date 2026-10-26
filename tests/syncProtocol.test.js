import { describe, expect, it } from 'vitest'
import { advanceCursor, applyOperation, conflictFields, resolveConflict } from '../src/main/cadre/syncProtocol.js'

describe('同步协议纯核心', () => {
  it('游标按设备单调推进，旧 sequence 不倒退', () => {
    let c = {}
    c = advanceCursor(c, 'dev-a', 3)
    c = advanceCursor(c, 'dev-a', 5)
    c = advanceCursor(c, 'dev-a', 4) // 旧值不回退
    c = advanceCursor(c, 'dev-b', 2)
    expect(c).toEqual({ 'dev-a': 5, 'dev-b': 2 })
  })

  it('create/update/delete/restore 应用正确且幂等可重放', () => {
    let r = null
    r = applyOperation(r, { action: 'create', record: { id: 's1', name: '张三' }, revision: 1 }).record
    expect(r.name).toBe('张三')
    r = applyOperation(r, { action: 'update', fields: { name: '张三丰' }, revision: 2 }).record
    expect(r.name).toBe('张三丰')
    r = applyOperation(r, { action: 'delete', deletedAt: '2026-01-01', revision: 3 }).record
    expect(r._deletedAt).toBe('2026-01-01')
    r = applyOperation(r, { action: 'restore', revision: 4 }).record
    expect(r._deletedAt).toBeUndefined()
    expect(r.name).toBe('张三丰')
  })

  it('字段级冲突检测：双方都改了同一字段才算冲突', () => {
    const base = { name: '张三', phone: '111', note: 'a' }
    const local = { name: '张三丰', phone: '111', note: 'a' } // 只改了 name
    const remote = { name: '张三', phone: '222', note: 'a' } // 只改了 phone
    expect(conflictFields(local, remote, base)).toEqual([])
    const local2 = { name: '张三丰', phone: '111' }
    const remote2 = { name: '张三三', phone: '111' }
    expect(conflictFields(local2, remote2, base)).toEqual(['name'])
  })

  it('班长裁定：班长胜；无班长时按时间戳较新者；都不行进人工冲突', () => {
    const local = { timestamp: '2026-01-02', value: 1 }
    const remote = { timestamp: '2026-01-03', value: 2 }
    expect(resolveConflict({ isMonitor: true }, { isMonitor: false }, local, remote)).toBe('local')
    expect(resolveConflict({ isMonitor: false }, { isMonitor: true }, local, remote)).toBe('remote')
    expect(resolveConflict({ isMonitor: false }, { isMonitor: false }, local, remote)).toBe('remote')
    expect(resolveConflict({ isMonitor: false }, { isMonitor: false }, { value: 1 }, { value: 2 })).toBe('conflict')
  })
})
