import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm: vi.fn().mockResolvedValue('confirm') }
}))

import { useAppStore } from '../src/renderer/src/stores/appStore.js'
import { useCrud } from '../src/renderer/src/utils/useCrud.js'

describe('C2 · useCrud 接入统一 mutation', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('真实 store 暴露 mutation 服务，审计直接进入用户可见日志', () => {
    const store = useAppStore()
    expect(store.mutations).toBeTruthy()

    const result = store.mutations.createRecord({
      collection: 'focus',
      record: { id: 'focus-1', studentName: '张伟', level: 'L2' },
      reason: '集成测试'
    })

    expect(result.ok).toBe(true)
    expect(store.focus[0]).toMatchObject({ id: 'focus-1', revision: 1 })
    expect(store.logs[0]).toMatchObject({
      operationId: result.operationId,
      action: '添加',
      recordId: 'focus-1',
      revision: 1
    })
  })

  it('useCrud 新建、编辑、删除产生连续 revision；撤销删除走 mutation', async () => {
    const store = useAppStore()
    const crud = useCrud(store, {
      collection: 'focus',
      idPrefix: 'focus',
      defaults: { studentName: '', level: 'L2', category: '心理' },
      subject: '重点学生'
    })

    crud.onSubmit({ studentName: '张伟', level: 'L2', category: '心理' })
    const created = store.focus[0]
    expect(created.revision).toBe(1)
    expect(store.logs[0].operationId).toBeTruthy()

    crud.openEdit(created)
    crud.onSubmit({ studentName: '张伟', level: 'L1', category: '心理' })
    expect(store.focus[0].revision).toBe(2)
    expect(store.logs[0]).toMatchObject({ action: '编辑', revision: 2 })
    expect(store.logs[0].diff.map(item => item.field)).toEqual(['level'])

    await crud.confirmDelete(store.focus[0])
    expect(store.focus).toHaveLength(0)
    const deletedLog = store.logs.find(item => item.action === '删除')
    expect(deletedLog).toBeTruthy()
    expect(deletedLog.undoDelete).toMatchObject({
      collection: 'focus',
      record: { id: created.id, revision: 3 }
    })
    expect(deletedLog.undoDelete.versionId).toBeTruthy()

    const restored = store.restoreDeleted(deletedLog.id)
    expect(restored.ok).toBe(true)
    expect(store.focus[0]).toMatchObject({ id: created.id, revision: 4 })
    expect(store.logs[0].action).toBe('恢复')
  })
})
