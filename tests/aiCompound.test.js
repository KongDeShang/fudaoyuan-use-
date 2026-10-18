import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { buildHelp } from '../src/renderer/src/utils/ai/answerBuilders'
import { splitQuestionClauses, findUncoveredClauses } from '../src/renderer/src/utils/ai/compoundQuestion'
import { makeStore } from './fixtures/aiStore'

const matches = (clause) => /成绩|考勤/.test(clause)

describe('复合问题：先答能答的，再说明缺什么', () => {
  it('「成绩和考勤都怎么样」拆成两段，两边都能答', () => {
    expect(splitQuestionClauses('成绩和考勤都怎么样', matches)).toEqual(['成绩', '考勤都怎么样'])
    expect(findUncoveredClauses('成绩和考勤都怎么样', matches)).toEqual([])
  })

  it('只有一部分能答时，未覆盖的小句单独返回', () => {
    expect(findUncoveredClauses('成绩怎么样，顺便看看天气', matches)).toEqual(['看看天气'])
  })

  it('简单问题不触发复合提示', () => {
    expect(findUncoveredClauses('成绩怎么样', matches)).toEqual([])
  })

  it('真实回答里先给成绩，再点出没接住的那一小段', () => {
    const a = answerQuestion('成绩怎么样，顺便看看天气', makeStore())
    expect(a.ids || [a.id]).toContain('scores')
    expect(a.text).toContain('另外')
    expect(a.text).toContain('看看天气')
    expect(a.text).toContain('先答了上面能答的')
  })
})

describe('基础问题与兜底不再堆能力清单', () => {
  it('「你能干什么」保持简短、秒回，不落 help', () => {
    const a = answerQuestion('你能干什么', makeStore())
    expect(a.id).toBe('capability')
    expect(a.text).toContain('统计')
    expect(a.text.split('\n').length).toBeLessThanOrEqual(3)
    expect(a.text).not.toContain('升级')
  })

  it('跑题兜底仍保留「还答不了 / 我能直接答」，但不堆长清单', () => {
    const d = buildHelp()
    expect(d.lines).toHaveLength(2)
    expect(d.lines.join('')).toContain('还答不了')
    expect(d.lines.join('')).toContain('我能直接答')
    expect(d.lines.join('')).not.toContain('升级')
  })
})
