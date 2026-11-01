import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { readFileSync } from 'node:fs'
import { useAppStore } from '../src/renderer/src/stores/appStore'
import {
  cadreWorkspaceClassName,
  cadreWorkspaceClassId,
  classScopeOptions,
  normalizeSingleClassViewMode,
  useWorkspaceCapabilities,
  useWorkspaceContext,
  useWorkspaceClassSync
} from '../src/renderer/src/utils/workspaceContext'

const read = (path) => readFileSync(new URL(`../src/renderer/src/${path}`, import.meta.url), 'utf8')

describe('全局工作范围', () => {
  let store

  beforeEach(() => {
    setActivePinia(createPinia())
    store = useAppStore()
    store.students = [
      { id: 's1', name: '张三', class: '计算机1班', gender: '男' },
      { id: 's2', name: '李四', class: '计算机2班', gender: '女' }
    ]
    store.settings = {
      classes: ['空班'],
      semesterLabel: '2026-2027学年第一学期'
    }
    vi.spyOn(store, 'markDirty').mockImplementation(() => {})
  })

  it('班级候选与各页面的班级下拉使用同一份口径', () => {
    const ctx = useWorkspaceContext()
    expect(ctx.classOptions.value).toContain('计算机1班')
    expect(ctx.classOptions.value).toContain('计算机2班')
    expect(ctx.classOptions.value).not.toContain('空班')
  })

  it('班级与学期写入同一份 settings，且不会在已失效的班级上停留', () => {
    const ctx = useWorkspaceContext()
    ctx.className.value = '计算机2班'
    expect(store.settings.workspaceClass).toBe('计算机2班')

    ctx.semesterLabel.value = '2026-2027学年第二学期'
    expect(store.settings.semesterLabel).toBe('2026-2027学年第二学期')

    store.settings = { ...store.settings, workspaceClass: '已经删除的班' }
    expect(useWorkspaceContext().className.value).toBe('')
  })

  it('页面筛选与全局范围双向同步，清空后所有页面回到全部班级', async () => {
    const ctx = useWorkspaceContext()
    const ui = reactive({ filterClass: '' })
    const scope = effectScope()
    scope.run(() => useWorkspaceClassSync(ui))

    ctx.className.value = '计算机1班'
    await nextTick()
    expect(ui.filterClass).toBe('计算机1班')

    ui.filterClass = '计算机2班'
    await nextTick()
    expect(ctx.className.value).toBe('计算机2班')

    ctx.className.value = ''
    await nextTick()
    expect(ui.filterClass).toBe('')
    scope.stop()
  })

  it('也支持页面自己的 ref，而不是只支持 useViewState 的 reactive 对象', async () => {
    const ctx = useWorkspaceContext()
    const filterClass = ref('')
    const scope = effectScope()
    scope.run(() => useWorkspaceClassSync(filterClass))

    ctx.className.value = '计算机1班'
    await nextTick()
    expect(filterClass.value).toBe('计算机1班')

    filterClass.value = '计算机2班'
    await nextTick()
    expect(ctx.className.value).toBe('计算机2班')
    scope.stop()
  })

  it('顶栏有统一入口，常用记录页都接到同一份班级范围', () => {
    expect(read('components/layout/AppHeader.vue')).toContain('<WorkspaceScope />')
    for (const page of [
      'views/Attendance.vue',
      'views/Talks.vue',
      'views/Psych.vue',
      'views/Leave.vue',
      'views/Discipline.vue',
      'views/Dorm.vue',
      'views/Focus.vue',
      'views/Pcontact.vue',
      'views/Warnhelp.vue',
      'views/Graduate.vue',
      'views/Stay.vue',
      'views/Timetable.vue'
    ]) {
      expect(read(page), `${page} 还没接全局班级范围`).toContain('useWorkspaceClassSync')
    }
    expect(read('views/Students.vue')).toContain('useWorkspaceContext')
    expect(read('views/Scores.vue')).toContain('useWorkspaceContext')
    expect(read('views/Settings.vue')).toContain('store.settings?.semesterLabel')
    const settingsProfile = read('components/settings/SettingsProfilePane.vue')
    expect(settingsProfile).not.toContain('v-model="settingsForm.semesterLabel"')
    expect(settingsProfile).toContain('由页面顶部的「工作范围」统一切换')
  })

  it('班委版从 cadreWorkspace 取单班名，而不是 workspaceClass', () => {
    expect(cadreWorkspaceClassName({
      cadreWorkspace: { name: '机械2401班', source: 'real' },
      workspaceClass: '别的班'
    })).toBe('机械2401班')
    expect(cadreWorkspaceClassName(null)).toBe('')
  })

  it('班委版工作区主键取 classId，缺省为空串', () => {
    expect(cadreWorkspaceClassId({
      cadreWorkspace: { classId: 'cls_1', name: '机械2401班' }
    })).toBe('cls_1')
    expect(cadreWorkspaceClassId({ cadreWorkspace: { name: '旧版只有班名' } })).toBe('')
    expect(cadreWorkspaceClassId(null)).toBe('')
  })
})

describe('单班视图状态归一化', () => {
  it('班委端把旧班级视图映射到当前页合法视图', () => {
    expect(normalizeSingleClassViewMode('class', ['level'], 'level', true)).toBe('level')
    expect(normalizeSingleClassViewMode('unknown', ['rounds'], 'rounds', true)).toBe('rounds')
  })

  it('班委端保留合法视图，辅导员端完全不干预', () => {
    expect(normalizeSingleClassViewMode('period', ['period', 'risk'], 'risk', true)).toBe('period')
    expect(normalizeSingleClassViewMode('class', ['level'], 'level', false)).toBe('class')
  })
})

describe('单班能力开关（R8）', () => {
  it('辅导员端构建：多班控件全部开放（本测试文件按默认 counselor 构建运行）', () => {
    const cap = useWorkspaceCapabilities()
    expect(cap.singleClass).toBe(false)
    expect(cap.canPickClass).toBe(true)
    expect(cap.showClassSummary).toBe(true)
    expect(cap.showClassColumns).toBe(true)
    expect(cap.showClassGrouping).toBe(true)
    expect(cap.profilePresentation).toBe('drawer')
    expect(cap.defaultTableDensity).toBe('standard')
    expect(cap.showTableDensitySwitch).toBe(true)
    expect(cap.identityFallback).toBe('未设置姓名')
  })

  it('辅导员端：classScopeOptions 返回 store.classList', () => {
    const storeLike = { classList: ['计算机1班', '计算机2班'] }
    expect(classScopeOptions(storeLike)).toEqual(['计算机1班', '计算机2班'])
  })

  it('useWorkspaceContext 同时带出能力开关（页面只消费能力，不判断产品名）', () => {
    const ctx = useWorkspaceContext()
    expect(typeof ctx.canPickClass).toBe('boolean')
    expect(typeof ctx.singleClass).toBe('boolean')
    expect(typeof ctx.showClassSummary).toBe('boolean')
    expect(typeof ctx.showClassColumns).toBe('boolean')
    expect(typeof ctx.showClassGrouping).toBe('boolean')
    expect(['drawer', 'page']).toContain(ctx.profilePresentation)
    expect(['standard', 'compact']).toContain(ctx.defaultTableDensity)
    expect(typeof ctx.showTableDensitySwitch).toBe('boolean')
    expect(ctx.identityFallback).toBeTruthy()
  })
})
