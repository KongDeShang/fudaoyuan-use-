import { describe, it, expect } from 'vitest'
import { analyzeRoles } from '../src/renderer/src/utils/ai/roleResolver.js'
import { routeQuestion } from '../src/renderer/src/utils/ai/router.js'
import { ROLE_SEEDS } from './fixtures/aiConversationSeeds.mjs'
import { ROLE_100_CASES } from './fixtures/aiRoleCases.mjs'
import { makeStore } from './fixtures/aiStore.js'

const store = makeStore()

describe('角色与指代解析', () => {
  it('100 条角色/指代专项覆盖完整且问法不重复', () => {
    expect(ROLE_100_CASES).toHaveLength(100)
    expect(new Set(ROLE_100_CASES.map(c => c.q)).size).toBe(100)
  })

  it('100 条专项的核心路由正确率不低于 98%', () => {
    const routeCases = ROLE_100_CASES.filter(c => c.route)
    const misses = []
    for (const c of routeCases) {
      const r = routeQuestion(c.q, {
        store,
        context: c.context || {},
        history: c.history || []
      })
      if (r.route !== c.route) misses.push(`${c.q}: ${c.route} -> ${r.route}`)
    }
    const accuracy = (routeCases.length - misses.length) / routeCases.length
    expect(accuracy, misses.join('\n')).toBeGreaterThanOrEqual(0.98)
  })

  it('100 条专项的澄清对象和指代结果符合目标', () => {
    const misses = []
    for (const c of ROLE_100_CASES) {
      const r = analyzeRoles(c.q, {
        store,
        context: c.context || {},
        history: c.history || []
      })
      if (c.missing && !r.missing.includes(c.missing)) misses.push(`${c.q}: 缺 ${c.missing}，实际 ${r.missing.join(',')}`)
      for (const text of c.normalizedIncludes || []) {
        if (!r.normalized.includes(text)) misses.push(`${c.q}: 应保留/替换为 ${text}，实际 ${r.normalized}`)
      }
      for (const text of c.normalizedExcludes || []) {
        if (r.normalized.includes(text)) misses.push(`${c.q}: 不应保留 ${text}，实际 ${r.normalized}`)
      }
    }
    expect(misses).toEqual([])
  })

  it('30 条角色种子全部达到目标路由', () => {
    const misses = []
    for (const seed of ROLE_SEEDS) {
      const r = routeQuestion(seed.q, { store })
      if (r.route !== seed.expectedRoute) misses.push(`${seed.q}: ${seed.expectedRoute} -> ${r.route}`)
    }
    expect(misses).toEqual([])
  })

  it('“我们班/我的班”有上下文时替换成真实班级', () => {
    const r = analyzeRoles('我们班成绩怎么样', {
      store,
      context: { className: '计算机1班' }
    })
    expect(r.normalized).toBe('计算机1班成绩怎么样')
    expect(r.missing).toEqual([])

    const mine = analyzeRoles('我的班考勤怎么样', {
      store,
      context: { className: '计算机2班' }
    })
    expect(mine.normalized).toBe('计算机2班考勤怎么样')
  })

  it('“你们班/你的班”不假装 AI 有班级', () => {
    for (const q of ['你们班考勤怎么样', '你的班成绩怎么样']) {
      const r = analyzeRoles(q, { store, context: { className: '计算机1班' } })
      expect(r.missing).toContain('class-owner')
    }
  })

  it('“我的学生”是用户工作范围，不要求当前班级', () => {
    const r = analyzeRoles('我的学生里谁需要关注', { store })
    expect(r.missing).toEqual([])
    expect(r.hasMyStudentScope).toBe(true)
  })

  it('“我们一起”是协作，不是班级', () => {
    const r = analyzeRoles('我们一起看成绩和考勤', { store })
    expect(r.hasCollabRef).toBe(true)
    expect(r.missing).toEqual([])
  })

  it('引用文本里的“我/你”不被替换', () => {
    const r = analyzeRoles('「我的班」这句话是什么意思', {
      store,
      context: { className: '计算机1班' }
    })
    expect(r.normalized).toContain('「我的班」')
    expect(r.normalized).not.toContain('「计算机1班」')
  })

  it('“你刚才说的”有助手历史时才算历史已找到', () => {
    const noHistory = analyzeRoles('你刚才说的那个人是谁', { store })
    expect(noHistory.missing).toContain('history')

    const withHistory = analyzeRoles('你刚才说的那个人是谁', {
      store,
      history: [{ role: 'assistant', content: '张伟最近缺勤。' }]
    })
    expect(withHistory.missing).not.toContain('history')
    expect(withHistory.historyRef).toBe('assistant')
  })

  it('“我刚才问的”只认上一轮用户消息，不认当前这条', () => {
    const r = analyzeRoles('我刚才问的是哪个班', { store })
    expect(r.missing).toContain('history')
  })
})
