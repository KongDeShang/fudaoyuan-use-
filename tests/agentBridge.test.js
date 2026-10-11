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

import { runAgentAnswer } from '../src/renderer/src/utils/ai/agentBridge.js'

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
