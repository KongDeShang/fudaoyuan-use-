import { describe, expect, it } from 'vitest'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'
import {
  applyClassPackageImport,
  buildClassPackageImport,
  classPackageImportHistory,
  formatClassPackageReportText,
  undoClassPackageImport
} from '../src/renderer/src/utils/cadre/classPackageImport.js'

function payload() {
  return {
    manifest: {
      packageId: 'pkg-1',
      moduleList: ['students', 'talks'],
      className: '计算机1班'
    },
    modules: {
      students: [{ id: 's1', name: '张三', class: '计算机1班' }],
      talks: [{ id: 't1', studentId: 's1', studentName: '张三', content: '谈话' }]
    }
  }
}

describe('D4 · 班级包导入计划', () => {
  it('预览在副本上生成，计划阶段不改正式集合', () => {
    const store = { students: [], talks: [], attendance: [] }
    const plan = buildClassPackageImport(store, payload().manifest, payload().modules)

    expect(plan.operations).toHaveLength(2)
    expect(plan.modules).toEqual([
      expect.objectContaining({ collection: 'students', added: 1 }),
      expect.objectContaining({ collection: 'talks', added: 1 })
    ])
    expect(store.students).toEqual([])
    expect(store.talks).toEqual([])
  })

  it('同一 packageId 原子写入后重放不重复', () => {
    const store = { students: [], talks: [] }
    const mutations = createMutationService({
      getCollection: name => store[name],
      markDirty: () => {}
    })
    store.mutations = mutations
    const p = payload()
    const plan = buildClassPackageImport(store, p.manifest, p.modules)
    const first = applyClassPackageImport(store, plan)
    const second = applyClassPackageImport(store, buildClassPackageImport(store, p.manifest, p.modules))

    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    expect(second.changed).toBe(false)
    expect(store.students).toHaveLength(1)
    expect(store.talks).toHaveLength(1)
  })

  it('P0-1：≥2 名学生不再共用 operationId，整批导入成功', () => {    const store = { students: [], talks: [] }
    const mutations = createMutationService({
      getCollection: name => store[name],
      markDirty: () => {}
    })
    store.mutations = mutations
    const manifest = { packageId: 'pkg-2', moduleList: ['students'], className: '计算机1班' }
    const modules = {
      students: [
        { id: 's1', name: '张三', class: '计算机1班' },
        { id: 's2', name: '李四', class: '计算机1班' },
        { id: 's3', name: '王五', class: '计算机1班' }
      ]
    }
    const plan = buildClassPackageImport(store, manifest, modules)
    const opIds = plan.operations.map(op => op.operationId)
    expect(new Set(opIds).size).toBe(opIds.length)
    expect(opIds.every(id => !id.includes(':-1:'))).toBe(true)
    const applied = applyClassPackageImport(store, plan)
    expect(applied.ok).toBe(true)
    expect(store.students).toHaveLength(3)
  })

  it('G-8：包内学生与名册去重同口径——同学号/唯一同名认人，不产生重复学生', () => {
    const store = {
      students: [{ id: 's-local', name: '张三', studentNo: '2024001', class: '计算机1班' }],
      talks: []
    }
    const mutations = createMutationService({
      getCollection: name => store[name],
      markDirty: () => {}
    })
    store.mutations = mutations
    const manifest = { packageId: 'pkg-3', moduleList: ['students'], className: '计算机1班' }
    const modules = {
      students: [
        // 换了 id、学号一致 → 认作同一人，更新而不是新增
        { id: 's-remote', name: '张三', studentNo: '2024001', class: '计算机1班', phone: '13800000000' }
      ]
    }
    const plan = buildClassPackageImport(store, manifest, modules)
    expect(plan.operations.map(o => o.type)).toEqual(['update'])
    expect(plan.operations[0].id).toBe('s-local')
    const applied = applyClassPackageImport(store, plan)
    expect(applied.ok).toBe(true)
    expect(store.students).toHaveLength(1)
    expect(store.students[0].phone).toBe('13800000000')
  })

  it('能识别包内学生缺失的关联记录为建议删除，但不自动删', () => {
    const store = {
      students: [],
      talks: [
        { id: 't0', studentId: 's1', studentName: '张三', content: '包内已缺失的旧谈话' },
        { id: 't2', studentId: 's2', studentName: '李四', content: '别班记录' }
      ]
    }
    const p = payload()
    const plan = buildClassPackageImport(store, p.manifest, p.modules)

    expect(plan.suggestedDeletes).toEqual([expect.objectContaining({ id: 't0', collection: 'talks' })])
    expect(plan.operations.some(op => op.type === 'delete')).toBe(false)
  })

  it('D-6：建议删除只覆盖包内声明的模块，未带模块的记录不动', () => {
    const store = {
      students: [],
      talks: [
        { id: 't0', studentId: 's1', studentName: '张三', content: '包内已缺失的旧谈话' }
      ],
      scores: [
        { id: 'sc0', studentId: 's1', studentName: '张三', score: 90 },
        { id: 'sc1', studentId: 's2', studentName: '李四', score: 80 }
      ],
      zongce: [{ id: 'zc0', studentId: 's1', studentName: '张三' }]
    }
    const p = payload() // moduleList: students + talks；成绩/综测不在包里。
    const plan = buildClassPackageImport(store, p.manifest, p.modules)

    expect(plan.suggestedDeletes.map(d => d.collection)).toEqual(['talks'])
    expect(plan.suggestedDeletes.some(d => d.collection === 'scores' || d.collection === 'zongce')).toBe(false)
  })

  it('学生模块的新字段进入审批清单', () => {
    const store = { students: [], talks: [] }
    const p = payload()
    p.modules.students[0].customTalent = '编程'
    const plan = buildClassPackageImport(store, p.manifest, p.modules)

    expect(plan.unknownFields).toEqual([expect.objectContaining({
      recordId: 's1',
      fields: ['customTalent']
    })])
    expect(plan.operations.find(op => op.collection === 'students').record.customTalent).toBeUndefined()
  })

  it('批准后的新字段才进入新增记录', () => {
    const store = { students: [], talks: [] }
    const p = payload()
    p.modules.students[0].customTalent = '编程'
    const plan = buildClassPackageImport(store, p.manifest, p.modules, {
      allowedUnknownFields: new Set(['customTalent'])
    })

    expect(plan.unknownFields).toEqual([expect.objectContaining({ fields: ['customTalent'] })])
    expect(plan.operations.find(op => op.collection === 'students').record.customTalent).toBe('编程')
  })
})

