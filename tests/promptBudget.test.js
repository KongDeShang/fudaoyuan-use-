import { describe, it, expect } from 'vitest'
import budget from '../src/main/llm/promptBudget.js'

const { fitPromptByTokens, PROMPT_TRUNCATED_MARKER } = budget

/** 按字符当 token 的假 tokenizer：只测预算逻辑，不依赖真实模型。 */
const tokenize = (s) => Array.from(String(s)).map((ch) => ch.codePointAt(0))
const detokenize = (tokens) => tokens.map((t) => String.fromCodePoint(t)).join('')

describe('fitPromptByTokens（G-4 上下文预算）', () => {
  it('在预算内原样返回，不截断', () => {
    const r = fitPromptByTokens({
      prompt: '短提示词',
      tokenize,
      detokenize,
      contextSize: 2048,
      maxOutput: 256
    })
    expect(r.truncated).toBe(false)
    expect(r.prompt).toBe('短提示词')
    expect(r.tokens).toBe(4)
    expect(r.budget).toBe(2048 - 256 - 64)
  })

  it('超预算时保留头尾并显式标注省略，而不是从尾部静默切掉', () => {
    const prompt = '头'.repeat(1000) + '尾'.repeat(1000)
    const r = fitPromptByTokens({
      prompt,
      tokenize,
      detokenize,
      contextSize: 1000,
      maxOutput: 100
    })

    expect(r.truncated).toBe(true)
    expect(r.prompt).toContain(PROMPT_TRUNCATED_MARKER)
    expect(r.prompt.startsWith('头')).toBe(true)
    expect(r.prompt.endsWith('尾')).toBe(true)
    // 保留的 token 数不超过预算（标记本身不算在预算里）
    const kept = r.prompt.replace(PROMPT_TRUNCATED_MARKER, '')
    expect(Array.from(kept).length).toBeLessThanOrEqual(r.budget)
    // 尾部指令区必须完整留下：末尾的「尾」比开头的「头」更不可丢
    expect(r.prompt.endsWith('尾'.repeat(10))).toBe(true)
  })

  it('拿不到 tokenizer 时原样返回，不猜着截', () => {
    const long = 'x'.repeat(5000)
    const r = fitPromptByTokens({ prompt: long, contextSize: 1000, maxOutput: 100 })
    expect(r.truncated).toBe(false)
    expect(r.prompt).toBe(long)
  })

  it('预算有下限，极小上下文也不会把提示词裁成一个字', () => {
    const r = fitPromptByTokens({
      prompt: 'a'.repeat(1000),
      tokenize,
      detokenize,
      contextSize: 10,
      maxOutput: 5
    })
    expect(r.budget).toBe(256)
    expect(r.truncated).toBe(true)
    expect(r.prompt.replace(PROMPT_TRUNCATED_MARKER, '').length).toBeGreaterThan(200)
  })
})
