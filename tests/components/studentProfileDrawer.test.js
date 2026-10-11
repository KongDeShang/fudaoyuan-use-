// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

/* ── 依赖替身：只替真正的边界（store / 档位开关 / 弹窗） ── */
vi.mock('../../src/renderer/src/features/useFeature', async () => (await import('./helpers/featureMock.js')))
vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => ({
    students: [{ id: 's1', name: '张伟', class: '计算机1班', gender: '男', status: '在读' }],
    scores: [], psych: [], focus: [], talks: [], attendance: [], alerts: [], tasks: [],
    studentByName: (n) => (n === '张伟' ? { id: 's1', name: '张伟', class: '计算机1班' } : null),
    markDirty: vi.fn()
  })
}))
// element-plus 用 importOriginal：只替两个弹窗 API，其余具名导出照旧（踩过：整包替会报 No ElIcon）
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

/**
 * 档案抽屉的档位门控（评审 0.8 的回归）。
 *
 * 门控这件事**错了不会报错**：低档位下页签还在，用户点进去看到一片空白；
 * 或者抽屉一打开就停在"画像"这个不存在的页签上 —— 比直接少个功能更像坏了。
 * 所以两条都要钉：页签不画、默认页落在**概览**。
 */

const MOUNT = {
  props: { modelValue: true, studentId: 's1' },
  global: {
    stubs: {
      // ⚠️ 每条都要 inheritAttrs: false。
      //    组件是用 unplugin-vue-components 自动引入的，所以 <el-tooltip> 在测试里解析到的是
      //    **真的 ElTooltip** —— 而 shallow 的替身会把未声明的 props 落到自己的根元素上，
      //    ElTooltip 的 popper-options / fallback-placements / trigger-keys 全是**对象默认值**，
      //    于是 jsdom 在 setAttribute 上抛「Cannot convert object to primitive value」。
      //    这是我自己踩的第三个坑，前两个见 aiChatPanel.test.js 的注释。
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


const mountDrawer = () => mount(StudentProfileDrawer, MOUNT)

beforeEach(() => setFeature('student.profile', true))

describe('档案抽屉：student.profile 档位门控', () => {
  it('够档位：画「画像」页签，默认就落在画像页上', async () => {
    const w = mountDrawer()
    await w.vm.$nextTick()
    const panes = w.findAll('.pane-stub').map(p => p.attributes('data-label'))
    expect(panes).toContain('画像')
    expect(w.find('.tabs-stub').attributes('data-model')).toBe('profile')
  })

  it('不够档位：**页签本身不画**', async () => {
    setFeature('student.profile', false)
    const w = mountDrawer()
    await w.vm.$nextTick()
    const panes = w.findAll('.pane-stub').map(p => p.attributes('data-label'))
    expect(panes).not.toContain('画像')
    expect(panes.length).toBeGreaterThan(0)   // 其它页签还在（不是整个抽屉坏了）
  })

  it('不够档位：默认页**落到概览**（不能停在一个不存在的页签上）', async () => {
    setFeature('student.profile', false)
    const w = mountDrawer()
    await w.vm.$nextTick()
    expect(w.find('.tabs-stub').attributes('data-model')).toBe('overview')
  })
})
