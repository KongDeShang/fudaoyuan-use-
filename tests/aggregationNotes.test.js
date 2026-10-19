import { describe, it, expect } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'
import {
  buildScores,
  buildStudents,
  smallSampleNote
} from '../src/renderer/src/utils/ai/answerBuilders.js'

describe('聚合统计的小样本与完整性提示', () => {
  it('小样本提醒不改数字，只说比例波动大', () => {
    expect(smallSampleNote(4, '条成绩记录')).toBe(
      '这个样本较少（4 条成绩记录），比例波动会比较大，建议先看名单。'
    )
    expect(smallSampleNote(5, '条成绩记录')).toBe('')
    expect(smallSampleNote(0, '条成绩记录')).toBe('')
  })

  it('成绩样本少于 5 条时提示，不改变及格率', () => {
    const store = makeStore()
    const d = buildScores(store, { filters: {} })
    expect(d.lines.join('\n')).toContain('这个样本较少（4 条成绩记录）')
    expect(d.lines.join('\n')).toContain('及格率')
  })

  it('学生样本少于 10 人时提示', () => {
    const d = buildStudents(makeStore(), { filters: {} })
    expect(d.lines.join('\n')).toContain('这个样本较少（4 名学生）')
  })

  it('成绩缺分数时说明未纳入统计', () => {
    const store = makeStore()
    store.scores.push({
      id: 'sc-missing',
      studentId: 's1',
      studentName: '张伟',
      subject: '线性代数',
      score: '',
      fullScore: 100
    })
    const d = buildScores(store, { filters: {} })
    expect(d.lines.join('\n')).toContain('另有 1 条成绩没有分数，未纳入统计。')
  })

  it('没有不及格时直接说“没有发现”，不硬加通用建议', () => {
    const store = makeStore()
    store.scores = store.scores.map(s => ({ ...s, score: 90 }))
    const d = buildScores(store, { filters: {} })
    const text = d.lines.join('\n')
    expect(text).toContain('没有不及格记录')
    expect(text).not.toMatch(/建议加强管理|建议持续关注|进一步加强/)
  })
})
