import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { planConversation, renderReply, isRejectingSuggestion, replyPlanIssues } from '../src/renderer/src/utils/ai/conversationDirector.js'
import { guardStyle, styleViolations, countQuestions } from '../src/renderer/src/utils/ai/styleGuard.js'
import { buildCasualPrompt } from '../src/renderer/src/utils/ai/chatSession.js'
import { makeStore } from './fixtures/aiStore.js'

const store = makeStore()

function dataAnswer(routeDecision, text, id = 'scores') {
  return { id, text, suggest: [{ label: '看详情', text: '详细记录有哪些' }], routeDecision }
}

describe('B3 自然表达与会话策略', () => {
  it('工程词和客服腔被清掉，事实不动', () => {
    const raw = '本机数据共 3 条。规则引擎已核对，权威结论如下。很高兴为您服务。还需要我做什么吗？'
    const r = guardStyle(raw)
    expect(r.text).toContain('工作台里的记录共 3 条')
    expect(r.text).toContain('这份结果如下')
    expect(r.text).not.toContain('本机数据')
    expect(r.text).not.toContain('规则引擎')
    expect(r.text).not.toContain('很高兴为您服务')
    expect(r.text).not.toContain('还需要我做什么')
    expect(styleViolations(r.text)).toEqual([])
  })

  it('清掉“帮你梳理查询步骤”“还有其他问题”这类客服式收尾', () => {
    const raw = '这个要回工作台查。需要我帮你梳理一下查询的步骤吗？需要我帮你定位入口吗？如果还有其他问题，也可以随时告诉我。'
    const r = guardStyle(raw)
    expect(r.text).toBe('这个要回工作台查。')
    expect(r.text).not.toContain('梳理')
    expect(r.text).not.toContain('定位')
    expect(r.text).not.toContain('还有其他问题')
    expect(guardStyle('先说结论。（若需调整语气可再沟通）').text).toBe('先说结论。')
  })

  it('数据回答会有一句自然承接，模型回答不硬加前缀', () => {
    const decision = { route: 'rule-query', objects: { className: '计算机1班' } }
    const answer = dataAnswer(decision, '已录入 4 条成绩，平均得分率 71.9%。')
    const plan = planConversation({ routeDecision: decision, answer })
    const shown = renderReply(answer.text, { ...plan, id: answer.id }, [], 1)
    expect(shown).toMatch(/^(我看了一下|查到了|帮你理了一下|简单说|这边看到|先说结论)，/)

    const modelShown = renderReply('已录入 4 条成绩，平均得分率 71.9%。', {
      ...plan,
      id: 'ragAnswer',
      viaModel: true
    }, [], 1)
    expect(modelShown).toBe('已录入 4 条成绩，平均得分率 71.9%。')
  })

  it('连续 30 轮里，任意五轮不重复同一种数据开场', () => {
    const decision = { route: 'rule-query', objects: { className: '计算机1班' } }
    const history = []
    const openings = []
    for (let i = 0; i < 30; i += 1) {
      const answer = dataAnswer(decision, `共 ${i + 1} 条记录。`)
      const plan = planConversation({ routeDecision: decision, answer, history })
      const shown = renderReply(answer.text, { ...plan, id: answer.id }, history, i)
      const opening = shown.split('，')[0] + '，'
      openings.push(opening)
      history.push({ role: 'assistant', authority: shown })
    }
    expect(new Set(openings).size).toBeGreaterThanOrEqual(5)
    for (let i = 5; i < openings.length; i += 1) {
      expect(openings.slice(i - 5, i), `第 ${i + 1} 轮重复开场`).not.toContain(openings[i])
    }
  })

  it('失败回答也会换一种接法，不连续复读“我没完全接住”', () => {
    const first = renderReply('我没完全接住「上次那个事」。\n这句话还差一个对象。', { speechAct: 'repair' }, [], 0)
    const second = renderReply('我没完全接住「上次那个事」。\n这句话还差一个对象。', { speechAct: 'repair' }, [
      { role: 'assistant', authority: first }
    ], 1)
    expect(first).not.toBe(second)
  })

  it('每条回答最多一个问句与一个下一步', () => {
    const decision = { route: 'rule-query', objects: { className: '计算机1班' } }
    const answer = dataAnswer(decision, '平均得分率 71.9%。', 'scores')
    const plan = planConversation({ routeDecision: decision, answer })
    expect(replyPlanIssues(answer.text, plan)).toEqual([])
    expect(countQuestions(renderReply(answer.text, { ...plan, id: answer.id }, [], 0))).toBe(0)
    expect(countQuestions('我没接住「这个班呢？」\n你想查哪一类？')).toBe(1)
  })

  it('用户明确拒绝建议后不再重复推荐', () => {
    expect(isRejectingSuggestion('不用了')).toBe(true)
    expect(isRejectingSuggestion('先不用')).toBe(true)
    expect(isRejectingSuggestion('那个学生最近怎么样')).toBe(false)
  })

  it('“你可以干什么”等口语能力问法也能直接答', () => {
    for (const q of ['你可以干什么', '你都可以干什么', '你会干啥']) {
      const a = answerQuestion(q, store)
      expect(a.id, q).toBe('capability')
      expect(a.text, q).toContain('学生档案')
      expect(a.text, q).not.toContain('本机数据')
    }
  })

  it('自由对话 prompt 要求像同事说话，并给不知道时的出口', () => {
    const prompt = buildCasualPrompt('我该怎么带这个班')
    expect(prompt).toContain('熟悉学生工作的同事')
    expect(prompt).toContain('先接住问题，再按需要给结论')
    expect(prompt).toContain('不知道就直说')
    expect(prompt).toContain('不要编造学生、班级、数字或记录')
  })
})
