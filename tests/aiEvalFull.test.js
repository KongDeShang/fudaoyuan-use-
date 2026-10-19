import { describe, it, expect } from 'vitest'
import { AI_EVAL_CORE_QUESTIONS } from './aiEvalQuestions.mjs'
import { AI_EVAL_FULL_META, AI_EVAL_FULL_QUESTIONS, AI_EVAL_SCRIPTS } from './aiEvalFull.mjs'

describe('发布级 AI 题库与多轮脚本', () => {
  it('全量问题在 300–500 之间，且有唯一 id / 问法', () => {
    expect(AI_EVAL_FULL_QUESTIONS.length).toBeGreaterThanOrEqual(300)
    expect(AI_EVAL_FULL_QUESTIONS.length).toBeLessThanOrEqual(500)
    const ids = new Set()
    const questions = new Set()
    for (const q of AI_EVAL_FULL_QUESTIONS) {
      expect(ids.has(q.id), `id 重复：${q.id}`).toBe(false)
      expect(questions.has(q.question), `问法重复：${q.question}`).toBe(false)
      ids.add(q.id)
      questions.add(q.question)
    }
    expect(AI_EVAL_FULL_QUESTIONS.length).toBeGreaterThan(AI_EVAL_CORE_QUESTIONS.length)
    expect(AI_EVAL_FULL_META.fullQuestions).toBe(AI_EVAL_FULL_QUESTIONS.length)
  })

  it('多轮脚本 60–100 段，每段都有上下文与期望路由', () => {
    expect(AI_EVAL_SCRIPTS.length).toBeGreaterThanOrEqual(60)
    expect(AI_EVAL_SCRIPTS.length).toBeLessThanOrEqual(100)
    const routes = new Set(['answer', 'clarify', 'rule-query', 'rag', 'pra', 'write', 'fallback'])
    for (const s of AI_EVAL_SCRIPTS) {
      expect(s.id).toBeTruthy()
      expect(s.turns.length).toBeGreaterThanOrEqual(2)
      expect(s.turns.length).toBeLessThanOrEqual(10)
      expect(s.context).toBeTypeOf('object')
      for (const turn of s.turns) {
        expect(turn.question).toBeTruthy()
        expect(routes.has(turn.expectedRoute), `${s.id} 路由非法`).toBe(true)
        expect(turn.context).toBeTypeOf('object')
      }
    }
  })

  it('脚本覆盖纠错、情绪、失败恢复、话题切换和建议拒绝', () => {
    const ids = AI_EVAL_SCRIPTS.map(s => s.templateId)
    for (const id of ['correction-chain', 'emotion-chain', 'failure-recover', 'topic-switch', 'suggestion-reject']) {
      expect(ids).toContain(id)
    }
  })
})
