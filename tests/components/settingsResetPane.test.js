// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { appGlobal } from './helpers/mountView.js'

vi.mock('../../src/renderer/src/utils/ebridge.js', async () => {
  const actual = await vi.importActual('../../src/renderer/src/utils/ebridge.js')
  return {
    ...actual,
    factoryResetInfo: vi.fn(async () => ({
      clears: ['学生与全部业务记录'],
      keeps: ['已激活授权与设备绑定', '试用台账', '软件更新源配置'],
      stats: { models: 2, backups: 3, diagnostics: 4, attachments: 5 }
    }))
  }
})

const { default: SettingsResetPane } = await import('../../src/renderer/src/components/settings/SettingsResetPane.vue')

describe('SettingsResetPane', () => {
  it('先显示删除与保留边界，再提供备份和重置动作', async () => {
    const factoryReset = vi.fn()
    const exportData = vi.fn()
    const wrapper = mount(SettingsResetPane, {
      props: {
        ctx: reactive({
          store: { students: [{ id: 's1' }, { id: 's2' }] },
          dataStats: { 学生档案: 2, 成绩记录: 10 },
          factoryReset,
          exportData
        })
      },
      global: appGlobal()
    })
    await flushPromises()

    expect(wrapper.text()).toContain('将删除')
    expect(wrapper.text()).toContain('将保留')
    expect(wrapper.text()).toContain('2 人 · 10 条记录')
    expect(wrapper.text()).toContain('2 个')
    expect(wrapper.text()).toContain('已激活授权与设备绑定')

    const buttons = wrapper.findAll('button')
    const backup = buttons.find(button => button.text().includes('先备份'))
    const reset = buttons.find(button => button.text().includes('恢复出厂设置'))
    await backup.trigger('click')
    await reset.trigger('click')
    expect(exportData).toHaveBeenCalledTimes(1)
    expect(factoryReset).toHaveBeenCalledTimes(1)
  })
})
