import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { useCadreWorkspace } from '../src/renderer/src/apps/cadre/cadreWorkspace.js'

function makeStore() {
  return reactive({ settings: {}, markDirty: vi.fn() })
}

describe('E1 · 单班工作区', () => {
  it('创建真实班级后不能切换第二个班', () => {
    const store = makeStore()
    const ws = useCadreWorkspace(store)
    expect(ws.createWorkspace({ name: '机械2401班', source: 'real' })).toMatchObject({ ok: true })
    expect(ws.hasWorkspace.value).toBe(true)
    expect(ws.canExport.value).toBe(true)
    expect(ws.createWorkspace({ name: '另一个班' })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('不能切换')
    })
    expect(store.markDirty).toHaveBeenCalledWith('settings')
  })

  it('演示班级不能正式导出', () => {
    const store = makeStore()
    const ws = useCadreWorkspace(store)
    ws.createWorkspace({ name: '演示班', source: 'demo' })
    expect(ws.workspace.value.source).toBe('demo')
    expect(ws.canExport.value).toBe(false)
  })

  it('退出只解绑工作区，不删除业务集合', () => {
    const store = makeStore()
    store.students = [{ id: 's1' }]
    const ws = useCadreWorkspace(store)
    ws.createWorkspace({ name: '机械2401班' })
    ws.clearWorkspace()
    expect(ws.hasWorkspace.value).toBe(false)
    expect(store.students).toHaveLength(1)
  })

})
