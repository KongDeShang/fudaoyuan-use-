// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ElMessageBox } from 'element-plus'
import { appGlobal, installElectronApi, installCanvasStub, makeStoreState } from './helpers/mountView.js'

const state = makeStoreState({
  students: [
    { id: 's1', name: '张伟', studentNo: '2021001', class: '计算机1班' },
    { id: 's2', name: '张伟', studentNo: '2021001', class: '计算机1班' }
  ],
  talks: [{ id: 't1', studentId: 's2', studentName: '张伟', topic: '学习' }]
})
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const Panel = (await import('../../src/renderer/src/components/settings/DataCheckPanel.vue')).default

describe('DataCheckPanel 重复学生入口', () => {
  it('重复问题出现「合并重复」，点开能看到两份档案', async () => {
    const w = mount(Panel, { global: appGlobal() })
    await w.vm.$nextTick()
    const merge = w.findAll('button').find(b => b.text().includes('合并重复'))
    expect(merge).toBeTruthy()
    await merge.trigger('click')
    await w.vm.$nextTick()
    expect(w.find('.merge-group').exists()).toBe(true)
    expect(w.text()).toContain('学号 2021001')
    expect(w.text()).toContain('2 份')

    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
    const mergeBtn = w.findAll('button').find(b => b.text() === '合并')
    await mergeBtn.trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalled()
    expect(state.students.map(s => s.id)).toEqual(['s1'])
    expect(state.talks[0].studentId).toBe('s1')
  })
})
