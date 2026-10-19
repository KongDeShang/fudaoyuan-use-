import { describe, it, expect } from 'vitest'
import { buildFailureGuide, countQuestions, findUnresolvedClass } from '../src/renderer/src/utils/ai/failureGuide.js'
import { FAILURE_CODES } from '../src/renderer/src/utils/ai/failureReason.js'
import { FAILURE_100_CASES } from './fixtures/aiFailureCases.mjs'
import { makeStore } from './fixtures/aiStore.js'

const store = makeStore()
const GENERIC = [
  '这个问题我暂时还答不了',
  '我能直接答本机数据',
  '问具体些更好答',
  '点下面的快捷按钮'
]

describe('B2 失败引导：100 条失败/低置信专项', () => {
  it('100 条问法唯一，覆盖全部失败类型', () => {
    expect(FAILURE_100_CASES).toHaveLength(100)
    expect(new Set(FAILURE_100_CASES.map(c => c.q)).size).toBe(100)
    const codes = new Set(FAILURE_100_CASES.map(c => c.code))
    for (const code of [
      FAILURE_CODES.capabilityGap,
      FAILURE_CODES.missingContext,
      FAILURE_CODES.unparsed,
      FAILURE_CODES.studentNotFound,
      FAILURE_CODES.classNotFound,
      FAILURE_CODES.dataEmpty,
      FAILURE_CODES.modelNotReady,
      FAILURE_CODES.toolFailed,
      FAILURE_CODES.timeout,
      FAILURE_CODES.securityBlocked
    ]) expect(codes.has(code), code).toBe(true)
  })

  it('每条都引用用户对象/主题，且给一个下一步；不再背能力清单', () => {
    const misses = []
    for (const c of FAILURE_100_CASES) {
      const guide = buildFailureGuide({
        code: c.code,
        question: c.q,
        store,
        missing: c.missing
      })
      if (!c.must.some(word => guide.text.includes(word))) {
        misses.push(`${c.q}: 没有引用 ${c.must.join('/')} -> ${guide.text}`)
      }
      if (!(guide.alternative || guide.question || guide.action?.type !== 'none')) {
        misses.push(`${c.q}: 没有下一步`)
      }
      if (countQuestions(guide.text) > 1) misses.push(`${c.q}: 追问超过一个`)
      for (const phrase of GENERIC) {
        if (guide.text.includes(phrase)) misses.push(`${c.q}: 仍出现「${phrase}」`)
      }
    }
    expect(misses).toEqual([])
  })

  it('对象优先级：用户明确说出 > 当前上下文', () => {
    const explicit = buildFailureGuide({
      code: FAILURE_CODES.capabilityGap,
      question: '李四的奖学金情况',
      store,
      context: { studentName: '张伟', className: '计算机1班' }
    })
    expect(explicit.acknowledge).toContain('李四')
    expect(explicit.acknowledge).not.toContain('张伟')

    const contextual = buildFailureGuide({
      code: FAILURE_CODES.dataEmpty,
      question: '这个学生的社会资助记录',
      store,
      context: { studentName: '王芳' }
    })
    expect(contextual.acknowledge).toContain('王芳')
  })

  it('缺条件时只问一个关键问题', () => {
    for (const missing of ['student', 'class', 'class-owner', 'history', 'question']) {
      const guide = buildFailureGuide({
        code: FAILURE_CODES.missingContext,
        question: '帮我查一下',
        store,
        missing
      })
      expect(guide.question, missing).toBeTruthy()
      expect(countQuestions(guide.text), missing).toBe(1)
    }
  })

  it('不存在的班级能被识别，但“在哪个班”这种档案字段问法不误判', () => {
    expect(findUnresolvedClass('计算机9班的成绩', store)).toBe('计算机9班')
    expect(findUnresolvedClass('张伟在哪个班', store)).toBe('')
    expect(findUnresolvedClass('这个班成绩怎么样', store)).toBe('')
  })
})
