/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @vitest-environment jsdom

/**
 * R8 · 班委端单班 UI 简化 —— 行为测试（仅 cadre 构建）。
 *
 * __APP_EDITION__ 由 Vite 在构建期注入成字面量，所以这些用例只有在
 * EDU_APP_EDITION=cadre 的 vitest 运行里才执行（否则 skip）：
 *   EDU_APP_EDITION=cadre npx vitest run tests/components/cadreSingleClass.test.js
 *
 * 覆盖：单班上下文、筛选锁定、首页四项 KPI、设置隐藏项、课表导入范围锁定。
 * 静态守卫在 tests/static/cadreSingleClassStatic.test.js。
 */
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { makeStoreState, appGlobal, installElectronApi, installCanvasStub, makeRouter } from './helpers/mountView.js'

const cadreBuild = typeof __APP_EDITION__ === 'string' && __APP_EDITION__ === 'cadre'

const state = makeStoreState({
  students: [],
  classList: ['机械2401班'],
  settings: {
    userName: '班长',
    semesterLabel: '2026-2027学年第一学期',
    cadreWorkspace: {
      classId: 'cls_test',
      name: '机械2401班',
      source: 'real',
      createdAt: '2026-10-01T00:00:00.000Z',
      profile: { name: '张同学', position: '学习委员' }
    }
  }
})
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

