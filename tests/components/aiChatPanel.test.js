// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

/* ── 依赖替身 ───────────────────────────────────────────────
 * AiChatPanel 拖着一串依赖（会话状态、路由、store、element-plus…）。
 * 替身写成模块，用动态 import 交给 vi.mock —— 工厂不能引用测试文件里的变量。
 * ─────────────────────────────────────────────────────────── */
vi.mock('../../src/renderer/src/utils/ai/chatSession', async () => (await import('./helpers/chatSessionMock.js')))
vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: {}, name: 'home', path: '/', query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), resolve: () => ({ href: '' }) })
}))
// appStore 也走模块替身：settings/students 要能在用例里改（演示模式那条就靠它）
vi.mock('../../src/renderer/src/stores/appStore', async () => (await import('./helpers/appStoreMock.js')))
vi.mock('../../src/renderer/src/features/useFeature', () => ({ useFeature: () => ({ ok: { value: true } }) }))
vi.mock('../../src/renderer/src/features/tierStore', () => ({
  useTierStore: () => ({ tierId: '', tiers: [], currentTier: null, labelOf: () => '' })
}))
// studentRefs **不 mock**：它是纯函数，而 "nameIndex.names 是数组" 是组件依赖的真实契约 ——
// 第一版把它替成一个 { has() } 的假对象，组件读 idx.names.length 直接崩了。
// 名册为空时它会走"没有可点的姓名"那一支，正是规则层回答的常态。
vi.mock('../../src/renderer/src/utils/ai/pageContext', () => ({
  quickAsksFor: () => [], hasPageAsks: () => false,
  DEFAULT_QUICK_ASKS: [], QUICK_ASK_LIMIT: 6
}))
vi.mock('../../src/renderer/src/utils/ai/answerShape', () => ({
  shapeLenses: () => [], bubbleBars: () => [], bubblePoints: () => [], bubbleNote: () => ''
}))
vi.mock('../../src/renderer/src/utils/ai/answerLayout', () => ({
  // ⚠️ splitNumbers 不能返回 []：组件用它切出所有片段，返回空数组会把**整行文字**都抹掉
  // （第一版就是这样，于是气泡里一个字都没有，而断言只看到空节点）。
  // 替身只需做到「不拆数字」，而不是「什么都不返回」。
  splitNumbers: (s) => (s == null || s === '' ? [] : [{ text: String(s), num: false }]),
  cardTitleRedundant: () => false, hasDetail: () => false
}))
vi.mock('../../src/renderer/src/utils/ai/htmlReport', () => ({
  buildHtmlReport: () => '', wantsReport: () => false
}))
vi.mock('../../src/renderer/src/utils/ebridge', () => ({ openReportNative: vi.fn(async () => {}) }))
vi.mock('../../src/renderer/src/utils/version', () => ({ LANDING_URL: 'https://example.invalid/' }))
// element-plus **不整包 mock**：组件与子组件会从这里取 ElIcon / ElButton 等一堆具名导出，
// 只替 ElMessage 会让它们全部变成 undefined（踩过一次：No "ElIcon" export is defined）。
// 真正的 element-plus 已经装着，jsdom 下能跑；用 global.stubs 把它渲染成轻量结构即可。
vi.mock('element-plus/es/components/message/index.mjs', () => ({ ElMessage: Object.assign(vi.fn(), { info: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn() }) }))

import AiChatPanel from '../../src/renderer/src/components/ai/AiChatPanel.vue'
import AgentTracePanel from '../../src/renderer/src/components/ai/AgentTracePanel.vue'
import { messages, resetChatSessionMock } from './helpers/chatSessionMock.js'
import { storeState, resetStoreMock } from './helpers/appStoreMock.js'

/**
 * AiChatPanel 的**接线**回归（第 5 期）。
 *
 * 这个组件太大，先把"能挂起来 + 关键接线对"钉住，不追求把整块模板都覆盖。
 * 第 3 期那块推理过程是重点：它就在这个组件的气泡里，
 * 而"带没带 trace"是**父组件传对了没有**的问题 —— 组件的形状修正不了它。
 */

