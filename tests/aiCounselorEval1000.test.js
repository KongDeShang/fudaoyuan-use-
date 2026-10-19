import { describe, it, expect } from 'vitest'
import {
  COUNSELOR_EVAL_1000,
  COUNSELOR_EVAL_META,
  COUNSELOR_SCRIPTS_100
} from './fixtures/aiCounselorEval1000.mjs'
import { runCounselorEval1000 } from '../scripts/ai-counselor-eval-lib.mjs'

describe('B7 辅导员模拟测评 1000 问', () => {
  it('单轮 1000 条，问题唯一，reference 全部标注为候选参考', () => {
    expect(COUNSELOR_EVAL_1000).toHaveLength(1000)
    expect(new Set(COUNSELOR_EVAL_1000.map(c => c.question)).size).toBe(1000)
    for (const c of COUNSELOR_EVAL_1000) expect(c.reference).toContain('候选参考')
    expect(COUNSELOR_EVAL_META.referenceNote).toContain('不是绝对标准答案')
  })

  it('100 段多轮脚本，总轮数落在 300–500', () => {
    expect(COUNSELOR_SCRIPTS_100).toHaveLength(100)
    expect(COUNSELOR_EVAL_META.turns).toBeGreaterThanOrEqual(300)
    expect(COUNSELOR_EVAL_META.turns).toBeLessThanOrEqual(500)
  })

  it('路由、失败原因和多轮承接达到目标', () => {
    const r = runCounselorEval1000()
    expect(r.route.accuracy, JSON.stringify(r.route.misses)).toBeGreaterThanOrEqual(98)
    expect(r.failure.accuracy, JSON.stringify(r.failure.misses)).toBeGreaterThanOrEqual(98)
    expect(r.scripts.accuracy, JSON.stringify(r.scripts.misses)).toBeGreaterThanOrEqual(95)
  })

  it('语言质量没有回退', () => {
    const r = runCounselorEval1000()
    expect(r.language.engineeringTerms).toBe(0)
    expect(r.language.genericFallbacks).toBe(0)
    expect(r.language.multiQuestionAnswers).toBe(0)
  })

  it('模型对照没有伪造结果', () => {
    const r = runCounselorEval1000()
    expect(r.modelComparison.status).toBe('BLOCKED_MODEL_UNAVAILABLE')
    expect(r.humanExternal).toBe('pending')
  })
})
