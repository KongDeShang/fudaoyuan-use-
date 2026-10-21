import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/ai-core/answer'
import { makeStore } from './fixtures/aiStore'

/**
 * 常见口语别名（M3 后体验补丁）：
 * 用户不会按词表说话；「挂了几个人」「今天谁没来」「排名前十」必须落到
 * 成绩/考勤，而不是落到 help。这里只钉最终答案归属，不重算业务数字。
 */
describe('AI 口语别名', () => {
  const store = makeStore()

  it('「这个班挂了几个人」→ 成绩', () => {
    const a = answerQuestion('这个班挂了几个人', store, { context: { className: '计算机1班' } })
    expect(a.id).toBe('scores')
    expect(a.ids).toContain('scores')
  })

  it('「全年级排名前十」→ 成绩排名', () => {
    const a = answerQuestion('全年级排名前十', store)
    expect(a.id).toBe('scores')
    expect(a.text).toContain('排名')
  })

  it('「两个班成绩对比」先问哪两个班，而不是甩 help', () => {
    const a = answerQuestion('两个班成绩对比一下', store)
    expect(a.text).toContain('哪两个班')
    expect(a.clarify).toBe(true)
  })

  it('「这个班怎么样」先问具体班级', () => {
    const a = answerQuestion('这个班怎么样', store)
    expect(a.text).toContain('哪一班')
    expect(a.clarify).toBe(true)
  })

  it('「今天谁没来」→ 考勤', () => {
    const a = answerQuestion('今天谁没来', store)
    expect(a.id).toBe('attendance')
    expect(a.ids).toContain('attendance')
  })
})