const MSG = {
  id: 1,
  role: 'assistant',
  content: '计算机1班平均得分率 65%。',
  authority: '计算机1班平均得分率 65%。',
  shown: '计算机1班平均得分率 65%。',
  time: '10:00',
  refs: [],
  cards: [],
  ids: [],
  note: '',
  suggest: []
}

const MOUNT_OPTS = {
  shallow: true,
  global: {
    stubs: {
      'el-button': { template: '<button><slot /></button>' },
      'el-icon': { template: '<i><slot /></i>' },
      'el-input': { template: '<input />' },
      'el-scrollbar': { template: '<div><slot /></div>' }
    }
  }
}

beforeEach(() => { resetChatSessionMock(); resetStoreMock() })

describe('AiChatPanel：推理过程的接线', () => {
  it('消息带 trace → 渲染推理面板，并把那份 trace 原样传下去', async () => {
    const trace = [
      { role: 'action', toolId: 'class.score', args: { className: '计算机1班' }, thought: '先看成绩' },
      { role: 'observation', toolId: 'class.score', text: '参与统计 2 科次', ok: true }
    ]
    messages.value = [{ ...MSG, trace }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    const panels = w.findAllComponents(AgentTracePanel)
    expect(panels.length).toBe(1)
    expect(panels[0].props('trace')).toEqual(trace)
  })

  it('消息没有 trace（规则层答的）→ 不渲染推理面板', async () => {
    messages.value = [{ ...MSG }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.findAllComponents(AgentTracePanel).length).toBe(0)
  })
})

describe('演示模式：气泡里的显示投影（第 6 期）', () => {
  const WITH_TEXT = { ...MSG, shown: '张伟挂科 2 门', authority: '张伟挂科 2 门' }

  it('开关关着：一个字都不动', async () => {
    messages.value = [WITH_TEXT]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.text()).toContain('张伟挂科 2 门')
  })

  it('开关开着：气泡里打码，而 **authority 那份原文不变**（报告与导出各自按需打码）', async () => {
    storeState.settings = { demoMode: true }
    storeState.students = [{ name: '张伟' }]
    const msg = { ...WITH_TEXT }
    messages.value = [msg]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.text()).toContain('张*挂科')
    expect(w.text()).not.toContain('张伟')
    expect(msg.authority).toBe('张伟挂科 2 门')   // 不变式：权威全文只被写一次
  })
})
describe('AiChatPanel：来源徽标（阶段 2 · 参与度透明）', () => {
  const ANSWER = { ...MSG }
  const badgeOf = (extra) => {
    messages.value = [{ ...ANSWER, ...extra }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    return w.find('.ans-label').text()
  }

  it('规则层（没有 engine）：挂「本机规则引擎 · 秒回」', () => {
    expect(badgeOf({})).toContain('本机规则引擎 · 秒回')
  })

  it('Agent：挂「本地模型思考 · 多步工具」', () => {
    expect(badgeOf({ engine: 'agent' })).toContain('本地模型思考 · 多步工具')
  })

  it('模型查询 / 模型规划：仍是原来那两句（没被新分支挤掉）', () => {
    expect(badgeOf({ engine: 'query' })).toContain('模型查询 · 算法核验')
    expect(badgeOf({ engine: 'plan' })).toContain('模型规划 · 算法核验')
  })

  it('四条路**互斥**：一条回答只挂一个来源徽标', () => {
    // 原来的写法是 v-if plan / v-else-if query —— 规则层不设 engine 于是整行不画。
    // 现在补了 agent 与 rule 两支，仍必须只出一支（否则会同时印两句来源，自相矛盾）
    const rule = badgeOf({})
    expect(rule).not.toContain('模型查询')
    expect(rule).not.toContain('模型规划')
    expect(rule).not.toContain('本地模型思考')
    const agent = badgeOf({ engine: 'agent' })
    expect(agent).not.toContain('本机规则引擎')
  })

  it('纠正徽标与来源徽标并存（两件事，各说各的）', () => {
    const text = badgeOf({ engine: 'query', corrected: 2 })
    expect(text).toContain('模型查询 · 算法核验')
    expect(text).toContain('已按档案纠正 2 处')
  })
})
