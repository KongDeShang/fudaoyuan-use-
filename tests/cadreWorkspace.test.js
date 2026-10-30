import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { useCadreWorkspace, workspaceDeviceName } from '../src/renderer/src/apps/cadre/cadreWorkspace.js'

function makeStore() {
  return reactive({ settings: {}, markDirty: vi.fn() })
}

describe('E1 · 单班工作区', () => {
  it('创建真实班级后不能切换第二个班', () => {
    const store = makeStore()
    const ws = useCadreWorkspace(store)
    const created = ws.createWorkspace({ name: '机械2401班', source: 'real' })
    expect(created).toMatchObject({ ok: true })
    expect(created.workspace.classId).toMatch(/^cls_/)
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

  it('D-1：加入已有班级时采用中枢返回的 classId，不再随机生成', () => {
    const store = makeStore()
    const ws = useCadreWorkspace(store)
    const created = ws.createWorkspace({
      name: '机械2401班', source: 'real', isMonitor: false, classId: 'cls_hub'
    })
    expect(created).toMatchObject({ ok: true })
    expect(created.workspace.classId).toBe('cls_hub')
    expect(created.workspace.isMonitor).toBe(false)
  })

  it('旧版只有班名的工作区会一次性补上稳定 classId', () => {
    const store = makeStore()
    store.settings.cadreWorkspace = { name: '机械2401班', source: 'real', createdAt: '2026-10-20T00:00:00.000Z' }
    const ws = useCadreWorkspace(store)
    const first = ws.ensureClassId()
    const second = ws.ensureClassId()
    expect(first.classId).toMatch(/^cls_/)
    expect(second.classId).toBe(first.classId)
    expect(store.settings.cadreWorkspace.classId).toBe(first.classId)
  })

  it('退出后重建会得到新的 classId，旧数据仍保留', () => {
    const store = makeStore()
    store.students = [{ id: 's1', class: '机械2401班' }]
    const ws = useCadreWorkspace(store)
    const first = ws.createWorkspace({ name: '机械2401班' }).workspace.classId
    ws.clearWorkspace()
    const second = ws.createWorkspace({ name: '机械2401班' }).workspace.classId
    expect(second).not.toBe(first)
    expect(store.students).toHaveLength(1)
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

  it('创建时写入本机身份（姓名/学号/职务）并同步 userName，班长主节点可设', () => {
    const store = makeStore()
    const ws = useCadreWorkspace(store)
    const created = ws.createWorkspace({
      name: '机械2401班',
      source: 'real',
      isMonitor: true,
      profile: { name: '张三', studentNo: '2024001', position: '班长' }
    })
    expect(created.ok).toBe(true)
    expect(created.workspace).toMatchObject({
      isMonitor: true,
      profile: { name: '张三', studentNo: '2024001', position: '班长' }
    })
    expect(store.settings.userName).toBe('张三')
  })

  it('setProfile 可完善身份并同步 userName，setMonitor 切换班长节点', () => {
    const store = makeStore()
    const ws = useCadreWorkspace(store)
    ws.createWorkspace({ name: '机械2401班', profile: { name: '李四', position: '学习委员' } })
    expect(ws.setProfile({ name: '李四', studentNo: '2024002', position: '团支书' }).ok).toBe(true)
    expect(ws.workspace.value.profile).toMatchObject({ studentNo: '2024002', position: '团支书' })
    expect(store.settings.userName).toBe('李四')
    expect(ws.setMonitor(true).ok).toBe(true)
    expect(ws.workspace.value.isMonitor).toBe(true)
  })

  it('nodeRole 是协同节点唯一事实源，isMonitor 仅作兼容派生', () => {
    const store = makeStore()
    const ws = useCadreWorkspace(store)
    const created = ws.createWorkspace({ name: '机械2401班', nodeRole: 'main' })
    expect(created.workspace.nodeRole).toBe('main')
    expect(created.workspace.isMonitor).toBe(true)
    expect(ws.setNodeRole('secondary').ok).toBe(true)
    expect(ws.workspace.value.nodeRole).toBe('secondary')
    expect(ws.workspace.value.isMonitor).toBe(false)
    expect(ws.setNodeRole('').ok).toBe(true)
    expect(ws.workspace.value.nodeRole).toBe('')
    expect(ws.workspace.value.isMonitor).toBe(false)
  })

  it('旧工作区一次性补 nodeRole：isMonitor 真→main，否则→secondary', () => {
    const mainStore = makeStore()
    mainStore.settings.cadreWorkspace = { name: '机械2401班', classId: 'cls_a', isMonitor: true }
    const mainWs = useCadreWorkspace(mainStore)
    expect(mainWs.ensureNodeRole().nodeRole).toBe('main')
    expect(mainStore.settings.cadreWorkspace.isMonitor).toBe(true)

    const subStore = makeStore()
    subStore.settings.cadreWorkspace = { name: '机械2401班', classId: 'cls_b', isMonitor: false }
    const subWs = useCadreWorkspace(subStore)
    expect(subWs.ensureNodeRole().nodeRole).toBe('secondary')
    expect(subStore.settings.cadreWorkspace.isMonitor).toBe(false)
  })

  it('局域网设备名 = 姓名 · 职务，空值回退空串', () => {
    expect(workspaceDeviceName({ name: '张三', position: '学习委员' })).toBe('张三 · 学习委员')
    expect(workspaceDeviceName({ name: '张三' })).toBe('张三')
    expect(workspaceDeviceName({ position: '班长' })).toBe('班长')
    expect(workspaceDeviceName({})).toBe('')
    expect(workspaceDeviceName(null)).toBe('')
  })

})
