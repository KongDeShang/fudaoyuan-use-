import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MAX_AI_TELEMETRY,
  beginAiTurn,
  noteAiModelCall,
  resetAiTelemetry,
  getAiTelemetry,
  summarizeAiTelemetry
} from '../src/renderer/src/utils/ai/aiTelemetry.js'

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('AI 轮次埋点', () => {
  beforeEach(() => resetAiTelemetry())

  it('记录轮次、模型调用、首次反馈与总耗时', () => {
    const turn = beginAiTurn({ turnId: 7, routeSource: 'legacy' })
    noteAiModelCall()
    noteAiModelCall()
    turn.markFirstFeedback()
    turn.finish({
      route: 'scores',
      engine: 'rule',
      outcome: 'answered',
      failureReason: '',
      cancelled: false
    })

    const rows = getAiTelemetry()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      turnId: 7,
      route: 'scores',
      engine: 'rule',
      outcome: 'answered',
      modelCalls: 2,
      routeSource: 'legacy',
      cancelled: false
    })
    expect(rows[0].firstFeedbackMs).toBeTypeOf('number')
    expect(rows[0].totalMs).toBeTypeOf('number')
    expect(rows[0].totalMs).toBeGreaterThanOrEqual(rows[0].firstFeedbackMs)
  })

  it('只保留白名单字段，问题和答案原文不会被写进埋点', () => {
    const turn = beginAiTurn({ turnId: 8 })
    turn.finish({
      route: 'studentInfo',
      engine: 'rule',
      question: '张伟的电话是多少',
      answer: '13800000001',
      studentName: '张伟',
      unknown: { secret: true }
    })

    const row = getAiTelemetry()[0]
    expect(row.question).toBeUndefined()
    expect(row.answer).toBeUndefined()
    expect(row.studentName).toBeUndefined()
    expect(row.unknown).toBeUndefined()
    expect(JSON.stringify(row)).not.toContain('张伟')
    expect(JSON.stringify(row)).not.toContain('13800000001')
  })

  it('环形缓冲有上限，满后只保留最近记录', () => {
    for (let i = 0; i < MAX_AI_TELEMETRY + 3; i += 1) {
      const turn = beginAiTurn({ turnId: i })
      turn.finish({ route: 'r', engine: 'rule' })
    }
    const rows = getAiTelemetry()
    expect(rows).toHaveLength(MAX_AI_TELEMETRY)
    expect(rows[0].turnId).toBe(3)
    expect(rows[rows.length - 1].turnId).toBe(MAX_AI_TELEMETRY + 2)
  })

  it('摘要给出次数、引擎分布和 P50/P95', () => {
    for (const [engine, total] of [['rule', 10], ['rule', 20], ['model', 40], ['rule', 30]]) {
      const turn = beginAiTurn()
      turn.markFirstFeedback()
      turn.finish({ route: 'x', engine, totalMs: total, firstFeedbackMs: total / 2 })
    }
    const s = summarizeAiTelemetry()
    expect(s.total).toBe(4)
    expect(s.engineCounts.rule).toBe(3)
    expect(s.engineCounts.model).toBe(1)
    expect(s.p50TotalMs).toBeGreaterThan(0)
    expect(s.p95TotalMs).toBeGreaterThanOrEqual(s.p50TotalMs)
  })

  it('没有轮次时模型调用不会串到上一条', () => {
    const t1 = beginAiTurn({ turnId: 1 })
    noteAiModelCall()
    t1.finish({ route: 'a', engine: 'rule' })
    noteAiModelCall()
    expect(getAiTelemetry()[0].modelCalls).toBe(1)
  })
})

describe('埋点接线与敏感信息防线', () => {
  it('真实模型调用统一经过 noteAiModelCall', () => {
    const client = read('../src/renderer/src/utils/llmClient.js')
    expect(client).toContain('noteAiModelCall')
    expect(client).toMatch(/noteAiModelCall\(\)[\s\S]*llm\.generate/)
  })

  it('聊天主链路会开始并结束一轮埋点', () => {
    const chat = read('../src/renderer/src/utils/ai/chatSession.js')
    expect(chat).toContain('beginAiTurn')
    expect(chat).toContain('.finish(')
  })
})
