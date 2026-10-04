import { describe, it, expect } from 'vitest'
import { makeStore, emptyStore } from './fixtures/aiStore'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { buildAlertPanel } from '../src/renderer/src/utils/ai/alertPanel'
import { DEFAULT_RULES } from '../src/renderer/src/utils/alertRules'
import { wantsReport } from '../src/renderer/src/utils/ai/htmlReport'

describe('预警规则面板：规则清单与当前命中', () => {
  it('规则条数与 DEFAULT_RULES 一致，且逐条有说明', () => {
    const d = buildAlertPanel(makeStore())
    const lines = d.lines.join('\n')
    expect(lines).toContain(`共 ${DEFAULT_RULES.length} 条规则`)
    expect(lines).toContain('一级心理关注')
    expect(lines).toContain('连续缺勤')
    expect(lines).toContain('阈值可在「设置 → 预警规则」调整')
  })

  it('按严重度分组展示（严重 / 警示 / 提示）', () => {
    const d = buildAlertPanel(makeStore())
    const lines = d.lines.join('\n')
    expect(lines).toContain('【严重】')
    expect(lines).toContain('【警示】')
    expect(lines).toContain('【提示】')
  })

  it('命中的规则带人次与名单（含班级标识），未命中的只列说明', () => {
    // makeStore：丁一有成绩不及格 + 连续缺勤 3 天 → score-failing / attendance-absent 命中
    const d = buildAlertPanel(makeStore())
    const lines = d.lines.join('\n')
    expect(lines).toMatch(/当前命中 \d+ 人（丁一（计算机1班）/)
    expect(lines).toContain('关注等级为一级（L1）且类别为心理')
  })

  it('空 store 不报错，0 条告警', () => {
    const d = buildAlertPanel(emptyStore())
    expect(d.lines.join('\n')).toContain('当前触发 0 条告警')
  })
})

describe('answerQuestion 端到端', () => {
  it('「有哪些预警规则」命中面板意图', () => {
    const a = answerQuestion('有哪些预警规则', makeStore())
    expect(a.plain).toContain('预警规则面板')
    expect(a.plain).toContain('条规则')
  })

  it('「规则是怎么算的」也是面板（不被 alerts 的"风险/异常"截走）', () => {
    const a = answerQuestion('预警规则是怎么算的', makeStore())
    expect(a.plain).toContain('预警规则面板')
  })

  it('「当前有哪些风险」仍是规则告警（alerts），不是面板', () => {
    const a = answerQuestion('当前有哪些风险', makeStore())
    // alerts 输出以「预警规则共触发 N 条」开头；面板输出以「预警规则面板」开头
    expect(a.plain).toContain('共触发')
    expect(a.plain).not.toContain('预警规则面板 · 本机数据算出')
  })

  it('面板行数多 → 报告页可见（模块 2 联动）', () => {
    const a = answerQuestion('有哪些预警规则', makeStore())
    expect(wantsReport({ authority: a.text })).toBe(true)
  })
})
