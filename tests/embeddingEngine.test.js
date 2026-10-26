import { describe, it, expect, vi } from 'vitest'
import path from 'path'

/**
 * embeddingEngine 的纯函数部分（不真正加载 bge 模型）。
 *
 * 真正的运行时验证在 scripts/spike-embedding.mjs（CLS 池化 + 归一化 +
 * 按需 load/unload）。这里钉住的是引擎里那些"错了会静默坏掉"的小函数。
 *
 * embeddingEngine 顶层 require('electron')，所以把 electron 换成空壳 ——
 * app.isPackaged 只在 bundledEmbeddingsDir() 里用到，不在 import 期。
 */
vi.mock('electron', () => ({
  app: { isPackaged: false }
}))

const { findModelFileIn, l2Normalize, sanitizeTexts } = await import('../src/main/llm/embeddingEngine.js')

describe('embeddingEngine 纯函数', () => {
  it('l2Normalize：归一化后模长为 1，零向量安全返回', () => {
    const v = l2Normalize([3, 4])
    const len = Math.sqrt(v[0] * v[0] + v[1] * v[1])
    expect(len).toBeCloseTo(1, 10)
    expect(l2Normalize([0, 0])).toEqual([0, 0])
  })

  it('sanitizeTexts：去空白、去空串、限条数、限长', () => {
    const out = sanitizeTexts(['  abc  ', '', 123, 'x'.repeat(3000)])
    expect(out).toEqual(['abc', '123', 'x'.repeat(2000)])
    const many = sanitizeTexts(Array.from({ length: 80 }, (_, i) => `t${i}`))
    expect(many).toHaveLength(64)
  })

  it('findModelFileIn：只认 .gguf，目录不存在返回 null', () => {
    const deps = {
      existsSync: vi.fn((p) => p === '/has'),
      readdirSync: vi.fn(() => ['a.txt', 'b.gguf', 'c.gguf'])
    }
    expect(findModelFileIn('/has', deps)).toBe(path.join('/has', 'b.gguf'))
    expect(findModelFileIn('/none', deps)).toBeNull()
  })
})
