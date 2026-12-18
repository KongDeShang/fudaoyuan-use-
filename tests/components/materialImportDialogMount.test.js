// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => ({
    settings: { userName: '王老师' },
    materials: [],
    markDirty: vi.fn(),
    addLog: vi.fn()
  })
}))

import MaterialImportDialog from '../../src/renderer/src/components/import/MaterialImportDialog.vue'

describe('MaterialImportDialog 挂载行为', () => {
  it('第一屏直接选材料，不提供系统模板或业务栏目选择', () => {
    const w = mount(MaterialImportDialog, {
      props: { modelValue: true },
      global: {
        stubs: {
          teleport: true,
          'el-dialog': { inheritAttrs: false, template: '<div class="dialog-stub"><slot /><slot name="footer" /></div>' },
          'el-button': { inheritAttrs: false, props: ['disabled'], template: '<button :disabled="disabled"><slot /></button>' }
        }
      }
    })
    expect(w.find('.material-import-host').exists()).toBe(true)
    expect(w.find('.mi-drop').exists()).toBe(true)
    expect(w.text()).toContain('不套用系统模板')
    expect(w.text()).toContain('不改字段名')
    expect(w.text()).toContain('不删列')
    expect(w.text()).not.toContain('下载导入模板')
    const input = w.find('input[type="file"]')
    expect(input.exists()).toBe(true)
    expect(input.attributes('accept')).toContain('.csv')
    expect(input.attributes('accept')).toContain('.xlsx')
    expect(input.attributes('accept')).toContain('.json')
    w.unmount()
  })
})
