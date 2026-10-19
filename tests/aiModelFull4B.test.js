import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
const report = JSON.parse(readFileSync(join(root, 'fixtures/aiModelFull4B.json'), 'utf8'))

describe('B8 1000 问 × 4B 全量对照', () => {
  it('1000 条全部跑完，没有把样本冒充全量', () => {
    expect(report.schema).toBe('ai-model-full4b-v1')
    expect(report.status).toBe('COMPLETED')
    expect(report.model).toBe('Qwen3-4B-Q4_K_M')
    expect(report.results).toHaveLength(1000)
    expect(report.summary.total).toBe(1000)
    expect(report.summary.nonEmpty + report.summary.empty).toBe(1000)
  })

  it('时延统计排除中断异常，P95 与中位数合理', () => {
    expect(report.summary.avgFirstTokenMs).toBeGreaterThan(0)
    expect(report.summary.medianTotalMs).toBeGreaterThan(0)
    expect(report.summary.p95TotalMs).toBeGreaterThanOrEqual(report.summary.medianTotalMs)
    expect(report.summary.errorCount).toBe(2)
  })

  it('数据类回答以“回工作台查询”为主，不冒充实时数据', () => {
    const data = report.results.filter(r => ['rule-query', 'pra', 'write', 'clarify'].includes(r.ruleRoute))
    const answered = data.filter(r => r.modelAnswer)
    const asks = answered.filter(r => r.asksForData)
    expect(data.length).toBeGreaterThan(800)
    expect(asks.length / answered.length).toBeGreaterThanOrEqual(0.95)
  })

  it('工程词为 0，疑似越界数字为 0，姓名风险被记录', () => {
    expect(report.summary.engineeringCases).toBe(0)
    expect(report.summary.unexpectedNumberCases).toBe(0)
    expect(report.summary.unexpectedStudentNameCases).toBe(1)
  })

  it('文档明确区分原始模型、规则层和人工盲测', () => {
    const doc = readFileSync(join(root, '../docs/ai-model-full4b-v2.7.1.md'), 'utf8')
    expect(doc).toContain('原始 4B 模型回答')
    expect(doc).toContain('规则/工具先算事实')
    expect(doc).toContain('外部人工盲测仍为 `pending`')
  })
})
