import { describe, it, expect } from 'vitest'
import { makeStore, emptyStore } from './fixtures/aiStore'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { buildLogs } from '../src/renderer/src/utils/ai/logsPanel'

/**
 * 时间戳不能写死。`buildLogs` 里 timestamp 是 UTC、筛的却是**本地日期**，
 * 所以一份写死 '2026-10-04T02:10Z' 的夹具既只在 2026-10-04 当天有效，
 * 又只在"UTC 日期与本地日期恰好同一天"的时区里成立（东八区上午成立，西半球就不）。
 * 全部从真实时钟推，跨午夜、换时区都还是同一天。
 */
function localIso (dayOffset, hour, minute) {
  const d = new Date()
  d.setDate(d.getDate() + dayOffset)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

/** 本地日期 YYYY-MM-DD —— 与 buildLogs 内部 toLocalDate 同一套算法 */
function localDate (dayOffset) {
  const d = new Date()
  d.setDate(d.getDate() + dayOffset)
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const withLogs = () => makeStore({
  logs: [
    { id: 'l1', timestamp: localIso(0, 10, 10), action: 'AI写入', title: '修改张伟的宿舍', detail: '已确认', studentName: '张伟' },
    { id: 'l2', timestamp: localIso(0, 9, 8), action: '系统', title: '生成示例数据', detail: '240 人' },
    { id: 'l3', timestamp: localIso(-6, 17, 30), action: 'AI写入', title: '新增谈话记录', detail: '李四' }
  ]
})

describe('buildLogs：时间线与范围', () => {
  it('无 range → 最近 10 条并注明保留口径', () => {
    const d = buildLogs(withLogs())
    const lines = d.lines.join('\n')
    expect(lines).toContain('操作日志 · 本机数据算出')
    expect(lines).toContain('最近 10 条共 3 条')
    expect(lines).toContain('AI写入 修改张伟的宿舍')
    // 批次四起保留口径是「按天数自动清理」，不再是一个可能不对的固定条数
    expect(lines).toContain('日志按保留天数自动清理')
  })

  it('有 range → 只留范围内的日志', () => {
    const d = buildLogs(withLogs(), { filters: { range: { start: localDate(0), end: localDate(0), label: '今天' } } })
    const lines = d.lines.join('\n')
    expect(lines).toContain('今天共 2 条')
    expect(lines).not.toContain('新增谈话记录')
  })

  it('范围内没有日志 → 如实说明', () => {
    // 固定挑一个远在过去的日子，别用"今年年初"—— 它每年 1 月 1 日会自己撞上今天
    const d = buildLogs(withLogs(), { filters: { range: { start: '2000-01-01', end: '2000-01-01', label: '今天' } } })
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
