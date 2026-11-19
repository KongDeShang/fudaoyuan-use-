import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import {
  BASELINE_20_TURNS,
  BASELINE_30_TURNS,
  FAILURE_SEEDS,
  LANGUAGE_SEEDS,
  ROLE_SEEDS,
  HUMAN_RUBRIC
} from './fixtures/aiConversationSeeds.mjs'
import { buildConversationBaseline, CONVERSATION_BASELINE_PATH, CONVERSATION_BASELINE_DOC_PATH } from '../scripts/ai-conversation-baseline-lib.mjs'

const baseline = existsSync(CONVERSATION_BASELINE_PATH)
  ? JSON.parse(readFileSync(CONVERSATION_BASELINE_PATH, 'utf8'))
  : null

describe('B0 对话质量种子与基线', () => {
  it('角色/失败/语言种子规模完整，问法不重复', () => {
    expect(ROLE_SEEDS).toHaveLength(30)
    expect(FAILURE_SEEDS).toHaveLength(30)
    expect(LANGUAGE_SEEDS).toHaveLength(20)
    for (const [name, list, key] of [
      ['role', ROLE_SEEDS, 'q'],
      ['failure', FAILURE_SEEDS, 'q'],
      ['language', LANGUAGE_SEEDS, null]
    ]) {
      const values = list.map(x => key ? x[key] : x)
      expect(new Set(values).size, `${name} 有重复`).toBe(values.length)
    }
  })

  it('20/30 轮脚本长度正确，路由目标合法', () => {
    expect(BASELINE_20_TURNS).toHaveLength(20)
    expect(BASELINE_30_TURNS).toHaveLength(30)
    const routes = new Set(['answer', 'clarify', 'rule-query', 'rag', 'pra', 'write', 'fallback'])
    for (const t of BASELINE_30_TURNS) {
      expect(routes.has(t.expectedRoute), t.q).toBe(true)
    }
  })

  it('人工评分表覆盖自然度、连续性、分寸、可信度和补救', () => {
    const text = Object.values(HUMAN_RUBRIC).join(' ')
    for (const word of ['自然度', '连续性', '分寸感', '可信度', '补救']) expect(text).toContain(word)
  })

  it('基线文件存在，只保存聚合数据，不保存问题原文', () => {
    expect(baseline).toBeTruthy()
    expect(baseline.schema).toBe('ai-conversation-baseline-v1')
    expect(baseline.totalQuestions).toBeGreaterThanOrEqual(300)
    expect(baseline.roleSeeds).toBe(30)
    expect(baseline.failureSeeds).toBe(30)
    expect(baseline.languageSeeds).toBe(20)
    expect(baseline.turns20.total).toBe(20)
    expect(baseline.turns30.total).toBe(30)
    expect(baseline.failureGuidance / Math.max(1, baseline.failureApplicable)).toBeGreaterThanOrEqual(0.95)
    expect(baseline.failureGeneric).toBe(0)
    expect(baseline.humanExternal).toBe('pending')
    const text = JSON.stringify(baseline)
    for (const s of ROLE_SEEDS) expect(text).not.toContain(s.q)
    for (const s of FAILURE_SEEDS) expect(text).not.toContain(s.q)
  })

  it('当前实现可以重新计算同一规模的基线', () => {
    const now = buildConversationBaseline()
    expect(now.totalQuestions).toBe(352)
    expect(now.roleSeeds).toBe(30)
    expect(now.failureSeeds).toBe(30)
    expect(now.languageSeeds).toBe(20)
    expect(now.turns30.total).toBe(30)
  })

  it('基线文档明确标注外部人工盲测待执行', () => {
    const doc = readFileSync(CONVERSATION_BASELINE_DOC_PATH, 'utf8')
    expect(doc).toContain('外部人工盲测')
    expect(doc).toContain('pending')
  })
})
