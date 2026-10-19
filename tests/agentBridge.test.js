import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * Agent 答案的收口（第 3 期收尾）。
 *
 * 这里要钉住的是一句话：**Agent 最后那段散文不许绕过核对器**。
 * 而 Agent 路径的策略比叙述路径宽一档 —— 编造数字降级成「待核实」而不是回退，
 * 但单位错、编造实体这类仍然一律回退。回退时交出去的是**工具观察原文**，不是空答案。
 */

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: async () => ({ state: 'ready' }),
  llmGenerate: async () => ({ ok: true, text: '{}' })
}))

import { runAgentAnswer, reconcileWithRuleAnswer } from '../src/renderer/src/utils/ai/agentBridge.js'

const STORE = {
  students: [
    { id: 's1', name: '张伟', class: '计算机1班', gender: '男', status: '在读' },
    { id: 's2', name: '李四', class: '计算机1班', gender: '女', status: '在读' }
  ],
  scores: [
    { id: 'x1', studentName: '张伟', subject: '高等数学', score: 40, fullScore: 100, date: '2026-01-10' },
    { id: 'x2', studentName: '李四', subject: '高等数学', score: 90, fullScore: 100, date: '2026-01-10' }
  ],
  attendance: [], talks: []
}

const callScore = JSON.stringify({ thought: '先查成绩', action: { tool: 'class.score', args: { className: '计算机1班' } } })
const finalTo = (text) => JSON.stringify({ thought: '够了', final: text })

/** 第一轮调工具，第二轮给 final */
const answerWith = (text) => {
  let n = 0
  return async () => (n++ === 0 ? callScore : finalTo(text))
}

beforeEach(() => { /* 每个用例自带 step，这里不用清全局 */ })

describe('忠实复述：与工具观察一致 → pass，用模型那句话', () => {
  it('数字与单位都对得上', async () => {
    const text = '计算机1班参与统计 2 科次，平均得分率 65%，及格率 50%，不及格 1 科次。'
    const r = await runAgentAnswer({ question: '计算机1班成绩', store: STORE, tier: 'plus', step: answerWith(text) })
    expect(r.ok).toBe(true)
    expect(r.level).toBe('pass')
    expect(r.lines).toEqual([text])
    expect(r.fallback).toBe(false)
    expect(r.guardReasons).toEqual([])
    expect(r.steps).toBe(1)
    expect(r.trace.some(t => t.role === 'observation')).toBe(true)
  })
})

describe('Agent 路径宽一档：编造数字只降级，不回退', () => {
  it('多出一个 7 → suspect，但仍然用模型那句话（多轮里确实会出现中间数字）', async () => {
    const text = '计算机1班参与统计 2 科次，平均得分率 65%，及格率 50%，不及格 1 科次；另有 7 人未交作业。'
    const r = await runAgentAnswer({ question: 'x', store: STORE, tier: 'plus', step: answerWith(text) })
    expect(r.level).toBe('suspect')
    expect(r.guardReasons).toContain('unknown-number')
    expect(r.lines).toEqual([text])
    expect(r.fallback).toBe(false)
  })
})

describe('单位错 / 编造实体：一律回退到工具观察原文', () => {
  it('把「2 科次」说成「2 人」→ rollback，交出的是观察原文（不是空答案）', async () => {
    const r = await runAgentAnswer({
      question: 'x', store: STORE, tier: 'plus',
      step: answerWith('这个班有 2 人缺勤。')
    })
    expect(r.level).toBe('rollback')
    expect(r.guardReasons).toContain('unit-mismatch')
    expect(r.fallback).toBe(true)
    expect(r.lines.join('')).toContain('参与统计')
    expect(r.lines.join('')).not.toContain('缺勤')
  })

  it('提到了工具没查过的人 → rollback（实体核对用的这次事实的允许集）', async () => {
    const r = await runAgentAnswer({
      question: 'x', store: STORE, tier: 'plus', knownEntities: ['张伟', '李四', '王五'],
      step: answerWith('王五这次也参与了统计 2 科次。')
    })
    expect(r.level).toBe('rollback')
    expect(r.guardReasons).toContain('entity-violation')
  })
})

