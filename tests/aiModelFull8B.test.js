import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
const report = JSON.parse(readFileSync(join(root, 'fixtures/aiModelFull8B.json'), 'utf8'))

describe('B8 1000 问 × 8B 全量对照', () => {
  it('1000 条快速模式全部完成', () => {
    expect(report.schema).toBe('ai-model-full8b-v1')
    expect(report.status).toBe('COMPLETED')
    expect(report.model).toBe('Qwen3-8B-Q4_K_M')
    expect(report.noThink).toBe(true)
    expect(report.results).toHaveLength(1000)
    expect(report.summary.total).toBe(1000)
    expect(report.summary.nonEmpty + report.summary.empty).toBe(1000)
  })

  it('速度与截断指标可复现，且没有把快速模式写成思考模式', () => {
    expect(report.summary.medianTotalMs).toBeGreaterThan(0)
    expect(report.summary.p95TotalMs).toBeGreaterThanOrEqual(report.summary.medianTotalMs)
    expect(report.summary.hitLimitRate).toBeLessThan(5)
    expect(report.summary.errorCount).toBe(0)
    expect(report.noThink).toBe(true)
  })

  it('数据类回答仍以回工作台查询为主', () => {
    const data = report.results.filter(r => ['rule-query', 'pra', 'write', 'clarify'].includes(r.ruleRoute))
    const answered = data.filter(r => r.modelAnswer)
    const asks = answered.filter(r => r.asksForData)
    expect(data.length).toBeGreaterThan(800)
    expect(asks.length / answered.length).toBeGreaterThanOrEqual(0.90)
  })

  it('记录到一个数字越界风险，应用必须继续由规则层守事实', () => {
    expect(report.summary.engineeringCases).toBe(0)
    expect(report.summary.unexpectedNumberCases).toBe(1)
    expect(report.summary.unexpectedStudentNameCases).toBe(0)
  })

  it('文档明确说明快速模式与思考模式的边界', () => {
    const doc = readFileSync(join(root, '../docs/ai-model-full8b-v2.7.1.md'), 'utf8')
    expect(doc).toContain('快速模式')
    expect(doc).toContain('带思考过程')
    expect(doc).toContain('外部人工盲测仍为 `pending`')
  })
})
