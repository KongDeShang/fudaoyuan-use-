import { describe, it, expect } from 'vitest'
import { incrementalSlice } from '../src/renderer/src/utils/useIncrementalList.js'

/**
 * P4-1「统一虚拟滚动」：useIncrementalList 的纯函数部分（incrementalSlice）。
 * 组合式函数的哨兵/观察器/keep-alive 重连行为在 tests/static 用源码守卫锁住。
 */

describe('incrementalSlice 纯函数', () => {
  it('只取前 count 项', () => {
    expect(incrementalSlice([1, 2, 3, 4], 2)).toEqual([1, 2])
  })

  it('count 超过长度时返回全部', () => {
    expect(incrementalSlice([1, 2], 10)).toEqual([1, 2])
  })

  it('非数组一律按空数组处理', () => {
    expect(incrementalSlice(null, 3)).toEqual([])
    expect(incrementalSlice(undefined, 3)).toEqual([])
    expect(incrementalSlice('ab', 3)).toEqual([])
  })

  it('count 为 0 或负数时返回空数组', () => {
    expect(incrementalSlice([1, 2], 0)).toEqual([])
    expect(incrementalSlice([1, 2], -1)).toEqual([])
  })
})
