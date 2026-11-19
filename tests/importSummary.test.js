import { describe, it, expect } from 'vitest'
import { autoMatchStats, skipReasonBreakdown } from '../src/renderer/src/utils/importSummary.js'

/**
 * 导入摘要的纯计算（「最后一厘米」批次 6.1 / 6.2）。
 */
describe('autoMatchStats：对列自动匹配统计', () => {
  it('自动认出（精确/常用叫法/记住的叫法）计入 auto，未指向字段的计 pending', () => {
    const stats = autoMatchStats([
      { field: 'name', mappedBy: 'exact' },
      { field: 'studentNo', mappedBy: 'contains' },
      { field: 'phone', mappedBy: 'remembered' },
      { field: 'custom', mappedBy: 'manual' },   // 手动指认：不算自动
      { field: '', mappedBy: '' },               // 待确认
      { field: '', mappedBy: '' }
    ])
    expect(stats).toEqual({ auto: 3, pending: 2 })
  })

  it('空输入不抛', () => {
    expect(autoMatchStats(null)).toEqual({ auto: 0, pending: 0 })
    expect(autoMatchStats([])).toEqual({ auto: 0, pending: 0 })
  })
})

describe('skipReasonBreakdown：跳过原因分布', () => {
  it('按数量降序分桶，超出的并成「其他」', () => {
    const rows = [
      { reason: '缺少必填字段' },
      { reason: '缺少必填字段' },
      { reason: '缺少必填字段' },
      { reason: '班级不一致' },
      { reason: '班级不一致' },
      { reason: '学号重复' },
      { reason: '学号重复' }
    ]
    expect(skipReasonBreakdown(rows, 2)).toEqual([
      '缺少必填字段 3 行',
      '班级不一致 2 行',
      '其他 2 行'
    ])
  })

  it('空原因归「其他」；空输入返回空数组', () => {
    expect(skipReasonBreakdown([{ line: 3 }], 3)).toEqual(['其他 1 行'])
    expect(skipReasonBreakdown([])).toEqual([])
    expect(skipReasonBreakdown(null)).toEqual([])
  })
})
