import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'

/**
 * AI 澄清追问（模块 D）
 *
 * 不写全名的问法（「杨同学最近怎么样」）：
 *   · 同姓只有一位 → 直接当全名查学生档案；
 *   · 同姓多位 → 不猜，把候选人列成可点的问法（澄清），而不是甩通用清单。
 */

function twoYangStore() {
  return {
    students: [
      { id: 'a', name: '杨杰', class: '24机械1班', gender: '男', phone: '13800000001' },
      { id: 'b', name: '杨彬', class: '24机械2班', gender: '男', phone: '13800000002' }
    ],
    scores: [], talks: [], tasks: [], warnhelp: [], focus: [],
    psych: [], attendance: [], graduate: [], dorm: [], leave: [],
    pcontact: [], discipline: [], honor: [], finance: [], party: [],
    org: [], safety: [], comp_awards: [], comp_works: [], stay: [],
    meetings: [], node: [], alumni: [], logs: [], drafts: []
  }
}

function singleYangStore() {
  return {
    students: [
      { id: 'a', name: '杨杰', class: '24机械1班', gender: '男', phone: '13800000001' }
    ],
    scores: [], talks: [], tasks: [], warnhelp: [], focus: [],
    psych: [], attendance: [], graduate: [], dorm: [], leave: [],
    pcontact: [], discipline: [], honor: [], finance: [], party: [],
    org: [], safety: [], comp_awards: [], comp_works: [], stay: [],
    meetings: [], node: [], alumni: [], logs: [], drafts: []
  }
}

describe('AI 澄清追问（模块 D）', () => {
  it('同姓唯一时「X同学」直接按该学生档案回答', () => {
    const store = singleYangStore()
    const r = answerQuestion('杨同学的情况怎么样', store, {})
    expect(r.text).toContain('杨杰')
  })

  it('同姓多人时不猜：返回澄清 + 候选人可点问法', () => {
    const store = twoYangStore()
    const r = answerQuestion('杨同学最近怎么样', store, {})
    expect(r.id).toBe('help')
    expect(r.clarify).toBe(true)
    const texts = (r.suggest || []).map(q => q.text)
    expect(texts).toContain('杨杰的情况怎么样')
    expect(texts).toContain('杨彬的情况怎么样')
  })

  it('不含姓氏的「同学」句不误触发（没有同姓候选则不澄清）', () => {
    const store = twoYangStore()
    const r = answerQuestion('哪个同学成绩最好', store, {})
    expect(r.id).not.toBe('help') // 至少不该落到"按姓 X 查学生"的澄清
  })
})
