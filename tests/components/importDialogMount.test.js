// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => ({
    settings: {},
    students: [],
    scores: [],
    classes: [],
    classList: [],
    markDirty: vi.fn()
  })
}))

import ImportDialog from '../../src/renderer/src/components/import/ImportDialog.vue'

function mountDialog(collection = 'students') {
  return mount(ImportDialog, {
    props: { modelValue: true, collection },
    global: {
      stubs: {
        teleport: true,
        'el-dialog': { inheritAttrs: false, template: '<div class="dialog-stub"><slot /><slot name="footer" /></div>' },
        'el-select': { inheritAttrs: false, template: '<div class="select-stub"><slot /></div>' },
        'el-option': { inheritAttrs: false, template: '<span><slot /></span>' },
        'el-button': { inheritAttrs: false, props: ['disabled'], template: '<button :disabled="disabled"><slot /></button>' },
        'el-input': { inheritAttrs: false, template: '<input />' },
        'el-checkbox': { inheritAttrs: false, template: '<label><slot /></label>' },
        'el-collapse': { inheritAttrs: false, template: '<div><slot /></div>' },
        'el-collapse-item': { inheritAttrs: false, template: '<div><slot /></div>' }
      }
    }
  })
}

describe('ImportDialog 挂载行为（不加载 Element Plus 真实渲染）', () => {
  it('学生导入从选文件开始，模板与文件输入可用', () => {
    const w = mountDialog('students')
    expect(w.find('.import-host').exists()).toBe(true)
    expect(w.find('.dialog-stub').exists()).toBe(true)
    expect(w.text()).toContain('选一份 CSV')
    expect(w.text()).toContain('选择文件')
    expect(w.text()).toContain('下载导入模板')
    expect(w.text()).toContain('数据只在本机处理')
    expect(w.find('.imp-drop').exists()).toBe(true)
    expect(w.find('.imp-drop__chips').text()).toContain('只在本机读取')
    const input = w.find('input[type="file"]')
    expect(input.exists()).toBe(true)
    expect(input.attributes('accept')).toContain('.csv')
    expect(input.attributes('accept')).toContain('.xlsx')
    w.unmount()
  })

  it('课表导入先选范围，缺范围时下一步不可点', () => {
    const w = mountDialog('timetable')
    expect(w.find('.imp-scope').exists()).toBe(true)
    expect(w.text()).toContain('先定下这次导的是哪一块')
    expect(w.text()).toContain('班级学期')
    const next = w.findAll('button').find(b => b.text().includes('下一步'))
    expect(next).toBeTruthy()
    expect(next.attributes('disabled')).toBeDefined()
    w.unmount()
  })
})
