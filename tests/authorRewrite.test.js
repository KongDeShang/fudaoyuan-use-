import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 模型主笔（2026-11-03 主笔批 B）。
 *
 * 换掉的只有两脚：Agent 桥（tryAgent——真 ReAct 循环在 agentRunner 那族测试里
 * 测）与持久化；触发判定、档位门、对账、未就绪补做、只接管一次——全用真货。
 */

vi.mock('../src/renderer/src/ai/session/modelCalls', () => ({
  tryAgent: vi.fn(async () => globalThis.__agentResult),
  buildModelHistory: () => []
}))

vi.mock('../src/renderer/src/ai/session/runtime', () => ({
  llmState: { value: 'ready' },
  llmTierId: { value: 'strong' },
  messages: { value: [] },
  refreshStatus: vi.fn(async () => {})
}))

vi.mock('../src/renderer/src/ai/session/persistence', () => ({
  persistConversation: vi.fn(() => {})
}))

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__routeStore
}))

import { tryAgent } from '../src/renderer/src/ai/session/modelCalls'
import { llmState, llmTierId, messages } from '../src/renderer/src/ai/session/runtime'
import { authorRewrite, retryPendingAuthor, authorReplaceWorthy } from '../src/renderer/src/ai/session/authorRewrite'

const RULE_TEXT = '计算机1班本学期共有 30 名学生。'
const AGENT_TEXT = '计算机1班这个学期一共有 30 名学生，名单已经可以导出。'

const ruleAnswer = (over = {}) => ({
  id: 'scores', text: RULE_TEXT, refs: [], isEmpty: false, narratable: false, ...over
})
const aMsg = (over = {}) => ({ id: 1, role: 'assistant', shown: RULE_TEXT, authority: RULE_TEXT, ...over })

beforeEach(() => {
  globalThis.__routeStore = { settings: {}, students: [] }
  globalThis.__agentResult = { answer: { text: AGENT_TEXT, refs: [] } }
  llmState.value = 'ready'
  llmTierId.value = 'strong'
  messages.value = []
  tryAgent.mockClear()
})

describe('触发矩阵', () => {
  it('数据查询 + 8B + 开关默认 → 主笔替换正文', async () => {
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, ruleAnswer(), { askText: '计算机1班有多少人', route: 'rule-query' })
    expect(took).toBe(true)
    expect(msg.shown).toBe(AGENT_TEXT)
    expect(msg.originalShown).toBe(RULE_TEXT) // 原文收进「看具体数字」，可切回
    expect(msg.humanPrimary).toBe(true)
  })

  it('非数据查询（固定意图）不主笔', async () => {
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, ruleAnswer({ id: 'answer' }), { askText: '你好', route: 'answer' })
    expect(took).toBe(false)
    expect(tryAgent).not.toHaveBeenCalled()
    expect(msg.shown).toBe(RULE_TEXT)
  })

  it('空答案（暂无数据）不主笔', async () => {
    const msg = aMsg()
    const took = await authorRewrite(msg, ruleAnswer({ isEmpty: true }), { askText: 'x', route: 'rule-query' })
    expect(took).toBe(false)
    expect(tryAgent).not.toHaveBeenCalled()
  })

  it('同一条消息只主笔一次（重复调用直接让过）', async () => {
    const msg = aMsg()
    messages.value = [msg]
    await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    tryAgent.mockClear()
    const again = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(again).toBe(false)
    expect(tryAgent).not.toHaveBeenCalled()
  })
})

describe('档位门与开关', () => {
  it('4B 默认不自动主笔（8B/智能档才自动）', async () => {
    llmTierId.value = 'plus'
    const msg = aMsg()
    const took = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(took).toBe(false)
    expect(tryAgent).not.toHaveBeenCalled()
  })

  it('用户显式开启后 4B 也主笔', async () => {
    llmTierId.value = 'plus'
    globalThis.__routeStore.settings.aiDeepAnswer = true
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(took).toBe(true)
    expect(msg.shown).toBe(AGENT_TEXT)
  })

  it('开关关闭 → 完全不主笔', async () => {
    globalThis.__routeStore.settings.aiDeepAnswer = false
    const msg = aMsg()
    const took = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(took).toBe(false)
    expect(tryAgent).not.toHaveBeenCalled()
  })
})

