// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal } from './helpers/mountView.js'
import PageHeader from '../../src/renderer/src/components/common/PageHeader.vue'
import ListToolbar from '../../src/renderer/src/components/common/ListToolbar.vue'
import ExportMenu from '../../src/renderer/src/components/common/ExportMenu.vue'
import FilterBar from '../../src/renderer/src/components/common/FilterBar.vue'

describe('统一页面骨架组件', () => {
  it('PageHeader 标题、状态、说明各就位', () => {
    const w = mount(PageHeader, {
      props: { title: '学生档案', status: '共 5 人', subtitle: '管理学生与班级' },
      global: appGlobal()
    })
    expect(w.find('.page-title').text()).toBe('学生档案')
    expect(w.text()).toContain('共 5 人')
    expect(w.text()).toContain('管理学生与班级')
  })

  it('ListToolbar 搜索、动作和结果数分区渲染', () => {
    const w = mount(ListToolbar, {
      props: { summary: '共 5 条' },
      slots: {
        search: '<input class="stub-search" />',
        actions: '<button class="stub-action">添加</button>'
      },
      global: appGlobal()
    })
    expect(w.find('.stub-search').exists()).toBe(true)
    expect(w.find('.stub-action').exists()).toBe(true)
    expect(w.text()).toContain('共 5 条')
  })

  it('FilterBar 显示条件并可移除/清空', async () => {
    const w = mount(FilterBar, {
      props: { chips: [{ key: 'semester', label: '学期：2026 秋' }], summary: '共 20 条 · 筛选后 8 条', scope: '当前范围：计算机1班' },
      global: appGlobal()
    })
    expect(w.text()).toContain('学期：2026 秋')
    expect(w.text()).toContain('当前范围：计算机1班')
    expect(w.find('.filter-bar__summary').attributes('aria-live')).toBe('polite')
    expect(w.text()).toContain('共 20 条 · 筛选后 8 条')
    await w.find('.filter-bar__chip').trigger('click')
    expect(w.emitted('remove')[0]).toEqual(['semester'])
    await w.find('.filter-bar__clear').trigger('click')
    expect(w.emitted('clear')).toBeTruthy()
  })

  it('ExportMenu 把菜单项交给统一导出入口', async () => {
    const w = mount(ExportMenu, {
      props: { items: [{ command: 'csv', label: '导出 CSV' }, { command: 'xls', label: '导出 Excel' }] },
      global: appGlobal()
    })
    expect(w.text()).toContain('导出')
    await w.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'csv')
    expect(w.emitted('command')[0]).toEqual(['csv'])
  })
})

