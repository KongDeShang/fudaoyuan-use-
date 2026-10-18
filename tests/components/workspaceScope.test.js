// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia } from 'pinia'
import { appGlobal } from './helpers/mountView.js'
import { useAppStore } from '../../src/renderer/src/stores/appStore.js'
import WorkspaceScope from '../../src/renderer/src/components/layout/WorkspaceScope.vue'

let wrapper = null
let global = null

beforeEach(() => {
  global = appGlobal()
  setActivePinia(global.plugins[1])
  const store = useAppStore()
  store.students = [
    { id: 's1', name: '张三', class: '计算机1班', gender: '男' }
  ]
  store.settings = {
    semesterLabel: '2026-2027学年第一学期'
  }
})

afterEach(() => {
  if (wrapper) wrapper.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('顶栏工作范围', () => {
  it('显示当前班级与缩短后的学期', () => {
    wrapper = mount(WorkspaceScope, { global })
    expect(wrapper.text()).toContain('全部班级')
    expect(wrapper.text()).toContain('26–27 第一学期')
  })

  it('点开后有班级和学期两个入口，并说明影响范围', async () => {
    wrapper = mount(WorkspaceScope, { global, attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await flushPromises()
    const text = document.body.textContent
    expect(text).toContain('工作范围')
    expect(text).toContain('当前班级')
    expect(text).toContain('当前学期')
    expect(text).toContain('成绩、考勤、课表和任务页面')
  })
})