describe('对账与兜底', () => {
  it('模型答案改了数字 → 对账不过，正文保持规则答案（失败不提示）', async () => {
    globalThis.__agentResult = { answer: { text: '计算机1班这个学期一共有 45 名学生。', refs: [] } }
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(took).toBe(false)
    expect(msg.shown).toBe(RULE_TEXT)
    expect(msg.humanPrimary).toBeUndefined()
  })

  it('Agent 没产出可用答案 → 不替换', async () => {
    globalThis.__agentResult = null
    const msg = aMsg()
    const took = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(took).toBe(false)
    expect(msg.shown).toBe(RULE_TEXT)
  })
})

describe('未就绪补做', () => {
  it('模型未就绪 → 记待补；就绪后补跑并替换', async () => {
    llmState.value = 'idle'
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(took).toBe(false)
    expect(msg.shown).toBe(RULE_TEXT)

    llmState.value = 'ready'
    await retryPendingAuthor()
    expect(msg.shown).toBe(AGENT_TEXT)
    expect(msg.humanPrimary).toBe(true)

    // 补跑后待补队列清空，不重复替换
    tryAgent.mockClear()
    await retryPendingAuthor()
    expect(tryAgent).not.toHaveBeenCalled()
  })
})

describe('对账权威 = 规则答案 ∪ 工具观察（深度测试定的口径）', () => {
  it('派生数字（观察里有、规则答案没写）放行——它不是编造', async () => {
    globalThis.__agentResult = {
      answer: { text: '计算机1班共 2 科次成绩，其中 1 科次不及格，平均得分率 65.3%。', refs: [] },
      trace: [{ role: 'observation', text: '共 2 条成绩，不及格 1 条，平均得分率 65.3%' }]
    }
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(took).toBe(true) // 1 与 65.3 都在观察里，合法派生
    expect(msg.shown).toContain('1 科次不及格')
  })

  it('两边都没有的数字才是编造——照拦（宽松策略会被这个用例逮住）', async () => {
    globalThis.__agentResult = {
      answer: { text: '计算机1班共 45 名学生参加了统计。', refs: [] },
      trace: [{ role: 'observation', text: '共 2 条成绩' }]
    }
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, ruleAnswer(), { askText: 'q', route: 'rule-query' })
    expect(took).toBe(false) // 45 不在规则答案也不在观察
    expect(msg.shown).toBe(RULE_TEXT)
  })

  it('放弃话术（没有该功能）不替换规则答案', async () => {
    globalThis.__agentResult = {
      answer: { text: '当前工具中没有直接查询心理危机状态的功能。', refs: [] },
      trace: []
    }
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, ruleAnswer(), { askText: '谁有心理危机', route: 'rule-query' })
    expect(took).toBe(false)
    expect(msg.shown).toBe(RULE_TEXT) // 规则答案里张伟的记录保住了
  })
})

describe('信息量对照（authorReplaceWorthy）', () => {
  it('偷工减料：规则 5 个数字只报 1 个 → 不值得替换', async () => {
    globalThis.__agentResult = { answer: { text: '待办任务有1项。', refs: [] }, trace: [] }
    const todoText = '工作任务共 3 项，待办 1 项，进行中 1 项，已完成 1 项，已逾期 1 项，其中高优先级 1 项'
    const todoAnswer = ruleAnswer({ text: todoText })
    const msg = aMsg()
    messages.value = [msg]
    const took = await authorRewrite(msg, todoAnswer, { askText: '有多少待办', route: 'rule-query' })
    expect(took).toBe(false)
    expect(msg.shown).toBe(RULE_TEXT) // 信息量缩水（长度 8/42 与值覆盖双卡），不替换
  })
  it('覆盖率过半（含派生数字）→ 放行', () => {
    expect(authorReplaceWorthy(
      '计算机1班共 2 科次成绩，其中 1 科次不及格，平均得分率 65.3%。',
      '2 条成绩 平均得分率 65.3% 及格率 50%'
    )).toBe(true) // 65.3 命中；2 命中；1 为派生 —— 覆盖 2/3
  })
  it('规则答案无数字时不设卡（交给对账）', () => {
    expect(authorReplaceWorthy('这个班学生整体状态平稳。', '暂无异常')).toBe(true)
  })
})
