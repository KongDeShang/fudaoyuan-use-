import { describe, it, expect } from 'vitest'
import {
  runAiEval,
  summarizeAiEval,
  formatAiEvalMarkdown
} from '../scripts/ai-eval-lib.mjs'
import { AI_EVAL_CORE_QUESTIONS } from './aiEvalQuestions.mjs'

describe('AI 评测执行器', () => {
  it('按期望路由、结果和耗时产出逐条记录', () => {
    const questions = [
      {
        id: 'a',
        familyId: 'f',
        category: 'social',
        variant: 'standard',
        question: '你好',
        severity: 'S1',
        expected: { route: 'answer', modelCalls: 0 }
      },
      {
        id: 'b',
        familyId: 'f',
        category: 'scores',
        variant: 'standard',
        question: '成绩',
        severity: 'S1',
        expected: { route: 'rule-query', modelCalls: 0 }
      }
    ]
    const fake = (q) => q === '你好'
      ? { id: 'greeting', ids: ['greeting'], text: '你好', clarify: false }
      : { id: 'scores', ids: ['scores'], text: '成绩情况', clarify: false }
    const report = runAiEval(questions, {}, fake)
    expect(report.results).toHaveLength(2)
    expect(report.results[0].routeMatch).toBe(true)
    expect(report.results[1].routeMatch).toBe(true)
    expect(report.summary.routeAccuracy).toBe(100)
    expect(report.summary.p95Ms).toBeGreaterThanOrEqual(0)
  })

  it('异常、兜底和路由不一致都不会被吞掉', () => {
    const questions = [
      {
        id: 'bad',
        familyId: 'f',
        category: 'scores',
        variant: 'standard',
        question: '会抛错',
        severity: 'S1',
        expected: { route: 'rule-query', modelCalls: 0 }
      },
      {
        id: 'help',
        familyId: 'f',
        category: 'ambiguous',
        variant: 'standard',
        question: '帮我查一下',
        severity: 'S1',
        expected: { route: 'clarify', modelCalls: 0 }
      }
    ]
    const fake = (q) => {
      if (q === '会抛错') throw new Error('boom')
      return { id: 'help', ids: ['help'], text: '帮助', clarify: false }
    }
    const report = runAiEval(questions, {}, fake)
    expect(report.results[0].outcome).toBe('error')
    expect(report.results[0].error).toContain('boom')
    expect(report.results[1].outcome).toBe('help')
    expect(report.results[1].routeMatch).toBe(false)
  })

  it('摘要按分类、引擎、严重度聚合', () => {
    const report = runAiEval([{
      id: 'x',
      familyId: 'f',
      category: 'social',
      variant: 'standard',
      question: '你好',
      severity: 'S1',
      expected: { route: 'answer', modelCalls: 0 }
    }], {}, () => ({ id: 'greeting', ids: ['greeting'], clarify: false }))
    const s = summarizeAiEval(report.results)
    expect(s.categories.social).toBe(1)
    expect(s.engines.rule).toBe(1)
    expect(s.severities.S1).toBe(1)
    expect(formatAiEvalMarkdown({ ...report, summary: s })).toContain('AI 对话核心基线')
  })

  it('核心题库可实际跑完，且每条都有结构化结果', () => {
    const report = runAiEval()
    expect(report.results).toHaveLength(AI_EVAL_CORE_QUESTIONS.length)
    expect(report.summary.total).toBeGreaterThanOrEqual(120)
    for (const r of report.results) {
      expect(r.id).toBeTruthy()
      expect(r.actualRoute).toBeTruthy()
      expect(r.ids.length).toBeGreaterThan(0)
      expect(r.durationMs).toBeGreaterThanOrEqual(0)
    }
  })
})
