import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AI_EVAL_CORE_QUESTIONS } from './aiEvalQuestions.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const baseline = JSON.parse(readFileSync(join(root, 'fixtures/aiEvalBaseline.json'), 'utf8'))

describe('AI 评测基线文件', () => {
  it('记录当前题库规模和结构化指标', () => {
    expect(baseline.capturedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(baseline.questionCount).toBe(AI_EVAL_CORE_QUESTIONS.length)
    expect(baseline.summary.total).toBe(AI_EVAL_CORE_QUESTIONS.length)
    expect(baseline.summary.routeAccuracy).toBeTypeOf('number')
    expect(baseline.summary.p95Ms).toBeTypeOf('number')
    expect(baseline.summary.categories).toBeTypeOf('object')
  })

  it('基线只保存聚合数据，不保存问题原文或答案正文', () => {
    const text = JSON.stringify(baseline)
    for (const c of AI_EVAL_CORE_QUESTIONS) {
      expect(text).not.toContain(c.question)
    }
    expect(text).not.toContain('张伟')
  })
})
