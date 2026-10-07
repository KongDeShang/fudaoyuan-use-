import { describe, it, expect } from 'vitest'
import { normalizeSchedule } from '../src/renderer/src/utils/normalize/schedule.js'
import * as normalizeIndex from '../src/renderer/src/utils/normalize/index.js'

/**
 * 日程的写入规范化。
 *
 * 这个函数存在的理由是**增改同一条路**：原先新增走 `push({id, ...data})`、
 * 编辑走 `Object.assign(record, data)`，字段集只要有一处对不上就只在其中一条
 * 路上出问题。下面每一组都对着一个具体的后果。
 */
describe('normalizeSchedule —— 字段收敛', () => {
  it('只留日程该有的那几个键，表单传来的杂键不落地', () => {
    const out = normalizeSchedule({
      title: '秋季运动会', category: '学校活动',
      startDate: '2026-10-15', endDate: '2026-10-16', notes: '田径项目',
      __whatever: 'x'
    })
    expect(Object.keys(out).sort()).toEqual(['category', 'endDate', 'notes', 'startDate', 'title'])
  })

  it('首尾空白去掉；分类为空时落到「其他」，不写空串', () => {
    const out = normalizeSchedule({ title: '  期中考试周 ', category: '   ', notes: '  ' })
    expect(out.title).toBe('期中考试周')
    expect(out.category).toBe('其他')
    expect(out.notes).toBe('')
  })

  it('没填结束日 = 开始日（一天的事），而不是空串', () => {
    const out = normalizeSchedule({ title: 'x', startDate: '2026-10-05', endDate: '' })
    expect(out.endDate).toBe('2026-10-05')
  })

  it('id 有就原样带回（新增补过、编辑用它定位），没有就不编一个出来', () => {
    expect(normalizeSchedule({ id: 'node_1', title: 'x' }).id).toBe('node_1')
    expect(normalizeSchedule({ title: 'x' }).id).toBeUndefined()
  })
})

describe('normalizeSchedule —— 日期串的认与不认', () => {
  it('认 YYYY-MM-DD，去掉首尾空白后仍然认', () => {
    expect(normalizeSchedule({ startDate: ' 2026-10-05 ' }).startDate).toBe('2026-10-05')
  })

  it('不认的写法一律清成空串，不原样存进库里', () => {
    // 这些值躺在库里不会被任何一处报错，只会让字符串比较下的排序/逾期/日历
    // 静静地给出错的答案（'2026/10/5' 永远排在 '2026-10-05' 之后）
    for (const bad of ['2026/10/5', '2026-1-5', '十月五日', '20261005', 'x']) {
      expect(normalizeSchedule({ startDate: bad }).startDate, bad).toBe('')
    }
  })

  it('看着像日期但不存在的（2月30日）不算 —— Date 会把它顺延到 3 月', () => {
    expect(normalizeSchedule({ startDate: '2026-02-30' }).startDate).toBe('')
    expect(normalizeSchedule({ startDate: '2026-02-29' }).startDate).toBe('') // 2026 不是闰年
    expect(normalizeSchedule({ startDate: '2024-02-29' }).startDate).toBe('2024-02-29') // 2024 是
  })

  it('没有开始日时结束日也留空（不能凭空造出一个区间）', () => {
    const out = normalizeSchedule({ title: 'x', endDate: '2026-10-05' })
    expect(out.startDate).toBe('')
    expect(out.endDate).toBe('')
  })
})

describe('normalizeSchedule —— 老记录的 date 在编辑这一刻落定', () => {
  it('只有 date 的老记录：读进 startDate / endDate', () => {
    const out = normalizeSchedule({ id: 'node_old', title: '国庆假期', date: '2026-10-01' })
    expect(out.startDate).toBe('2026-10-01')
    expect(out.endDate).toBe('2026-10-01')
  })

  it('写回去的时候不再带 date —— 否则一条记录会同时有三个日期字段', () => {
    const out = normalizeSchedule({ title: '国庆假期', date: '2026-10-01', startDate: '2026-10-01' })
    expect(out.date).toBeUndefined()
    expect('date' in out).toBe(false)
  })

  it('自己的开始日优先于旧的 date', () => {
    const out = normalizeSchedule({ date: '2026-10-01', startDate: '2026-10-03' })
    expect(out.startDate).toBe('2026-10-03')
  })
})

describe('normalizeSchedule —— 导出与接线', () => {
  it('从 normalize 的入口能取到（页面只 import 一处）', () => {
    expect(typeof normalizeIndex.normalizeSchedule).toBe('function')
    expect(normalizeIndex.normalizeSchedule).toBe(normalizeSchedule)
  })

  it('不是对象也不抛：null / 字符串 / undefined', () => {
    for (const input of [null, undefined, 'x', 42]) {
      expect(() => normalizeSchedule(input)).not.toThrow()
      expect(normalizeSchedule(input).title).toBe('')
    }
  })

  it('幂等：规范化过的记录再规范化一次结果不变', () => {
    const once = normalizeSchedule({ title: ' 秋季运动会 ', date: '2026-10-15', category: '' })
    expect(normalizeSchedule({ ...once, id: 'node_1' })).toEqual({ ...once, id: 'node_1' })
  })
})