describe.skipIf(!cadreBuild)('R8 班委端单班行为（cadre 构建）', () => {
  it('useWorkspaceContext：候选班只有绑定班，能力全部单班化', async () => {
    const { useWorkspaceContext } = await import('../../src/renderer/src/utils/workspaceContext')
    const ctx = useWorkspaceContext()
    expect(ctx.className.value).toBe('机械2401班')
    expect(ctx.classOptions.value).toEqual(['机械2401班'])
    expect(ctx.canPickClass).toBe(false)
    expect(ctx.singleClass).toBe(true)
    expect(ctx.showClassSummary).toBe(false)
    expect(ctx.showClassColumns).toBe(false)
    expect(ctx.showClassGrouping).toBe(false)
    expect(ctx.profilePresentation).toBe('page')
    expect(ctx.defaultTableDensity).toBe('compact')
    expect(ctx.showTableDensitySwitch).toBe(false)
    expect(ctx.identityFallback).toBe('示例同学')
  })

  it('useWorkspaceClassSync：清除筛选/改班都会被拉回绑定班（单班锁定）', async () => {
    const { useWorkspaceClassSync } = await import('../../src/renderer/src/utils/workspaceContext')
    const { reactive, effectScope, nextTick } = await import('vue')
    const ui = reactive({ filterClass: '' })
    const scope = effectScope()
    scope.run(() => useWorkspaceClassSync(ui))
    await nextTick()
    expect(ui.filterClass).toBe('机械2401班')

    ui.filterClass = '别的班'
    await nextTick()
    expect(ui.filterClass).toBe('机械2401班')

    ui.filterClass = ''
    await nextTick()
    expect(ui.filterClass).toBe('机械2401班')
    scope.stop()
  })

  it('首页只显示单班工作台：四项 KPI 常驻、无「我的班级」跨班面板、空态引导导入本班学生', async () => {
    const Home = (await import('../../src/renderer/src/views/Home.vue')).default
    const w = mount(Home, { global: appGlobal() })
    await w.vm.$nextTick()
    const text = w.text()
    for (const label of ['人数', '本周考勤', '待办', '待谈话']) {
      expect(text, label).toContain(label)
    }
    expect(w.find('.home-panel--classes').exists()).toBe(false)
    expect(w.find('.demo-workspace-card').exists()).toBe(false)
    expect(text).toContain('导入本班学生名单')
    w.unmount()
  })

  it('设置关于栏：授权与升级、激活码、恢复出厂与软件更新都保留', async () => {
    const Settings = (await import('../../src/renderer/src/views/Settings.vue')).default
    const router = makeRouter()
    await router.push('/settings?tab=support')
    await router.isReady()
    const w = mount(Settings, { global: appGlobal({ router }) })
    await w.vm.$nextTick()
    expect(w.find('#sec-license').exists()).toBe(true)
    expect(w.text()).toContain('输入激活码')
    expect(w.find('#sec-reset').exists()).toBe(true)
    expect(w.find('#sec-update').exists()).toBe(true)
    w.unmount()
  })

  it('课表导入：范围锁定当前班，不渲染班级下拉（学期下拉仍在）', async () => {
    const ImportDialog = (await import('../../src/renderer/src/components/import/ImportDialog.vue')).default
    const w = mount(ImportDialog, {
      props: { modelValue: true, collection: 'timetable' },
      global: {
        stubs: {
          teleport: true,
          'el-dialog': { inheritAttrs: false, template: '<div class="dialog-stub"><slot /><slot name="footer" /></div>' },
          'el-select': { inheritAttrs: false, template: '<div class="select-stub"><slot /></div>' },
          'el-option': { inheritAttrs: false, template: '<span><slot /></span>' },
          'el-button': { inheritAttrs: false, props: ['disabled'], template: '<button :disabled="disabled"><slot /></button>' },
          'el-input': { inheritAttrs: false, template: '<input />' }
        }
      }
    })
    await w.vm.$nextTick()
    expect(w.find('.imp-scope').exists()).toBe(true)
    expect(w.find('.imp-scope__locked').exists()).toBe(true)
    expect(w.find('.imp-scope__locked').text()).toBe('机械2401班')
    const rows = w.findAll('.imp-scope__row')
    expect(rows.length).toBe(2)
    expect(rows[0].find('.select-stub').exists()).toBe(false)
    expect(rows[1].find('.select-stub').exists()).toBe(true)
    w.unmount()
  })

  it('学生页首次挂载就只展示绑定班，其他班学生不进入列表与统计', async () => {
    const before = state.students
    state.students = [
      { id: 's1', name: '本班学生', class: '机械2401班', studentNo: '20240001', status: '在读' },
      { id: 's2', name: '外班学生', class: '机械2402班', studentNo: '20240002', status: '在读' }
    ]
    const Students = (await import('../../src/renderer/src/views/Students.vue')).default
    const w = mount(Students, { global: appGlobal() })
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    const text = w.text()
    expect(text).toContain('本班学生')
    expect(text).not.toContain('外班学生')
    expect(text).toContain('共 1 名学生')
    expect(text).not.toContain('显示 1 / 1 人')
    expect(text).not.toContain('班级')
    expect(w.find('.students-class-rail').exists()).toBe(false)
    expect(w.find('[aria-label^="筛选学生"]').exists()).toBe(true)
    w.unmount()
    state.students = before
  })

  it('侧栏用班级与职务表达身份，不再显示管理数量和空字段占位', async () => {
    state.settings = { ...state.settings, school: '', department: '' }
    const AppSidebar = (await import('../../src/renderer/src/components/layout/AppSidebar.vue')).default
    const w = mount(AppSidebar, { global: appGlobal() })
    await w.vm.$nextTick()
    const brief = w.find('.user-brief')
    expect(brief.text()).toContain('张同学')
    expect(brief.text()).toContain('机械2401班 · 学习委员')
    expect(brief.text()).not.toContain('管理：')
    expect(brief.text()).not.toContain('未设置学校/学院')
    w.unmount()
  })

  it('记录表班委端直接使用紧凑密度，不显示标准/紧凑切换', async () => {
    const RecordTable = (await import('../../src/renderer/src/components/table/RecordTable.vue')).default
    const w = mount(RecordTable, {
      props: {
        records: [{ id: 'r1', studentName: '张三' }],
        columns: [{ key: 'studentName', label: '学生' }]
      },
      global: appGlobal()
    })
    await w.vm.$nextTick()
    expect(w.find('.record-table__density').exists()).toBe(false)
    expect(w.find('.el-table').classes()).toContain('el-table--small')
    w.unmount()
  })

  it('学生身份卡在班委端不重复显示当前班', async () => {
    const StudentIdentityCard = (await import('../../src/renderer/src/components/student/StudentIdentityCard.vue')).default
    const w = mount(StudentIdentityCard, {
      props: {
        identity: { name: '张三', className: '机械2401班', studentNo: '20240001', gender: '男' }
      },
      global: appGlobal()
    })
    expect(w.find('.student-identity-card__meta').text()).toBe('20240001 · 男')
    w.unmount()
  })

  it('学生档案 page 外壳不挂载抽屉，并保留返回入口', async () => {
    const before = state.students
    const beforeLookup = state.studentByName
    state.students = [{
      id: 's-profile',
      name: '张三',
      class: '机械2401班',
      studentNo: '20240001',
      gender: '男',
      status: '在读'
    }]
    state.studentByName = name => state.students.find(s => s.name === name) || null
    const StudentProfileDrawer = (await import('../../src/renderer/src/components/student/StudentProfileDrawer.vue')).default
    const w = mount(StudentProfileDrawer, {
      props: { modelValue: true, studentId: 's-profile', presentation: 'page' },
      global: appGlobal()
    })
    await w.vm.$nextTick()
    expect(w.find('section.profile-page').exists()).toBe(true)
    expect(w.find('.el-drawer.profile-drawer').exists()).toBe(false)
    expect(w.text()).toContain('返回学生列表')
    w.unmount()
    state.students = before
    state.studentByName = beforeLookup
  })

  it('学生档案抽屉关闭时不把空态留在页面正文里', async () => {
    const StudentProfileDrawer = (await import('../../src/renderer/src/components/student/StudentProfileDrawer.vue')).default
    const w = mount(StudentProfileDrawer, {
      props: { modelValue: false, studentId: 'missing' },
      global: appGlobal()
    })
    expect(w.find('.profile-empty').exists()).toBe(false)
    expect(w.find('.profile').exists()).toBe(false)
    w.unmount()
  })

  it('心理摸排只统计当前班，不出现跨班覆盖率条形图', async () => {
    const before = {
      students: state.students,
      focus: state.focus,
      psych: state.psych,
      studentByName: state.studentByName
    }
    state.students = [
      { id: 's1', name: '本班学生', class: '机械2401班', studentNo: '1', status: '在读' },
      { id: 's2', name: '外班学生', class: '机械2402班', studentNo: '2', status: '在读' }
    ]
    state.studentByName = name => state.students.find(s => s.name === name) || null
    state.focus = [
      { id: 'f1', studentName: '本班学生', level: 'L1', category: '心理' },
      { id: 'f2', studentName: '外班学生', level: 'L1', category: '心理' }
    ]
    state.psych = []
    const Psych = (await import('../../src/renderer/src/views/Psych.vue')).default
    const w = mount(Psych, { global: appGlobal() })
    await w.vm.$nextTick()
    const kpi = w.findAll('.dp-kpi').find(k => k.text().includes('L1 心理关注'))
    expect(kpi.find('.dp-kpi__value').text()).toBe('1')
    expect(w.find('.dp-bars').exists()).toBe(false)
    expect(w.text()).not.toContain('机械2402班')
    w.unmount()
    state.students = before.students
    state.focus = before.focus
    state.psych = before.psych
    state.studentByName = before.studentByName
  })

  it('心理摸排周期使用横向时间线，并默认定位最近节点', async () => {
    const before = {
      students: state.students,
      psych: state.psych,
      studentByName: state.studentByName,
      classOf: state.classOf
    }
    const now = new Date()
    const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-15`
    const previousDate = new Date(now.getFullYear(), now.getMonth() - 1, 15)
    const previous = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, '0')}-15`
    state.students = [{ id: 's1', name: '张三', class: '机械2401班', studentNo: '1', status: '在读' }]
    state.studentByName = name => state.students.find(s => s.name === name) || null
    state.classOf = name => state.students.find(s => s.name === name)?.class || ''
    state.psych = [
      { id: 'p1', studentName: '张三', date: current, mood: '晴', riskLevel: '正常' },
      { id: 'p2', studentName: '张三', date: previous, mood: '多云', riskLevel: '关注' }
    ]
    const Psych = (await import('../../src/renderer/src/views/Psych.vue')).default
    const w = mount(Psych, { global: appGlobal() })
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    expect(w.find('.timeline-rail').exists()).toBe(true)
    expect(w.find('.psych-flat__periods').exists()).toBe(false)
    expect(w.findAll('[role="tab"]')[0].attributes('aria-selected')).toBe('true')
    w.unmount()
    state.students = before.students
    state.psych = before.psych
    state.studentByName = before.studentByName
    state.classOf = before.classOf
  })
})
