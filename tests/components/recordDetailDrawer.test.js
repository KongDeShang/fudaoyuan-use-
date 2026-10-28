// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import RecordDetailDrawer from '../../src/renderer/src/components/record/RecordDetailDrawer.vue'

function mountDrawer(props = {}) {
  return mount(RecordDetailDrawer, {
    props: {
      modelValue: true,
      collection: 'honor',
      recordId: 'h-1',
      ...props
    },
    global: {
      plugins: [createPinia()],
      stubs: {
        AttachmentPanel: true,
        'el-drawer': { template: '<div><div class="drawer-title">{{ title }}</div><slot /></div>', props: ['title'] },
        'el-empty': { template: '<div>{{ description }}</div>', props: ['description'] },
        'el-button': { template: '<button @click="$emit(\'click\')"><slot /></button>' }
      }
    }
  })
}

describe('RecordDetailDrawer（C0 详情入口）', () => {
  it('渲染标题、徽章、字段与所属评议', () => {
    const w = mountDrawer({
      title: '荣誉详情',
      headline: '国家奖学金',
      badge: '国家级',
      fields: [{ key: 'issuer', label: '颁发单位' }, { key: 'date', label: '日期' }],
      record: { id: 'h-1', issuer: '教育部', date: '2026-05-01', notes: '' },
      roundText: '2026春 评奖评优',
      canJump: true
    })
    expect(w.text()).toContain('荣誉详情')
    expect(w.text()).toContain('国家奖学金')
    expect(w.text()).toContain('国家级')
    expect(w.text()).toContain('颁发单位')
    expect(w.text()).toContain('教育部')
    expect(w.text()).toContain('2026-05-01')
    expect(w.text()).toContain('2026春 评奖评优')
    expect(w.text()).toContain('查看评议')
  })

  it('空值字段显示占位符，不渲染 undefined', () => {
    const w = mountDrawer({
      fields: [{ key: 'notes', label: '备注' }],
      record: { id: 'h-1', notes: '' }
    })
    expect(w.text()).toContain('—')
  })

  it('记录不存在时给空态', () => {
    const w = mountDrawer({ record: null })
    expect(w.text()).toContain('记录不存在或已被删除')
  })

  it('编辑/删除/时间线按钮发出对应事件', async () => {
    const w = mountDrawer({
      studentName: '张三',
      record: { id: 'h-1' },
      deletable: true
    })
    const buttons = w.findAll('button')
    const byText = (t) => buttons.find(b => b.text().includes(t))
    await byText('编辑').trigger('click')
    expect(w.emitted('edit')).toBeTruthy()
    await byText('删除').trigger('click')
    expect(w.emitted('delete')).toBeTruthy()
    await byText('查看学生时间线').trigger('click')
    expect(w.emitted('open-timeline')).toBeTruthy()
  })

  it('不可删除时没有删除按钮', () => {
    const w = mountDrawer({ record: { id: 'h-1' }, deletable: false })
    expect(w.text()).not.toContain('删除')
  })
})
