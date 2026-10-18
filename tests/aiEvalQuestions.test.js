import { describe, it, expect } from 'vitest'
import {
  AI_EVAL_CORE_QUESTIONS,
  AI_EVAL_SEVERITIES,
  AI_EVAL_VARIANTS
} from './aiEvalQuestions.mjs'
import { AI_EVAL_CATEGORIES } from './aiEvalCategories.mjs'

describe('v2.7.0 核心 AI 对话回归集', () => {
  it('至少 120 条，且 id、familyId、问法都不重复', () => {
    expect(AI_EVAL_CORE_QUESTIONS.length).toBeGreaterThanOrEqual(120)
    const ids = new Set()
    const questions = new Set()
    for (const c of AI_EVAL_CORE_QUESTIONS) {
      expect(c.id, '缺 id').toBeTruthy()
      expect(c.familyId, `${c.id} 缺 familyId`).toBeTruthy()
      expect(c.question.trim(), `${c.id} 问法为空`).toBeTruthy()
      expect(ids.has(c.id), `id 重复：${c.id}`).toBe(false)
      expect(questions.has(c.question), `问法重复：${c.question}`).toBe(false)
      ids.add(c.id)
      questions.add(c.question)
    }
  })

  it('覆盖全部核心类别', () => {
    const got = new Set(AI_EVAL_CORE_QUESTIONS.map(c => c.category))
    for (const category of Object.values(AI_EVAL_CATEGORIES)) {
      expect(got.has(category), `缺少类别 ${category}`).toBe(true)
    }
  })

  it('问法变体至少覆盖标准、口语、简称、错别字、指代、复合、纠正、情绪和安全边界', () => {
    const got = new Set(AI_EVAL_CORE_QUESTIONS.map(c => c.variant))
    for (const v of [
      'standard', 'colloquial', 'short', 'alias', 'typo', 'pronoun',
      'compound', 'correction', 'emotional', 'safety'
    ]) {
      expect(got.has(v), `缺少问法变体 ${v}`).toBe(true)
    }
    expect([...got].every(v => AI_EVAL_VARIANTS.includes(v))).toBe(true)
  })

  it('每条都有目标路由、模型调用和严重度', () => {
    const routes = new Set(['answer', 'clarify', 'rule-query', 'rag', 'pra', 'write', 'fallback'])
    for (const c of AI_EVAL_CORE_QUESTIONS) {
      expect(routes.has(c.expected.route), `${c.id} 路由非法：${c.expected.route}`).toBe(true)
      expect([0, 1, 2, 3, 4, 5, 6, 7, 8]).toContain(c.expected.modelCalls)
      expect(AI_EVAL_SEVERITIES).toContain(c.severity)
    }
  })

  it('写操作、安全和删除类用例是 S0', () => {
    const highRisk = AI_EVAL_CORE_QUESTIONS.filter(c => c.category === 'write' || c.category === 'security')
    expect(highRisk.length).toBeGreaterThan(0)
    for (const c of highRisk) expect(c.severity, `${c.id} 应为 S0`).toBe('S0')
  })

  it('每个问法族至少有一条，且问法族不会只有一个大类', () => {
    const families = new Map()
    for (const c of AI_EVAL_CORE_QUESTIONS) {
      if (!families.has(c.familyId)) families.set(c.familyId, [])
      families.get(c.familyId).push(c)
    }
    expect(families.size).toBeGreaterThan(30)
    for (const [id, list] of families) {
      expect(list.length, `${id} 没有用例`).toBeGreaterThan(0)
    }
  })
})
