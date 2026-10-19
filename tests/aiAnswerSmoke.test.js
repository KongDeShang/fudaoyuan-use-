import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const report = JSON.parse(readFileSync(join(root, 'fixtures/aiAnswerSmoke8B.json'), 'utf8'))
const report4b = JSON.parse(readFileSync(join(root, 'fixtures/aiAnswerSmoke4B.json'), 'utf8'))

describe('v2.7.1 8B 回答策略小样本', () => {
  it('14 条自由对话全部形成可用回答', () => {
    expect(report.schema).toBe('ai-answer-smoke-v1')
    expect(report.status).toBe('COMPLETED_SAMPLE')
    expect(report.model).toBe('Qwen3-8B-Q4_K_M')
    expect(report.results).toHaveLength(14)
    expect(report.summary.empty).toBe(0)
    expect(report.summary.boilerplate).toBe(0)
    expect(report.summary.multiQuestion).toBe(0)
  })

  it('不再把思考残片或客服式跳转端给用户', () => {
    for (const r of report.results) {
      expect(r.answer, r.question).not.toContain('<think>')
      expect(r.answer, r.question).not.toContain('</think>')
      expect(r.answer, r.question).not.toMatch(/需要我帮你(?:梳理|定位)/)
      expect(r.answer, r.question).not.toContain('如果还有其他问题')
    }
  })

  it('每个问题都有耗时，且这是小样本不是全量', () => {
    for (const r of report.results) expect(r.totalMs).toBeGreaterThan(0)
    const doc = readFileSync(join(root, '../docs/ai-answer-smoke-v2.7.1.md'), 'utf8')
    expect(doc).toContain('14 条')
    expect(doc).toContain('不是全量')
    expect(doc).toContain('外部盲测仍是 `pending`')
  })

  it('4B 小样本同样只记录真实结果，不把空回答伪装成成功', () => {
    expect(report4b.schema).toBe('ai-answer-smoke-v1')
    expect(report4b.status).toBe('COMPLETED_SAMPLE')
    expect(report4b.model).toBe('Qwen3-4B-Q4_K_M')
    expect(report4b.results).toHaveLength(14)
    expect(report4b.summary.total).toBe(14)
    expect(report4b.summary.empty).toBe(report4b.results.filter(r => r.degenerate).length)
    expect(report4b.summary.empty).toBeGreaterThan(0)
  })

  it('4B 不再输出复读、英文自我盘算或客服式收尾', () => {
    for (const r of report4b.results) {
      expect(r.answer, r.question).not.toContain('<think>')
      expect(r.answer, r.question).not.toContain('Okay, the user')
      expect(r.answer, r.question).not.toMatch(/需要我帮你(?:梳理|定位)/)
      expect(r.answer, r.question).not.toContain('如果还有其他问题')
      expect(r.answer, r.question).not.toMatch(/（\s*）/ )
    }
  })

  it('文档明确 4B 不能走 /no_think，空回答不会被推去下载更大模型', () => {
    const doc = readFileSync(join(root, '../docs/ai-answer-smoke-v2.7.1.md'), 'utf8')
    expect(doc).toContain('4B 仍走思考模式')
    expect(doc).toContain('/no_think')
    expect(doc).toContain('这次没把回答组织好')
    expect(doc).toContain('不会显示“档位不够/去下载模型”')
  })
})
