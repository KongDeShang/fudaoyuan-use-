import { describe, it, expect } from 'vitest'
import { makeStore, emptyStore } from './fixtures/aiStore'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { buildLogs } from '../src/renderer/src/utils/ai/logsPanel'

const withLogs = () => makeStore({
  logs: [
    { id: 'l1', timestamp: '2026-10-04T02:10:00.000Z', action: 'AI写入', title: '修改张伟的宿舍', detail: '已确认', studentName: '张伟' },
    { id: 'l2', timestamp: '2026-10-04T02:08:00.000Z', action: '系统', title: '生成示例数据', detail: '240 人' },
    { id: 'l3', timestamp: '2026-09-30T09:30:00.000Z', action: 'AI写入', title: '新增谈话记录', detail: '李四' }
  ]
})

describe('buildLogs：时间线与范围', () => {
  it('无 range → 最近 10 条并注明保留上限', () => {
    const d = buildLogs(withLogs())
    const lines = d.lines.join('\n')
    expect(lines).toContain('操作日志 · 本机数据算出')
    expect(lines).toContain('最近 10 条共 3 条')
    expect(lines).toContain('AI写入 修改张伟的宿舍')
    expect(lines).toContain('日志保留最近 500 条')
  })

  it('有 range → 只留范围内的日志', () => {
    const d = buildLogs(withLogs(), { filters: { range: { start: '2026-10-04', end: '2026-10-04', label: '今天' } } })
    const lines = d.lines.join('\n')
    expect(lines).toContain('今天共 2 条')
    expect(lines).not.toContain('新增谈话记录')
  })

  it('范围内没有日志 → 如实说明', () => {
    const d = buildLogs(withLogs(), { filters: { range: { start: '2026-01-01', end: '2026-01-01', label: '今天' } } })
    expect(d.lines[0]).toBe('今天没有任何操作日志')
  })

  it('空 store → 提示还没有日志', () => {
    const d = buildLogs(emptyStore())
    expect(d.lines.join('\n')).toContain('还没有操作日志')
    expect(d.refs[0].route).toBe('/logs')
  })
})

describe('answerQuestion 端到端', () => {
  it('「最近的操作日志」命中', () => {
    const a = answerQuestion('最近的操作日志', withLogs())
    expect(a.plain).toContain('操作日志 · 本机数据算出')
    expect(a.plain).toContain('生成示例数据')
  })

  it('「今天都做了什么」按今天范围', () => {
    const a = answerQuestion('今天都做了什么', withLogs())
    expect(a.plain).toContain('共 2 条')
    expect(a.plain).toContain('生成示例数据')
    expect(a.plain).not.toContain('新增谈话记录')
  })

  it('「操作日志」也命中（默认最近 10 条）', () => {
    const a = answerQuestion('操作日志', withLogs())
    expect(a.plain).toContain('最近 10 条共 3 条')
  })
})
