import { describe, it, expect } from 'vitest'
import {
  employmentStats,
  isEmployed,
  NOT_EMPLOYED_STATUSES
} from '../src/renderer/src/utils/graduateStats.js'

const g = (status) => ({ studentName: '某人', status })

describe('就业统计', () => {
  it('落实率 = 非「待就业/未就业」的记录数 ÷ 全部记录数', () => {
    // 10 条里 2 条未落实 → 80%
    const list = [
      ...Array(5).fill(0).map(() => g('已签约')),
      g('升学'), g('创业'), g('灵活就业'),
      g('待就业'), g('未就业')
    ]
    const s = employmentStats(list)
    expect(s.total).toBe(10)
    expect(s.signed).toBe(5)
    expect(s.pending).toBe(1)   // 只数「待就业」，不含「未就业」
    expect(s.employed).toBe(8)
    expect(s.rate).toBe(80)
  })

  it('空表 → 0%，不是 NaN', () => {
    const s = employmentStats([])
    expect(s).toEqual({ total: 0, signed: 0, pending: 0, employed: 0, rate: 0 })
    expect(Number.isNaN(s.rate)).toBe(false)
  })

  it('取整用四舍五入（3 条里 2 条落实 → 67%）', () => {
    expect(employmentStats([g('已签约'), g('升学'), g('待就业')]).rate).toBe(67)
  })

  it('非数组入参不炸', () => {
    for (const input of [null, undefined, 'x', 7]) {
      expect(employmentStats(input).total).toBe(0)
    }
  })

  it('缺字段的记录按"已落实"计 —— 这是刻意的黑名单写法，不是漏写', () => {
    // 判据是"状态**不是**待就业/未就业"，所以空状态、将来新增的取值都算落实。
    // 这条测试用来固定这个口径：想改成白名单（只认已知的几个已落实状态）
    // 属于业务决策，得连着 AI 的答句口径一起改，不能顺手改。
    expect(isEmployed(undefined)).toBe(true)
    expect(isEmployed('')).toBe(true)
    expect(isEmployed('暂不就业')).toBe(true)
    expect(NOT_EMPLOYED_STATUSES).toEqual(['待就业', '未就业'])
  })
})
