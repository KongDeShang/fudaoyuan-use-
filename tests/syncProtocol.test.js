import { describe, expect, it } from 'vitest'
import { advanceCursor, applyOperation } from '../src/main/cadre/syncProtocol.js'

/**
 * G-6（2026-11-02）：生产路径的字段级合并与冲突裁定在渲染层
 * `apps/cadre/cadreSync.js`（detectLocalConflicts / buildConflictResolution，
 * 见 tests/cadreSync.test.js）。本文件只保留运行时内存兜底用的两个纯函数，
 * 不再给"不生效的冲突实现"提供测试掩护。
 */
describe('同步协议 · 内存兜底纯函数', () => {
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

  it('G-6：缺失记录不接受 update/delete/restore（不再产出无 id 的孤儿记录）', () => {
    expect(applyOperation(null, { action: 'update', fields: { name: 'x' }, revision: 1 })).toEqual({ record: null, applied: false })
    expect(applyOperation(null, { action: 'delete', revision: 1 })).toEqual({ record: null, applied: false })
    expect(applyOperation(null, { action: 'restore', revision: 1 })).toEqual({ record: null, applied: false })
    // create 在缺失时照常应用
    expect(applyOperation(null, { action: 'create', record: { id: 's2' }, revision: 1 }).applied).toBe(true)
  })
})
