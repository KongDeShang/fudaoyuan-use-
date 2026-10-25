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
import { messages, inputText, resetChatSessionMock } from './helpers/chatSessionMock.js'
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
      // 多轮消息渲染已抽到 AiMessageList，证据面板又抽到 AiEvidencePanel：
      // shallow 默认会把它们也替掉，气泡里的断言（证据展开/写卡/失败块）
      // 都在那两层组件里，必须放行。
      'AiMessageList': false,
      'AiEvidencePanel': false,
      'el-button': { template: '<button><slot /></button>' },
      'el-icon': { template: '<i><slot /></i>' },
      'el-input': { template: '<input />' },
      'el-scrollbar': { template: '<div><slot /></div>' }
    }
  }
}

beforeEach(() => { resetChatSessionMock(); resetStoreMock() })

describe('AiChatPanel：推理过程的接线', () => {
  it('消息带 trace → 默认只显示小三角，点击后展开证据', async () => {
    const trace = [
      { role: 'action', toolId: 'class.score', args: { className: '计算机1班' }, thought: '先看成绩' },
      { role: 'observation', toolId: 'class.score', text: '参与统计 2 科次', ok: true }
    ]
    messages.value = [{ ...MSG, trace }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    const trigger = w.find('.ans-disclosure')
    expect(trigger.exists()).toBe(true)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(trigger.attributes('aria-label')).toBe('展开证据与过程')
    expect(w.find('.ans-evidence').exists()).toBe(false)
    await trigger.trigger('click')
    expect(w.find('.ans-evidence').exists()).toBe(true)
    expect(w.find('.ans-disclosure').attributes('aria-expanded')).toBe('true')
  })

  it('消息没有 trace（规则层答的）→ 不渲染过程入口', async () => {
    messages.value = [{ ...MSG }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.find('.ans-disclosure').exists()).toBe(false)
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

describe('AiChatPanel：不再有来源徽标（"像人一样说话"专项）', () => {
  const ANSWER = { ...MSG }
  const mountWith = (extra) => {
    messages.value = [{ ...ANSWER, ...extra }]
    return mount(AiChatPanel, MOUNT_OPTS)
  }

  it('规则层回答：任何来源徽标都不出现', () => {
    const w = mountWith({})
    expect(w.find('.ans-label').exists()).toBe(false)
    for (const word of ['本机规则引擎', '模型查询', '模型规划', '本地模型思考', '算法核验']) {
      expect(w.text(), word).not.toContain(word)
    }
  })

  it('模型的三条路（查询/规划/Agent）也一样不标 —— 那是工程语言', () => {
    for (const engine of ['query', 'plan', 'agent']) {
      const w = mountWith({ engine })
      expect(w.find('.ans-badge').exists(), engine).toBe(false)
      expect(w.text(), engine).not.toContain('算法核验')
    }
  })

  it('唯一保留的徽标：数据被档案纠正过 N 处（用户必须知道的事）', () => {
    const w = mountWith({ engine: 'query', corrected: 2 })
    expect(w.find('.ans-bubble__meta').text()).toContain('已按档案纠正 2 处')
  })

  it('没有可说的就不画那一行（空 div 会吃掉 4px 间距）', () => {
    expect(mountWith({ corrected: 0 }).find('.ans-badge--fixed').exists()).toBe(false)
  })
})

describe('AiChatPanel：空回答的“改一下问题”', () => {
  it('把原问题预填回输入框，而不是原样重发', async () => {
    messages.value = [{
      ...MSG,
      question: '学生挂科后怎么谈',
      failure: {
        code: 'CASUAL_EMPTY',
        title: '这次没答好',
        detail: '在输入框里改一改，再发送。',
        actionLabel: '改一下问题',
        retryable: false,
        draft: true
      }
    }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    const btn = w.findAll('button').find(b => b.text().includes('改一下问题'))
    expect(btn).toBeTruthy()
    await btn.trigger('click')
    expect(inputText.value).toBe('学生挂科后怎么谈')
    expect(w.text()).toContain('在输入框里改一改')
    // draft 分支不重复印标题；标题只在普通失败里出现。
    expect(w.text()).not.toContain('这次没答好')
  })
})

describe('AiChatPanel：输入区与状态闭环', () => {
  it('输入区只保留一个圆角输入框，不再显示范围文字', async () => {
    messages.value = [{ ...MSG }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.find('.chat-input .chat-composer').exists()).toBe(true)
    expect(w.find('.chat-input .chat-context').exists()).toBe(false)
  })

  it('失败或部分结果不再叠加下一步建议和档位块', async () => {
    messages.value = [{
      ...MSG,
      partial: true,
      tierGap: true,
      suggest: [{ label: '看本周待办', text: '本周待办' }],
      failure: {
        code: 'TIMEOUT',
        title: '这次等得有点久',
        detail: '模型分析先停下了；已经查到的数据还可以用。',
        actionLabel: '再试一次',
        retryable: true
      }
    }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.find('.ans-next').exists()).toBe(false)
    expect(w.find('.ans-tier-hint').exists()).toBe(false)
    expect(w.text()).not.toContain('这次等得有点久')
    expect(w.text()).not.toContain('模型分析先停下了')
    expect(w.find('.ans-retry-icon[aria-label="再试一次"]').exists()).toBe(true)
  })

  it('不可重试的失败不再印“下一步：换个问法”', async () => {
    messages.value = [{
      ...MSG,
      failure: {
        code: 'UNPARSED',
        title: '这句我没接稳',
        detail: '你可以直接问「计算机1班这周谁没来」这类问题。',
        actionLabel: '换个问法',
        retryable: false
      }
    }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.text()).not.toContain('下一步')
    expect(w.text()).not.toContain('换个问法')
    expect(w.text()).toContain('这句我没接稳')
  })
})

describe('人话占主位（档位 ≥3B 且这段过了核对）', () => {
  const HUMAN = { ...MSG, shown: '这个月两个人有考勤，平均 50%。丁一一次都没来。',
    authority: '本月有考勤记录的学生 2 名，平均出勤率 50%',
    content: '这个月两个人有考勤，平均 50%。丁一一次都没来。',
    narration: 'done',
    originalShown: '本月有考勤记录的学生 2 名，平均出勤率 50%',
    humanPrimary: true }

  it('正文是人话，原结论收进「看具体数字」', async () => {
    messages.value = [HUMAN]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.find('.ans-block--authority').text()).toContain('丁一一次都没来')
    const det = w.find('.ans-original')
    expect(det.exists()).toBe(true)
    expect(det.find('summary').text()).toContain('看具体数字')
    expect(det.text()).toContain('平均出勤率 50%')
  })

  it('已经上了主位的那段，不再在下面重复一遍', async () => {
    messages.value = [HUMAN]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.find('.ans-block--narration').exists()).toBe(false)
  })

  it('没上主位时不另起一块模型改写：只显示权威结论', async () => {
    messages.value = [{ ...HUMAN, humanPrimary: false, originalShown: undefined, shown: HUMAN.authority }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.find('.ans-original').exists()).toBe(false)
    expect(w.find('.ans-block--authority').text()).toContain('平均出勤率 50%')
    expect(w.find('.ans-block--narration').exists()).toBe(false)
  })
})

describe('过程统一进证据与过程', () => {
  it('有 trace 时：不再出现深度思考折叠块，只留证据与过程入口', async () => {
    messages.value = [{ ...MSG, trace: [{ kind: 'action', toolId: 'attendance.context', label: '查了本月的考勤记录' }] }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()
    expect(w.find('details.ans-think').exists()).toBe(false)
    const trigger = w.find('.ans-disclosure')
    expect(trigger.exists()).toBe(true)
    expect(trigger.attributes('aria-label')).toBe('展开证据与过程')
  })
})

describe('回答工具极简：只在气泡右下角留复制图标', () => {
  it('复制图标在气泡内、无可见文字；快捷问法与回答反馈都不再渲染', async () => {
    messages.value = [{ ...MSG }]
    const w = mount(AiChatPanel, MOUNT_OPTS)
    await w.vm.$nextTick()

    const copy = w.find('.chat-msg__bubble .ans-actions .ans-actions__btn[aria-label="复制"]')
    expect(copy.exists()).toBe(true)
    expect(copy.attributes('aria-label')).toBe('复制')
    expect(copy.attributes('title')).toBe('复制')
    expect(copy.text()).toBe('')

    expect(w.find('.chat-quick').exists()).toBe(false)
    expect(w.text()).not.toContain('试试：')
    expect(w.find('.ans-feedback').exists()).toBe(false)
    expect(w.text()).not.toContain('这条回答')
    expect(w.text()).not.toContain('答得不对')
  })
})
