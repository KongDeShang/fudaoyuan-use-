import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * useIncrementalList 的源码守卫（迁入 tests/static，遵守静态守卫政策）。
 * 锁住组合式函数的三件行为：哨兵 + IntersectionObserver、reset 回第一页、
 * keep-alive 激活与卸载时观察器的重连/断开。
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const src = readFileSync(join(root, 'src/renderer/src/utils/useIncrementalList.js'), 'utf8')

describe('useIncrementalList 源码守卫', () => {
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
