import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { startPerfSampler, memorySample } = require('../src/main/diag/perf-sample.js')

/**
 * B5-1 · 性能采样：采样行形状固定、失败不抛、可启停。
 */

describe('性能采样（B5-1）', () => {
  it('memorySample 只含内存水位与固定标签，不含敏感内容', () => {
    const s = memorySample()
    expect(s.feature).toBe('performance')
    expect(s.operation).toBe('memory-sample')
    expect(s.message).toMatch(/rss \d+MB · heap \d+MB/)
  })

  it('start 即采一次，stop 后不再采；record 抛错也不影响 start', () => {
    const records = []
    const sampler = startPerfSampler(e => records.push(e), { intervalMs: 60 * 1000 })
    sampler.start()
    expect(records).toHaveLength(1)
    sampler.stop()
    sampler.start()
    expect(records.length).toBeGreaterThan(1)
    sampler.stop()

    // record 抛错不影响 sample 返回
    const throwing = startPerfSampler(() => { throw new Error('x') }, { intervalMs: 60 * 1000 })
    expect(() => throwing.sample()).not.toThrow()
  })
})
