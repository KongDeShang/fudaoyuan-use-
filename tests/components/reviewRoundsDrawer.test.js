// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub } from './helpers/mountView.js'

installCanvasStub()

const h = vi.hoisted(() => ({ markDirty: vi.fn() }))
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({
  useAppStore: () => ({
    reviewRounds: [],
    honor: [],
    finance: [],
    attachments: [],
    logs: [],
    markDirty: h.markDirty,
    addLog: vi.fn()
  })
}))

import ReviewRoundsDrawer from '../../src/renderer/src/components/review/ReviewRoundsDrawer.vue'

describe('班级评议批次抽屉', () => {
  it('关闭状态不把批次管理内容漏到页面正文', () => {
    const wrapper = mount(ReviewRoundsDrawer, {
      props: { modelValue: false, module: 'honor' },
      global: {
        ...appGlobal(),
        stubs: {
          'el-drawer': { inheritAttrs: false, template: '<section class="drawer-stub"><slot /></section>' }
        }
      }
    })
    expect(wrapper.find('.rr').exists()).toBe(false)
    wrapper.unmount()
  })

  it('能新建批次并把标题/成员写入 reviewRounds', async () => {
    const wrapper = mount(ReviewRoundsDrawer, {
      props: { modelValue: true, module: 'honor', className: '计算机1班', term: '2026秋' },
      global: {
        ...appGlobal(),
        stubs: {
          'el-drawer': { inheritAttrs: false, template: '<section class="drawer-stub"><slot /></section>' }
        }
      },
      attachTo: document.body
    })
    await wrapper.findAll('button').find(b => b.text().includes('新建评议批次')).trigger('click')
    const title = wrapper.find('input[placeholder="如：2026 年国家励志奖学金班级评议"]')
    await title.setValue('2026 秋班级评优评议')
    await wrapper.findAll('button').find(b => b.text() === '保存批次').trigger('click')

    expect(h.markDirty).toHaveBeenCalledWith('reviewRounds')
    const saved = wrapper.vm.$.setupState.form
    expect(saved.title).toBe('2026 秋班级评优评议')
    wrapper.unmount()
  })
})
