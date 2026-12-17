// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { appGlobal, makeStoreState } from './helpers/mountView.js'

/**
 * 学生「我的」首页（B2-4）。
 *
 * 五块必须真的从共享数据里长出来，而不是写死的入口卡片：
 * 公告只显示「已发布 + 全班公开」，待办只算本人未交的收集任务，
 * 我的提交来自本人有效提交，快捷申请带上当前状态，活动报名是明确的占位。
 */
vi.mock('../../src/renderer/src/features/accessControl.js', () => ({
  viewerStudentNo: () => '2024001',
  viewerRole: () => 'student'
}))

const state = makeStoreState({
  students: [{ id: 'stu1', name: '张三', studentNo: '2024001', class: '机械2401班' }],
  announcements: [
    { id: 'ann1', title: '班会通知', status: 'published', scope: 'class', publishedAt: '2026-12-17T02:00:00.000Z' },
    { id: 'ann2', title: '班委内部提醒', status: 'published', scope: 'cadre', publishedAt: '2026-12-17T03:00:00.000Z' }
  ],
  taskCollections: [
    { id: 'tcol1', title: '寒假去向登记', dueAt: '2099-12-31T23:59', audience: 'class' },
    { id: 'tcol2', title: '设计作业提交', dueAt: '2099-12-31T23:59', audience: 'class' }
  ],
  taskSubmissions: [
    {
      id: 'tsub1',
      collectionId: 'tcol2',
      studentNo: '2024001',
      studentName: '张三',
      status: 'submitted',
      submittedAt: '2026-12-17T02:30:00.000Z'
    }
  ],
  applications: [
    { id: 'appl1', studentNo: '2024001', type: 'leave', status: 'cadre_approved', submittedAt: '2026-12-17T04:00:00.000Z' }
  ]
})
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))

import StudentHome from '../../src/renderer/src/components/home/StudentHome.vue'

describe('学生首页 · 五块内容', () => {
  it('只显示面向全班公开的公告，未公开的班委公告不外泄', async () => {
    const w = mount(StudentHome, { global: appGlobal() })
    await flushPromises()
    const text = w.text()
    expect(text).toContain('班会通知')
    expect(text).not.toContain('班委内部提醒')
  })

  it('我的待办只算本人未交、未截止的任务；已交的进「我的提交」', async () => {
    const w = mount(StudentHome, { global: appGlobal() })
    await flushPromises()
    const text = w.text()
    expect(text).toContain('我的待办')
    expect(text).toContain('寒假去向登记')
    expect(text).toContain('我的提交')
    expect(text).toContain('设计作业提交')
  })

  it('快捷申请带出本人申请与当前状态', async () => {
    const w = mount(StudentHome, { global: appGlobal() })
    await flushPromises()
    expect(w.text()).toContain('快捷申请')
    expect(w.text()).toContain('请假（离校）')
    expect(w.text()).toContain('待辅导员终审')
  })

  it('活动报名是明确占位，不放假入口', async () => {
    const w = mount(StudentHome, { global: appGlobal() })
    await flushPromises()
    expect(w.text()).toContain('活动报名')
    expect(w.text()).toContain('后续开放')
  })
})