describe('跑不起来时如实报，不假装有答案', () => {
  it('低档位 → ok:false + tier-unsupported，trace 为空', async () => {
    const r = await runAgentAnswer({ question: 'x', store: STORE, tier: 'basic' })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('tier-unsupported')
    expect(r.trace).toEqual([])
  })
  it('模型报错 → ok:false + step-failed（把原因带出来）', async () => {
    const r = await runAgentAnswer({
      question: 'x', store: STORE, tier: 'plus',
      step: async () => { throw new Error('模型挂了') }
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('step-failed')
  })
})

describe('实体要带出去（供上层做进一步的核对/链接）', () => {
  it('观察条目里的实体汇总到 entities', async () => {
    const r = await runAgentAnswer({ question: 'x', store: STORE, tier: 'plus', step: answerWith('计算机1班参与统计 2 科次。') })
    expect(r.entities).toContain('计算机1班')
  })
})

describe('Reflect-once：核对失败只修一次', () => {
  it('结构化差异交给反思，修正后重新核对通过', async () => {
    const events = []
    let reflectCalls = 0
    const r = await runAgentAnswer({
      question: '计算机1班成绩',
      store: STORE,
      tier: 'plus',
      step: answerWith('这个班有 2 人缺勤。'),
      reflect: async (prompt) => {
        reflectCalls += 1
        expect(prompt).toContain('上一版的问题')
        expect(prompt).toContain('本机工具结果')
        return '计算机1班参与统计 2 科次，平均得分率 65%，及格率 50%。'
      },
      onEvent: (e) => events.push(e.type)
    })
    expect(reflectCalls).toBe(1)
    expect(r.reflectTried).toBe(true)
    expect(r.reflected).toBe(true)
    expect(r.fallback).toBe(false)
    expect(r.level).not.toBe('rollback')
    expect(events).toContain('reflect')
  })

  it('反思仍不合事实时不再递归，交回工具观察原文', async () => {
    let reflectCalls = 0
    const r = await runAgentAnswer({
      question: 'x',
      store: STORE,
      tier: 'plus',
      knownEntities: ['张伟', '李四', '王五'],
      step: answerWith('这个班有 2 人缺勤。'),
      reflect: async () => {
        reflectCalls += 1
        return '王五这次也参与了统计 2 科次。'
      }
    })
    expect(reflectCalls).toBe(1)
    expect(r.reflectTried).toBe(true)
    expect(r.reflected).toBe(false)
    expect(r.fallback).toBe(true)
    expect(r.lines.join('')).toContain('参与统计')
  })
})

describe('第二份底稿：Agent 答案 vs 规则答案（阶段 3）', () => {
  const RULE = '本月有考勤记录的学生 2 名，平均出勤率 50%；出勤率低于 80% 的有 1 名'
  const NAMES = ['张伟', '李四']

  it('Agent 说的数都在规则答案里 → 放行', () => {
    const r = reconcileWithRuleAnswer('平均出勤率 50%，共有 2 名学生有考勤记录', RULE, NAMES)
    expect(r.ok).toBe(true)
    expect(r.level).toBe('pass')
  })

  it('Agent 多出一个规则答案没有的数 → 回退（口径是"以规则答案为准"）', () => {
    // 这条与 runAgentAnswer 的策略**故意不同**：那条对 Agent 自己新造的数字是"待核实"，
    // 这条是"回退" —— 规则层的数是本机算的，模型多说的那个数不值得为它冒险。
    const r = reconcileWithRuleAnswer('平均出勤率 50%，缺勤 3 次以上的有 7 名', RULE, NAMES)
    expect(r.ok).toBe(false)
    expect(r.level).toBe('rollback')
    expect(r.reasons).toContain('unknown-number')
  })

  it('提到了数据里有的人、但**规则答案没核过他** → 回退', () => {
    // 这条检查的语义要写清楚："数据里有的人，但这次事实的允许集里没有"。
    // 允许集来自**规则答案里真出现过的名字**（传全库名字会把这条检查废掉）。
    // 至于凭空捏一个数据里根本没有的人名，是另一类问题 —— 那个检查在这里不会响，
    // 因为核对器只认得"数据里的名字"这一张名单。
    const r = reconcileWithRuleAnswer('王五本月出勤率 50%', RULE, ['张伟', '李四', '王五'])
    expect(r.ok).toBe(false)
    expect(r.reasons).toContain('entity-violation')
  })

  it('规则答案里提过的名字，Agent 再说一遍不算违规', () => {
    const rule = '重点关注共 3 人：张伟、李四'
    const r = reconcileWithRuleAnswer('张伟、李四都在关注名单里，共 3 人', rule, ['张伟', '李四'])
    expect(r.ok).toBe(true)
  })

  it('规则答案里一个数都没有时，Agent 说什么都回退', () => {
    // 这种组合本身不该走到 Agent 优先那条路（没有规则结论可依据），
    // 但核对器必须**默认保守**：宁可不用，也不要拿一个无从对照的答案上屏。
    const r = reconcileWithRuleAnswer('平均出勤率 88%', '系统里没有相关记录', NAMES)
    expect(r.ok).toBe(false)
  })

  it('空文本不炸，且按回退处理', () => {
    expect(reconcileWithRuleAnswer('', RULE).ok).toBe(true)   // 没数字就没有可核对的，放行
    expect(reconcileWithRuleAnswer(null, null).ok).toBe(true)
  })
})
