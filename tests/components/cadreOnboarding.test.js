// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CadreOnboarding from '../../src/renderer/src/apps/cadre/CadreOnboarding.vue'

describe('班委端首次引导介绍', () => {
  it('三轮介绍分别说明单班、局域网协作和交接边界', async () => {
    const wrapper = mount(CadreOnboarding)

    expect(wrapper.get('h1').text()).toContain('一个班，一台电脑')
    expect(wrapper.text()).toContain('只显示当前班级')

    await wrapper.get('.cadre-ob__button--primary').trigger('click')
    expect(wrapper.get('h1').text()).toContain('班委一起维护')
    expect(wrapper.text()).toContain('主节点与班长职务相互独立')

    await wrapper.get('.cadre-ob__button--primary').trigger('click')
    expect(wrapper.get('h1').text()).toContain('只交需要交接的内容')
    expect(wrapper.text()).toContain('导入前预览、去重并处理冲突')
    expect(wrapper.get('.cadre-ob__button--primary').text()).toBe('开始绑定班级')

    wrapper.unmount()
  })

  it('支持键盘、进度跳转和跳过介绍', async () => {
    const wrapper = mount(CadreOnboarding)
    const dialog = wrapper.get('[role="dialog"]')

    await dialog.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.findAll('.cadre-ob__progress-item')[1].attributes('aria-current')).toBe('step')

    await dialog.trigger('keydown', { key: 'End' })
    expect(wrapper.findAll('.cadre-ob__progress-item')[2].attributes('aria-current')).toBe('step')

    await wrapper.findAll('.cadre-ob__progress-item')[0].trigger('click')
    expect(wrapper.findAll('.cadre-ob__progress-item')[0].attributes('aria-current')).toBe('step')

    await wrapper.get('.cadre-ob__skip').trigger('click')
    expect(wrapper.emitted('done')).toHaveLength(1)

    wrapper.unmount()
  })
})
