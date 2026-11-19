import { describe, it, expect } from 'vitest'
import { pushEtaSample, estimateEtaSeconds, formatEtaText } from '../src/renderer/src/utils/downloadEta.js'

/**
 * 下载预计剩余（「最后一厘米」批次 5.1）。
 * 锁两件事：算得对（10 秒窗口平均速度）+ 数据不够时**不要瞎猜**（返回 null）。
 */
describe('pushEtaSample：10 秒滑动窗口', () => {
  it('只保留窗口内的样本', () => {
    const list = [
      { t: 1000, received: 0 },
      { t: 5000, received: 100 },
      { t: 12000, received: 200 }
    ]
    const next = pushEtaSample(list, { t: 21000, received: 300 })
    expect(next).toEqual([{ t: 12000, received: 200 }, { t: 21000, received: 300 }])
  })

  it('脏样本不并入', () => {
    expect(pushEtaSample([], { t: NaN, received: 1 })).toEqual([])
    expect(pushEtaSample([], null)).toEqual([])
  })
})

describe('estimateEtaSeconds', () => {
  it('按窗口内平均速度估算', () => {
    // 10 秒内又收到 1MB（速度 100KB/s），总量 5MB、已到 2MB → 还差 3MB = 30 秒
    const samples = [
      { t: 1_000_000, received: 1_000_000 },
      { t: 1_010_000, received: 2_000_000 }
    ]
    expect(estimateEtaSeconds(samples, 5_000_000, 1_010_000)).toBe(30)
  })

  it('样本不足 / 没有增长 / 总量未知 → 不估算', () => {
    expect(estimateEtaSeconds([], 1000)).toBeNull()
    expect(estimateEtaSeconds([{ t: 0, received: 10 }], 1000)).toBeNull()
    expect(estimateEtaSeconds([{ t: 0, received: 10 }, { t: 1000, received: 10 }], 1000)).toBeNull()
    expect(estimateEtaSeconds([{ t: 0, received: 10 }, { t: 1000, received: 20 }], 0)).toBeNull()
  })

  it('已经到量 → 0（即将完成）', () => {
    const samples = [{ t: 0, received: 990 }, { t: 1000, received: 1000 }]
    expect(estimateEtaSeconds(samples, 1000, 1000)).toBe(0)
  })
})

describe('formatEtaText', () => {
  it('分/秒的读法', () => {
    expect(formatEtaText(45)).toBe('约剩余 45 秒')
    expect(formatEtaText(90)).toBe('约剩余 1 分 30 秒')
    expect(formatEtaText(120)).toBe('约剩余 2 分钟')
    expect(formatEtaText(0)).toBe('即将完成')
    expect(formatEtaText(null)).toBe('')
  })
})
