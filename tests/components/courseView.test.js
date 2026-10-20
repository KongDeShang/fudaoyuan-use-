// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub } from './helpers/mountView.js'

installCanvasStub()

const h = vi.hoisted(() => {
  const openGlobalProfile = vi.fn()
  return {
    openGlobalProfile,
    state: {
      courses: [
        { id: 'c1', name: '高等数学', term: '2025-2026学年第一学期', credit: 4, classNames: ['计算机1班'], status: 'active', assessmentMethod: '闭卷考试' },
        { id: 'c2', name: '大学英语', term: '2025-2026学年第一学期', credit: 2, classNames: ['计算机1班'], status: 'active', assessmentMethod: '闭卷考试' }
      ],
      students: [
        { id: 's1', name: '张三', studentNo: '001', class: '计算机1班' },
        { id: 's2', name: '李四', studentNo: '002', class: '计算机1班' }
      ],
      scores: [
        { id: 'sc1', courseId: 'c1', studentName: '张三', subject: '高等数学', term: '2025-2026学年第一学期', score: 90, fullScore: 100 }
      ],
      settings: { semesterLabel: '2025-2026学年第一学期' },
      classList: ['计算机1班'],
      genderOf: () => '男',
      studentByName: (name) => [
        { id: 's1', name: '张三', studentNo: '001', class: '计算机1班', gender: '男' },
        { id: 's2', name: '李四', studentNo: '002', class: '计算机1班', gender: '男' }
      ].find(s => s.name === name) || null,
      openGlobalProfile,
      markDirty: vi.fn()
    }
  }
})

vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => h.state
}))

import CourseView from '../../src/renderer/src/components/scores/CourseView.vue'

describe('CourseView', () => {
  it('显示课程列表、课程详情和缺分状态', async () => {
    const wrapper = mount(CourseView, { global: appGlobal() })
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('高等数学')
    expect(wrapper.text()).toContain('大学英语')
    const math = wrapper.findAll('.course-list__item').find(item => item.text().includes('高等数学'))
    await math.trigger('click')
    await wrapper.vm.$nextTick()
    await new Promise(r => setTimeout(r, 20))
    expect(wrapper.text()).toContain('张三')
    expect(wrapper.text()).toContain('未录入')
    expect(wrapper.findAll('.course-list__item')).toHaveLength(2)
    wrapper.unmount()
  })

  it('点击课程后切换到对应学生成绩', async () => {
    const wrapper = mount(CourseView, { global: appGlobal() })
    await wrapper.vm.$nextTick()
    const items = wrapper.findAll('.course-list__item')
    const math = items.find(item => item.text().includes('高等数学'))
    expect(math).toBeTruthy()
    await math.trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.course-detail__head h3').text()).toBe('高等数学')
    wrapper.unmount()
  })
})
