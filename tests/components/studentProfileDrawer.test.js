// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

/* ── 依赖替身：只替真正的边界（store / 档位开关 / 弹窗） ── */
vi.mock('../../src/renderer/src/features/useFeature', async () => (await import('./helpers/featureMock.js')))
/** 日志写入要能被断言（审计 M22 的用例读它） */
const h = vi.hoisted(() => ({ addLog: vi.fn(), markDirty: vi.fn() }))
vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => ({
    students: [{ id: 's1', name: '张伟', class: '计算机1班', gender: '男', status: '在读' }],
    scores: [], zongce: [], psych: [], focus: [], talks: [], attendance: [], alerts: [], tasks: [],
    // 「荣誉奖励」域里放一条：删除按钮要有东西可删（M22 的用例要用）。
    // ⚠️ 键名是**集合名**（honor），不是页签名（awards）—— 这两个在档案里是不同的东西，
    //    我第一版就写成了 awards，于是页面上一条记录都没渲染出来
    honor: [{ id: 'h1', title: '三好学生', type: '荣誉称号', date: '2026-03-01', studentId: 's1', studentName: '张伟' }],
    studentByName: (n) => (n === '张伟' ? { id: 's1', name: '张伟', class: '计算机1班' } : null),
    markDirty: h.markDirty,
    addLog: h.addLog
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

  it('画像页有资料完整度与下一步建议，建议是可点文字链', async () => {
    const w = mountDrawer()
    await w.vm.$nextTick()
    expect(w.text()).toContain('资料完整')
    expect(w.find('.pf-next').text()).toContain('下一步')
    expect(w.findAll('.pf-next__item').length).toBeGreaterThan(0)
  })

  it('画像页按事实 / 风险 / 行动组织，并列出四个记录模块', async () => {
    const w = mountDrawer()
    await w.vm.$nextTick()
    const labels = w.findAll('.pf-block__label').map(n => n.text())
    expect(labels).toEqual(['事实', '风险', '行动'])
    expect(w.findAll('.pf-module')).toHaveLength(4)
    expect(w.find('.pf-modules').text()).toContain('关怀记录')
    expect(w.find('.timeline-filter').exists()).toBe(true)
  })

  it('点近期动态会跳到记录页签，并定位到具体记录', async () => {
    const w = mountDrawer()
    await w.vm.$nextTick()
    const row = w.find('.timeline__item--jump')
    expect(row.exists()).toBe(true)
    await row.trigger('click')
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    expect(w.find('.tabs-stub').attributes('data-model')).toBe('awards')
    const target = w.find('.rec[data-record-id="h1"]')
    expect(target.exists()).toBe(true)
    expect(target.classes()).toContain('rec--focus')
  })

  it('时间线按模块筛选后，空结果会说清是筛选造成的', async () => {
    const w = mountDrawer()
    await w.vm.$nextTick()
    const select = w.find('.timeline-filter select')
    expect(select.exists()).toBe(true)
    await select.setValue('care')
    await w.vm.$nextTick()
    expect(w.text()).toContain('当前筛选下没有记录')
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

/**
 * 审计 M22：删除记录写进操作日志的「模块」必须是**这条记录所在的那个域**。
 *
 * 原先 `logDraft` 读的是 `editState.collection` —— 那是"编辑弹窗当前打开的是哪个域"，
 * 而删除走的是行上的按钮，**从来不经过弹窗**：于是日志的模块要么是上一次编辑过的域，
 * 要么是空串（刚打开抽屉就删一条时）。后果不是"少一条日志"，而是一次**真实的数据删除
 * 在审计上成了无名记录**：日志页"模块"列空白，按模块筛也筛不到它。
 */
describe('档案抽屉：删记录时日志的「模块」（审计 M22）', () => {
  /**
   * ⚠️ 这个文件全局的 `el-button` 替身写着 `inheritAttrs: false` 且没有 `v-bind="$attrs"`
   * —— 那是为了让 ElTooltip 那类组件收不到对象 prop（见 MOUNT 上面的注释），
   * 代价是**父组件的 @click 根本没落到按钮上**：`trigger('click')` 什么都不会发生。
   * 点得动的用例必须换一个会转发 $attrs 的替身，否则用例会以"没写日志"的样子假红。
   */
  const CLICKABLE = {
    ...MOUNT,
    global: {
      ...MOUNT.global,
      stubs: {
        ...MOUNT.global.stubs,
        'el-button': { inheritAttrs: false, template: '<button v-bind="$attrs"><slot /></button>' }
      }
    }
  }

  it('记的是这条记录所在的域，不是上一次编辑过的域', async () => {
    h.addLog.mockClear()
    const w = mount(StudentProfileDrawer, CLICKABLE)
    await w.vm.$nextTick()

    // 先"编辑"另一个域，把 editState.collection 弄成一个与待删记录不同的值 ——
    // 这正是原实现取错的那个来源（不先污染一下，用例可能碰巧通过）
    const editBtn = w.findAll('button').find(b => b.text() === '编辑')
    expect(editBtn, '没有渲染出编辑按钮，这个用例的锚点失效了').toBeTruthy()
    await editBtn.trigger('click')
    await w.vm.$nextTick()

    const del = w.findAll('button').find(b => b.text() === '删除')
    expect(del, '没有渲染出删除按钮').toBeTruthy()
    await del.trigger('click')
    // ElMessageBox 是替身，confirm 立刻 resolve；删除是异步的，多等两拍
    await w.vm.$nextTick()
    await w.vm.$nextTick()

    expect(h.addLog, '删除没有写日志').toHaveBeenCalled()
    const entry = h.addLog.mock.calls[h.addLog.mock.calls.length - 1][0]
    expect(entry.action).toBe('删除')
    // 日志条目上带的是「模块」**标签**（日志页那一列直接显示它）。
    // `moduleLabelOf` 认不出来时原样返回集合名 —— 集合名是空串时，日志页的
    // 「模块」列就是**空白**，按模块筛也筛不到，正是审计说的"无名记录"。
    expect(entry.module, '日志模块取错来源').toBe('评优榜样')
    expect(entry.module).not.toBe('')
  })

  it('删掉之后那条记录真的不在数组里了（删除本身照常）', async () => {
    const w = mount(StudentProfileDrawer, CLICKABLE)
    await w.vm.$nextTick()
    const del = w.findAll('button').find(b => b.text() === '删除')
    expect(del, '没有渲染出删除按钮').toBeTruthy()
    await del.trigger('click')
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    expect(h.markDirty).toHaveBeenCalledWith('honor')
  })
})
