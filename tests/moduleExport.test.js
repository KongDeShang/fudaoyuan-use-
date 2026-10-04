import { describe, it, expect } from 'vitest'
import { makeStore } from './fixtures/aiStore'
import { buildModuleCsv, buildModuleExport, extractModuleId, MODULE_EXPORT_SPECS } from '../src/renderer/src/utils/ai/moduleExport'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'

describe('moduleExport：模块级导出', () => {
  it('导出成绩记录：表头 + 学生标识 + 字段值', () => {
    const store = makeStore()
    const r = buildModuleCsv(store, 'scores')
    expect(r.ok).toBe(true)
    expect(r.rows).toBeGreaterThan(0)
    const lines = r.csv.split('\n')
    // 表头以「学生标识」开头，成绩列含课程名/分数
    expect(lines[0].startsWith('学生标识,')).toBe(true)
    // 记录行含学生姓名（fixture 学生）与班级（studentLabel 拼接）
    expect(r.csv).toContain('张伟')
    expect(r.csv).toContain('计算机1班')
  })

  it('未知模块如实说明', () => {
    const r = buildModuleCsv(makeStore(), 'nonexistent')
    expect(r.ok).toBe(false)
  })

  it('extractModuleId 长词优先：竞赛获奖 → comp_awards', () => {
    expect(extractModuleId('导出竞赛获奖数据')).toBe('comp_awards')
    expect(extractModuleId('导出成绩数据')).toBe('scores')
    expect(extractModuleId('没有导出意图')).toBeNull()
  })

  it('buildModuleExport：预览 + 全量 CSV 进 cards', () => {
    const d = buildModuleExport(makeStore(), { moduleId: 'attendance' })
    expect(d.lines.join('\n')).toContain('考勤记录 · 模块导出')
    expect(d.lines.join('\n')).toContain('共 ')
    expect(d.cards.length).toBe(1)
    expect(d.cards[0].text).toContain('学生标识')
  })
})

describe('answerQuestion 端到端：导出', () => {
  it('「导出成绩数据」命中模块导出', () => {
    const a = answerQuestion('导出成绩数据', makeStore())
    expect(a.plain).toContain('成绩记录 · 模块导出')
    expect(a.plain).toContain('共 ')
  })
})
