import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { incrementalSlice } from '../src/renderer/src/utils/useIncrementalList.js'

/**
 * P4-1「统一虚拟滚动」：把 Students.vue 的哨兵式增量渲染抽成可复用的
 * useIncrementalList。纯函数在 node 下直接测；组合式函数的行为用源码守卫锁住
 * （哨兵 + IntersectionObserver + keep-alive 重连 + reset 回到第一页）。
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

describe('useIncrementalList 源码守卫', () => {
  const src = readFileSync(
    new URL('../src/renderer/src/utils/useIncrementalList.js', import.meta.url),
    'utf8'
  )

  it('用 IntersectionObserver + 底部哨兵做追加式渲染', () => {
    expect(src).toContain('IntersectionObserver')
    expect(src).toContain('sentinel')
    expect(src).toContain('rootMargin')
  })

  it('reset 回到第一页，ensureObserve 重连哨兵（keep-alive 激活也重连）', () => {
    expect(src).toContain('renderedCount.value = pageSize')
    expect(src).toContain('observer.disconnect()')
    expect(src).toContain('observer.observe(sentinel.value)')
    expect(src).toContain('onActivated(ensureObserve)')
  })

  it('卸载时断开观察器，不留悬挂引用', () => {
    expect(src).toContain('onBeforeUnmount')
    expect(src).toContain('observer.disconnect()')
  })
})
