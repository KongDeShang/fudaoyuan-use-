import { describe, it, expect } from 'vitest'
import { routeQuestion } from '../src/renderer/src/utils/ai/router.js'
import { makeStore } from './fixtures/aiStore.js'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const store = makeStore()
const root = dirname(fileURLToPath(import.meta.url))

describe('routeQuestion 轻量路由', () => {
  it('问候、能力、感谢和收尾走 answer，并给出直接回复', () => {
    for (const q of ['你好', '早上好', '你能干什么', '你会什么', '谢谢', '先这样']) {
      const r = routeQuestion(q, { store })
      expect(r.route, q).toBe('answer')
      expect(r.confidence, q).toBe('high')
      expect(r.directReply, q).toBeTruthy()
    }
  })

  it('固定统计和事实查询走 rule-query', () => {
    for (const q of ['我带了几个班', '张伟的电话', '计算机1班成绩怎么样', '本月考勤怎么样']) {
      const r = routeQuestion(q, { store })
      expect(r.route, q).toBe('rule-query')
      expect(r.confidence, q).not.toBe('low')
    }
  })

  it('写操作单独成路，查询句不会被误判成写操作', () => {
    const writes = ['帮我记一次谈话：张伟，今天聊了30分钟', '给张伟加重点关注', '新建待办：周五前联系张伟家长', '把张伟电话改成 13800000000']
    for (const q of writes) expect(routeQuestion(q, { store }).route, q).toBe('write')
    expect(routeQuestion('张伟请假到什么时候', { store }).route).toBe('rule-query')
  })

  it('缺上下文只走 clarify，并只缺一个关键条件', () => {
    const r1 = routeQuestion('这个班成绩怎么样', { store })
    expect(r1.route).toBe('clarify')
    expect(r1.missing).toEqual(['class'])
    expect(r1.directReply).toContain('哪个班')

    const r2 = routeQuestion('他最近怎么样', { store })
    expect(r2.route).toBe('clarify')
    expect(r2.missing).toEqual(['student'])

    const r3 = routeQuestion('帮我查一下', { store })
    expect(r3.route).toBe('clarify')
    expect(r3.missing).toEqual(['question'])
  })

  it('有上下文时替换指代，不再重复追问', () => {
    const r = routeQuestion('这个班成绩怎么样', {
      store,
      context: { className: '计算机1班', semesterLabel: '2025-2026-1' }
    })
    expect(r.route).toBe('rule-query')
    expect(r.objects.className).toBe('计算机1班')
    expect(r.missing).toEqual([])
  })

  it('比较、趋势和多条件问题进入 pra', () => {
    for (const q of ['对比计算机1班和计算机2班的成绩', '这学期成绩比上学期好吗', '按班级、性别和考勤看谁需要关注']) {
      expect(routeQuestion(q, { store }).route, q).toBe('pra')
    }
  })

  it('每条决策都带 reasons 和预算，便于测试和排查', () => {
    const r = routeQuestion('计算机1班成绩怎么样', { store })
    expect(r.reasons.length).toBeGreaterThan(0)
    expect(r.budget.firstFeedbackMs).toBeGreaterThan(0)
    expect(r.budget.totalMs).toBeGreaterThanOrEqual(r.budget.firstFeedbackMs)
  })

  it('礼貌前缀不会被“麻烦”误判成情绪', () => {
    const r = routeQuestion('麻烦问一下，计算机1班成绩怎么样', { store })
    expect(r.route).toBe('rule-query')
    expect(r.intent).toBe('data-query')
  })

  it('礼貌后缀不会破坏模糊追问', () => {
    expect(routeQuestion('那个学生，谢谢', { store }).route).toBe('clarify')
    expect(routeQuestion('对比一下，谢谢', { store }).route).toBe('clarify')
    expect(routeQuestion('帮我查一下呢？', { store }).route).toBe('clarify')
  })

  it('模型状态问法稳定进入失败/状态路径', () => {
    expect(routeQuestion('模型还没好吗', { store }).route).toBe('fallback')
    expect(routeQuestion('模型卡住了怎么办', { store }).route).toBe('fallback')
  })
})

describe('chatSession 接线', () => {
  it('先路由再作答，并把 routeDecision 写到消息与埋点', () => {
    const src = readFileSync(join(root, '../src/renderer/src/utils/ai/chatSession.js'), 'utf8')
    expect(src).toContain('routeQuestion')
    expect(src).toContain('routeDecision')
    expect(src.indexOf('routeQuestion')).toBeLessThan(src.indexOf('answerQuestion(askText'))
  })
})