describe('M-13 · 导入报告与整批撤销', () => {
  it('导入后写入报告、日志与批次台账；撤销后报告标记 undoneAt', () => {
    const store = { students: [], talks: [] }
    const logs = []
    store.addLog = (entry) => { logs.push(entry); return entry }
    const mutations = createMutationService({ getCollection: name => store[name], markDirty: () => {} })
    store.mutations = mutations
    const p = payload()
    const plan = buildClassPackageImport(store, p.manifest, p.modules)
    const applied = applyClassPackageImport(store, plan)
    expect(applied.ok).toBe(true)
    const history = classPackageImportHistory(store)
    expect(history).toHaveLength(1)
    expect(history[0].counts.applied).toBe(2)
    expect(logs.some(entry => entry.undoImport?.kind === 'class-package')).toBe(true)
    const batch = mutations.batches().find(item => item.batchId === plan.batchId)
    expect(batch.meta.packageId).toBe('pkg-1')

    const undone = undoClassPackageImport(store, plan.batchId)
    expect(undone.ok).toBe(true)
    expect(store.students).toHaveLength(0)
    expect(classPackageImportHistory(store)[0].undoneAt).toBeTruthy()
    expect(formatClassPackageReportText(history[0])).toContain('班级交接包导入报告')
  })

  it('导入后又被手工改过的记录，撤销时列为未回滚项', () => {
    const store = { students: [{ id: 's0', name: '旧名', class: '计算机1班' }], talks: [] }
    const mutations = createMutationService({ getCollection: name => store[name], markDirty: () => {} })
    store.mutations = mutations
    const manifest = { packageId: 'pkg-4', moduleList: ['students'], className: '计算机1班' }
    const modules = { students: [{ id: 's0', name: '新名', class: '计算机1班' }] }
    const plan = buildClassPackageImport(store, manifest, modules)
    applyClassPackageImport(store, plan)
    expect(store.students[0].name).toBe('新名')
    // 导入后用户又手工改了一次（模拟）
    store.students[0].name = '手工再改'
    const undone = undoClassPackageImport(store, plan.batchId)
    expect(undone.ok).toBe(true)
    expect(undone.unrestored.length).toBeGreaterThan(0)
    expect(undone.unrestored[0].reason).toContain('导入后被修改过')
  })

  it('报告被裁剪后仍可从批次台账撤销', () => {
    const store = { students: [], talks: [] }
    const mutations = createMutationService({ getCollection: name => store[name], markDirty: () => {} })
    store.mutations = mutations
    const p = payload()
    const plan = buildClassPackageImport(store, p.manifest, p.modules)
    applyClassPackageImport(store, plan)
    // 模拟 settings 里的报告丢失（只保留批次台账）。
    store.settings = { ...store.settings, classPackageImports: [] }
    const undone = undoClassPackageImport(store, plan.batchId)
    expect(undone.ok).toBe(true)
    expect(store.students).toHaveLength(0)
  })
})
