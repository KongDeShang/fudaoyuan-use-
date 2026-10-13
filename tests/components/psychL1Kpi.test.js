// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from './helpers/mountView.js'

/**
 * 审计 M19：「L1 心理关注」KPI 原先**恒为 0**。
 *
 * 它读的是 `s.focusLevel` / `s.attention` / `s.focusCategory` / `s.category` ——
 * 学生档案上根本没有这些键（`normalize/student.js` 的已知键表里没有，未知键一律进
 * `customFields`），所以条件永远为假。这个缺陷最难发现的地方在于**它的表现完全合理**：
 * "0 人"读起来就是"当前没有需要重点关注的"，没人会去核对。
 *
 * 真实来源是关注名单 `store.focus`（`alertRules.js` 的 focusLevel/focusCategory、
 * `riskRadar.js` 的评分都从那里取）。这里真的挂载页面、真的读那个 KPI 的数字。
 */

const state = makeStoreState({
  students: [
    { id: 's1', name: '张伟', class: '计算机1班', gender: '男', status: '在读' },
    { id: 's2', name: '李娜', class: '计算机1班', gender: '女', status: '在读' },
    { id: 's3', name: '王强', class: '计算机1班', gender: '男', status: '在读' }
  ],
  focus: [
    { id: 'f1', studentId: 's1', studentName: '张伟', level: 'L1', category: '心理' },
    { id: 'f2', studentId: 's2', studentName: '李娜', level: 'L1', category: '心理危机' },
    { id: 'f3', studentId: 's3', studentName: '王强', level: 'L2', category: '心理' },   // 不是 L1
    { id: 'f4', studentId: 's1', studentName: '张伟', level: 'L1', category: '学业' }    // 不是心理
  ]
})
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const Psych = (await import('../../src/renderer/src/views/Psych.vue')).default

/** 分析面板里某个 KPI 的数字（DataPanel 用 v-show，折叠时也在 DOM 里） */
function kpiValue (w, label) {
  const kpi = w.findAll('.dp-kpi').find(k => k.text().includes(label))
  return kpi ? kpi.find('.dp-kpi__value').text() : null
}

describe('心理页：「L1 心理关注」KPI 读的是关注名单（审计 M19）', () => {
  it('L1 + 心理类别的人数算得出来（原先恒为 0）', async () => {
    const w = mount(Psych, { global: appGlobal() })
    await w.vm.$nextTick()
    // 张伟(L1 心理) + 李娜(L1 心理危机) = 2；王强是 L2、张伟那条是学业类
    expect(kpiValue(w, 'L1 心理关注')).toBe('2')
  })

  it('同一人多条 L1 心理记录只算 1 人（KPI 是"人数"不是"条数"）', async () => {
    state.focus = [
      ...state.focus,
      { id: 'f5', studentId: 's2', studentName: '李娜', level: 'L1', category: 'psych' }
    ]
    const w = mount(Psych, { global: appGlobal() })
    await w.vm.$nextTick()
    expect(kpiValue(w, 'L1 心理关注')).toBe('2')
  })

  it('名单里没有对应学生时不计（关注记录指向已删除的学生不该让人数虚高）', async () => {
    state.focus = [
      { id: 'f9', studentId: 'gone', studentName: '查无此人', level: 'L1', category: '心理' }
    ]
    const w = mount(Psych, { global: appGlobal() })
    await w.vm.$nextTick()
    expect(kpiValue(w, 'L1 心理关注')).toBe('0')
  })

  it('英文旧值 psych 也算心理类（与 riskRadar 共用同一份类别名单）', async () => {
    state.focus = [{ id: 'f8', studentId: 's3', studentName: '王强', level: 'L1', category: 'psych' }]
    const w = mount(Psych, { global: appGlobal() })
    await w.vm.$nextTick()
    expect(kpiValue(w, 'L1 心理关注')).toBe('1')
  })
})
