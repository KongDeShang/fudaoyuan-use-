import { describe, it, expect } from 'vitest'
import { detectComplexity, countConditions } from '../src/renderer/src/utils/ai/complexity.js'
import { extractQueryFilters } from '../src/renderer/src/utils/ai/queryFilters.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 复杂问题判定器（阶段 3）—— "值不值得让本地模型真思考一遍"的闸门。
 *
 * 判据是**可复算**的：跨域 / 比较 / 趋势 / 多条件，四选一即算复杂。
 * 这里每条都同时断言 complex 与 reason 里的关键词 —— 只断言布尔值的话，
 * 将来某条规则被悄悄删掉，用例还是绿的。
 */

const cx = (q, ctx) => detectComplexity(q, ctx)

describe('复杂问题判定器', () => {
  it('跨域：一句话命中 ≥2 个意图', () => {
    const r = cx('成绩和考勤怎么样', { ids: ['scores', 'attendance'] })
    expect(r.complex).toBe(true)
    expect(r.reason).toContain('跨域')
    expect(r.reason).toContain('scores')
  })

  it('比较类：对比 / 哪个 / 区别', () => {
    for (const q of ['男生和女生的考勤对比', '哪个班的成绩更好', '计算机1班和2班的区别']) {
      const r = cx(q)
      expect(r.complex, q).toBe(true)
      expect(r.reason, q).toContain('比较')
    }
  })

  it('趋势类：要的是变化而不是当前值', () => {
    for (const q of ['近半年谈话趋势', '这个学期考勤有什么变化', '成绩越来越差了']) {
      const r = cx(q)
      expect(r.complex, q).toBe(true)
      expect(r.reason, q).toContain('趋势')
    }
  })

  it('多条件：≥3 个筛选条件', () => {
    const q = '计算机1班男生近三个月缺勤'
    const filters = extractQueryFilters(q, { students: makeStore().students })
    expect(countConditions(filters)).toBeGreaterThanOrEqual(3)
    const r = cx(q, { filters })
    expect(r.complex).toBe(true)
    expect(r.reason).toContain('多条件')
  })

  it('两个条件**不算**复杂（宁可漏判，不可把秒回问题拖慢）', () => {
    const q = '计算机1班的考勤怎么样'
    const filters = extractQueryFilters(q, { students: makeStore().students })
    expect(countConditions(filters)).toBeLessThan(3)
    expect(cx(q, { filters, ids: ['attendance'] }).complex).toBe(false)
  })

  it('常见简单问法一个都不许判复杂（误判=把秒回拖成十几秒）', () => {
    for (const q of ['这个月考勤怎么样', '一共有多少学生', '谈话和回访情况', '有多少待办任务逾期了']) {
      const a = answerQuestion(q, makeStore())
      const r = cx(q, { ids: a.ids, filters: extractQueryFilters(q, { students: makeStore().students }) })
      expect(r.complex, q + ' → ' + r.reason).toBe(false)
    }
  })

  it('没有入参也不炸（调用点永远给得出东西，但不该靠这个活着）', () => {
    expect(cx('').complex).toBe(false)
    expect(cx(undefined, {}).complex).toBe(false)
    expect(countConditions(null)).toBe(0)
  })

  it('多条维度同时命中时，reason 把它们都说出来', () => {
    const r = cx('近半年男生和女生的考勤对比', { ids: ['students', 'attendance'] })
    expect(r.complex).toBe(true)
    expect(r.reasons.length).toBeGreaterThanOrEqual(3)
    expect(r.reason).toContain('跨域')
    expect(r.reason).toContain('比较')
    expect(r.reason).toContain('趋势')
  })

  it('集成：规则层真的会给多意图问句两个 id（跨域信号不是空想）', () => {
    // 「女生的考勤怎么样」在规则层是 students + attendance **合并作答**（实测）——
    // 判定器吃的就是这个 ids，所以这条把"规则层确实会给出多 id"钉住。
    const a = answerQuestion('女生的考勤怎么样', makeStore())
    expect(a.ids.length).toBeGreaterThanOrEqual(2)
    expect(cx('女生的考勤怎么样', { ids: a.ids }).complex).toBe(true)
  })
})
