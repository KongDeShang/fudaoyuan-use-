// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub } from './helpers/mountView.js'

installCanvasStub()

const h = vi.hoisted(() => ({ markDirty: vi.fn() }))
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({
  useAppStore: () => ({
    honor: [],
    classList: ['计算机1班'],
    attachments: [],
    logs: [],
    markDirty: h.markDirty,
    addLog: vi.fn()
  })
}))

import ClassHonorsDrawer from '../../src/renderer/src/components/honor/ClassHonorsDrawer.vue'

describe('班级荣誉抽屉', () => {
  it('能新建班级荣誉并写入 subjectType=class', async () => {
    const wrapper = mount(ClassHonorsDrawer, {
      props: { modelValue: true },
      global: {
        ...appGlobal(),
        stubs: {
          'el-drawer': { inheritAttrs: false, template: '<section class="drawer-stub"><slot /></section>' }
        }
      },
      attachTo: document.body
    })
    await wrapper.findAll('button').find(b => b.text().includes('新增班级荣誉')).trigger('click')
    const state = wrapper.vm.$.setupState
    state.form.className = '计算机1班'
    state.form.title = '2026 年优秀班集体'
    await wrapper.findAll('button').find(b => b.text() === '保存').trigger('click')

    expect(h.markDirty).toHaveBeenCalledWith('honor')
    expect(state.form.className).toBe('计算机1班')
    wrapper.unmount()
  })
})
