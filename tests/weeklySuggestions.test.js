import { describe, expect, it } from 'vitest'
import { buildWeeklySuggestions } from '../src/renderer/src/utils/weeklySuggestions.js'

describe('本周该做什么（B7-1）', () => {
  const alerts = [
    { ruleId: 'psych-l1', studentId: 's1', studentName: '张三', severity: 'critical', bucket: 'risk' },
    { ruleId: 'no-talk-l1', studentId: 's1', studentName: '张三', severity: 'critical', bucket: 'risk' },
    { ruleId: 'no-talk-l2', studentId: 's2', studentName: '李四', severity: 'warning', bucket: 'risk' },
    { ruleId: 'gpa-low', studentId: 's3', studentName: '王五', severity: 'warning', bucket: 'risk' },
    { ruleId: 'score-failing', studentId: 's3', studentName: '王五', severity: 'warning', bucket: 'risk' },
    { ruleId: 'no-activity-60', studentId: 's4', studentName: '赵六', severity: 'info', bucket: 'gap' }
  ]

  it('把同动作的预警聚成组、去重计数', () => {
    const out = buildWeeklySuggestions(alerts)
    const talk = out.find(s => s.key === 'talk')
    const academic = out.find(s => s.key === 'academic')
    expect(talk).toMatchObject({ count: 2, students: ['张三', '李四'], severity: 'critical' })
    expect(academic).toMatchObject({ count: 1, students: ['王五'], severity: 'warning' })
  })

  it('风险在前、数据缺口在后，严重度优先', () => {
    const out = buildWeeklySuggestions(alerts)
    expect(out[0].gap).toBe(false)
    expect(out[out.length - 1].key).toBe('records')
    expect(out[0].severity).toBe('critical')
  })

  it('空预警返回空数组，未知 ruleId 忽略', () => {
    expect(buildWeeklySuggestions([])).toEqual([])
    expect(buildWeeklySuggestions([{ ruleId: 'nope', studentId: 'x', studentName: '某', severity: 'info', bucket: 'risk' }])).toEqual([])
  })
})
