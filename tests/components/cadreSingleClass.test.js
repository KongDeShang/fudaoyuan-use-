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
import { makeStoreState, appGlobal, installElectronApi, installCanvasStub } from './helpers/mountView.js'

const cadreBuild = typeof __APP_EDITION__ === 'string' && __APP_EDITION__ === 'cadre'

const state = makeStoreState({
  students: [],
  classList: ['机械2401班'],
  settings: {
    userName: '班长',
    semesterLabel: '2026-2027学年第一学期',
    cadreWorkspace: { classId: 'cls_test', name: '机械2401班', source: 'real', createdAt: '2026-10-01T00:00:00.000Z' }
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

  it('设置关于栏：授权与升级不渲染，恢复出厂（C-8）与软件更新保留', async () => {
    const Settings = (await import('../../src/renderer/src/views/Settings.vue')).default
    const w = mount(Settings, { global: appGlobal() })
    await w.vm.$nextTick()
    expect(w.find('#sec-license').exists()).toBe(false)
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
})
