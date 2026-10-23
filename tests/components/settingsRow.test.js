// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SettingsRow from '../../src/renderer/src/components/settings/SettingsRow.vue'
import { appGlobal } from './helpers/mountView.js'

describe('SettingsRow', () => {
  it('用名称、当前值和单一动作组成一条设置行', () => {
    const wrapper = mount(SettingsRow, {
      props: {
        label: '数据存储位置',
        description: '本机数据目录',
        value: '1.8 GB',
        actionLabel: '查看明细'
      },
      global: appGlobal()
    })

    expect(wrapper.text()).toContain('数据存储位置')
    expect(wrapper.text()).toContain('1.8 GB')
    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.find('button').attributes('aria-label')).toContain('数据存储位置')
  })

  it('动作可点击，危险态和展开态有明确语义', async () => {
    const wrapper = mount(SettingsRow, {
      props: {
        label: '恢复出厂设置',
        actionLabel: '管理',
        tone: 'danger',
        expanded: true
      },
      global: appGlobal()
    })

    expect(wrapper.classes()).toContain('is-danger')
    expect(wrapper.find('button').attributes('aria-expanded')).toBe('true')
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('action')).toHaveLength(1)
  })
})
