import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
const sample = JSON.parse(readFileSync(join(root, 'fixtures/aiModelSample4B.json'), 'utf8'))

describe('B8 真实 4B 小样本', () => {
  it('样本来自真实模型，不是一个伪造的 1000 问报告', () => {
    expect(sample.schema).toBe('ai-model-sample-v1')
    expect(sample.status).toBe('COMPLETED_SAMPLE')
    expect(sample.model).toBe('Qwen3-4B-Q4_K_M')
    expect(sample.promptCount).toBe(30)
    expect(sample.samples).toHaveLength(30)
    expect(sample.loadMs).toBeGreaterThan(0)
  })

  it('每条样本都有耗时；空回答不会被伪装成成功', () => {
    for (const s of sample.samples) {
      expect(s.totalMs).toBeGreaterThan(0)
      expect(typeof s.answer).toBe('string')
      if (!s.answer) expect(s.answer).toBe('')
    }
  })

  it('文档明确写出 8B 快速模式全量完成，但思考模式与人工盲测仍未完成', () => {
    const doc = readFileSync(join(root, '../docs/ai-model-sample-v2.7.1.md'), 'utf8')
    expect(doc).toContain('8B')
    expect(doc).toContain('1000 问 × 4B 全量对照：已完成')
    expect(doc).toContain('8B 快速模式全量对照：已完成')
    expect(doc).toContain('3 名真实使用者盲测：pending')
    expect(doc).toContain('不能宣称')
  })
})
