// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

/* ── 依赖替身：只替真正的边界（store / 档位开关 / 弹窗） ── */
vi.mock('../../src/renderer/src/features/useFeature', async () => (await import('./helpers/featureMock.js')))

const daysAgo = (n) => {
  const d = new Date(Date.now() - n * 24 * 60 * 60 * 1000)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => ({
    students: [{ id: 's1', name: '张伟', class: '计算机1班', gender: '男', status: '在读' }],
    scores: [], zongce: [], psych: [], talks: [], honor: [], warnhelp: [],
    discipline: [], safety: [], graduate: [], tasks: [], alerts: [],
    courses: [], timetable: [], settings: {},
    // 触发 psych-l1（一级心理关注）+ attendance-absent（连续缺勤 3 次）
    focus: [{ id: 'f1', studentId: 's1', studentName: '张伟', level: 'L1', category: '心理' }],
    attendance: [
      { id: 'a1', studentId: 's1', type: '缺勤', startDate: daysAgo(1), endDate: daysAgo(1) },
      { id: 'a2', studentId: 's1', type: '缺勤', startDate: daysAgo(2), endDate: daysAgo(2) },
      { id: 'a3', studentId: 's1', type: '缺勤', startDate: daysAgo(3), endDate: daysAgo(3) }
    ],
    studentByName: (n) => (n === '张伟' ? { id: 's1', name: '张伟', class: '计算机1班' } : null),
    markDirty: vi.fn(),
    addLog: vi.fn()
  })
}))

vi.mock('element-plus', async (orig) => {
  const real = await orig()
  return {
    ...real,
    ElMessage: Object.assign(vi.fn(), { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() }),
    ElMessageBox: { confirm: vi.fn(async () => 'confirm'), alert: vi.fn(async () => {}) }
  }
})

import StudentProfileDrawer from '../../src/renderer/src/components/student/StudentProfileDrawer.vue'
import { setFeature } from './helpers/featureMock.js'

const MOUNT = {
  props: { modelValue: true, studentId: 's1' },
  global: {
    stubs: {
      'el-drawer': { inheritAttrs: false, template: '<section class="drawer-stub"><slot /></section>' },
      'el-tabs': { inheritAttrs: false, props: ['modelValue'], template: '<nav class="tabs-stub" :data-model="modelValue"><slot /></nav>' },
      'el-tab-pane': { inheritAttrs: false, props: ['label', 'name'], template: '<article class="pane-stub" :data-label="label"><slot /></article>' },
      'el-button': { inheritAttrs: false, template: '<button><slot /></button>' },
      'el-icon': { inheritAttrs: false, template: '<i><slot /></i>' },
      'el-tag': { inheritAttrs: false, template: '<span><slot /></span>' },
      'el-tooltip': { inheritAttrs: false, template: '<div><slot /></div>' }
    }
  }
}

beforeEach(() => setFeature('student.profile', true))

/**
 * P3-1 · T3.2：档案抽屉画像页的「风险」段融合预警强度与规则命中。
 * 预警强度 0–100 只作排序，不称「风险等级」；命中列表最多 3 条、why 可折叠。
 */
describe('档案抽屉：预警强度与规则命中（P3-1 T3.2）', () => {
  it('有命中时展示预警强度与规则命中列表', async () => {
    const w = mount(StudentProfileDrawer, MOUNT)
    await w.vm.$nextTick()

    const strength = w.find('.pf-strength')
    expect(strength.exists()).toBe(true)
    // psych-l1(35) + no-talk-l1(20) + attendance-absent(25) = 80；
    // 全班只有 1 人命中，样本 <5 不显示名次
    expect(strength.text()).toContain('80 / 100')
    expect(strength.text()).not.toContain('全班第')

    const hits = w.findAll('.pf-rule-hit')
    expect(hits.length).toBe(3)
    expect(w.text()).toContain('一级心理关注')
    expect(w.text()).toContain('连续缺勤')
  })
})
