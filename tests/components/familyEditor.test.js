// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import FamilyEditor from '../../src/renderer/src/components/input/FamilyEditor.vue'
import { appGlobal } from './helpers/mountView.js'

describe('FamilyEditor', () => {
  it('空的家庭人数以 null/undefined 交给数字输入，不触发字符串 prop 警告', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const wrapper = mount(FamilyEditor, {
      props: { modelValue: { count: '', members: [] } },
      global: appGlobal()
    })
    const number = wrapper.findComponent({ name: 'ElInputNumber' })
    expect(number.exists()).toBe(true)
    expect(number.props('modelValue')).toBeUndefined()
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('Expected Number | Null'))
    warn.mockRestore()
  })

  it('输入人数后按业务结构回写；清空时恢复为空字符串', async () => {
    const wrapper = mount(FamilyEditor, {
      props: { modelValue: { count: '', members: [] } },
      global: appGlobal()
    })
    const number = wrapper.findComponent({ name: 'ElInputNumber' })
    number.vm.$emit('update:modelValue', 4)
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('update:modelValue').at(-1)[0]).toMatchObject({ count: 4, members: [] })

    number.vm.$emit('update:modelValue', null)
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('update:modelValue').at(-1)[0]).toMatchObject({ count: '', members: [] })
  })
})
