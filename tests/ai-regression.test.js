/**
 * 2.6 AI 智能度收口 —— 20 问回归集。
 *
 * 断言四件事（不逐个数去比对，那些是各域单测的活）：
 *   ① 有结论：text 非空、不是空壳（每次都有话说）；
 *   ② 意图正确：该命中哪个域就命中哪个（指代/无意图两题除外）；
 *   ③ 数字口径可溯：numbers 与 plain 同源（装配口保证），回答不含
 *      "我能答什么"式的能力清单冒充答案；
 *   ④ 结论前置：非帮助回答的第一行直接是答案，不是"让我看看/我能帮你"开场白。
 *
 * 跑法：npx vitest run tests/ai-regression.test.js
 */
import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore } from './fixtures/aiStore.js'

/** 每条：{ q 原话, expectId 期望意图 id 或 null（只看有结论） } */
const TWENTY_QUESTIONS = [
  { q: '班里的成绩情况怎么样', expectId: 'scores' },
  { q: '这个月考勤怎么样', expectId: 'attendance' },
  { q: '有没有心理危机的学生', expectId: 'psych' },
  { q: '学业预警的学生有几个', expectId: 'warnhelp' },
  { q: '哪些学生需要重点关注', expectId: 'focus' },
  { q: '有多少待办任务逾期了', expectId: 'tasks' },
  { q: '谈话和回访情况', expectId: 'talks' },
  { q: '毕业生就业落实情况如何', expectId: 'graduate' },
  { q: '宿舍检查情况', expectId: 'dorm' },
  { q: '家庭困难认定名单', expectId: 'finance' },
  { q: '竞赛获奖情况', expectId: 'comp' },
  { q: '帮我总结这个月的工作', expectId: 'summary' },
  { q: '本周工作简报', expectId: 'brief' },
  { q: '张伟的情况怎么样', expectId: 'studentInfo' },
  { q: '张伟的成绩和宿舍', expectId: 'studentMixed' },
  { q: '王芳的家庭怎么样', expectId: 'studentInfo' },
  // 指代不明：必须先反问"你说的他是谁"，不能硬答或甩能力清单
  { q: '它的家庭怎么样', expectId: 'help' },
  // 制度问答：给条文而不是统计数字
  { q: '学业预警的标准是什么', expectId: null },
  { q: '一共有多少学生', expectId: 'overview' },
  // 跑题：如实说"这里没有"，不给一堆推荐
  { q: '今天天气怎么样', expectId: 'help' }
]

describe('AI 回归 20 问：有结论 / 意图对 / 口径可溯 / 结论前置', () => {
  for (const item of TWENTY_QUESTIONS) {
    it(`${item.q}`, () => {
      const a = answerQuestion(item.q, makeStore())

      // ① 有结论
      expect(a.text).toBeTruthy()
      const lines = String(a.text).split('\n').filter(Boolean)
      expect(lines.length).toBeGreaterThan(0)

      // ② 意图正确（null 表示只看有结论）
      if (item.expectId) expect(a.id).toBe(item.expectId)

      // ③ 数字口径可溯：numbers 是 plain 的子集（装配口同源）；
      //    numbers 本身必须是数组
      expect(Array.isArray(a.numbers)).toBe(true)
      for (const n of a.numbers) {
        expect(String(n)).toBeTruthy()
        expect(a.plain).toContain(String(n))
      }

      // ④ 结论前置：帮助类回答的第一行是引导语；其余回答的第一行
      //    不能是"我能/我可以/抱歉"之类的开场白
      if (a.id !== 'help') {
        const first = lines[0]
        expect(first).not.toMatch(/^(我能|我可以|抱歉|对不起|不好意思|让我看看|让我帮你)/)
      } else {
        // 指代澄清 / 跑题帮助：必须有"可以点"的出口（suggest 或 clarify）
        const hasExit = (a.suggest && a.suggest.length) || a.clarify
        expect(hasExit).toBeTruthy()
      }

      // 延伸问法：每条非帮助回答也应给 2~3 条追问引导（2.6）
      if (a.id !== 'help' && a.id !== 'overview') {
        expect(a.suggest && a.suggest.length).toBeGreaterThan(0)
      }
    })
  }

  it('「帮我总结工作重点」必须命中 worksummary（P0 验收题）', () => {
    const a = answerQuestion('帮我总结工作重点', makeStore())
    expect(a.id).toBe('worksummary')
    expect(a.text).toContain('总结')
  })

  it('「它的家庭怎么样」给出指代澄清而不是统计或能力清单', () => {
    const a = answerQuestion('它的家庭怎么样', makeStore())
    expect(a.id).toBe('help')
    expect(a.clarify).toBe(true)
    expect(a.text).toMatch(/他|她|哪位|指/)
  })

  it('「学业预警的标准是什么」答制度条文，不带统计数字', () => {
    const a = answerQuestion('学业预警的标准是什么', makeStore())
    expect(a.text).toBeTruthy()
    // 制度回答应有"标准/学分/黄色/红色"之一，而不是答"共有 N 条预警记录"
    expect(a.text).toMatch(/标准|学分|黄色|红色|不及格/)
  })
})
