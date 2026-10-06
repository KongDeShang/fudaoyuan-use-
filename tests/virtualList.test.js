import { describe, it, expect } from 'vitest'
import { buildOffsets, rangeAt } from '../src/renderer/src/utils/virtualList'

describe('virtualList 虚拟滚动计算', () => {
  it('固定行高：偏移是等差前缀和', () => {
    const o = buildOffsets(new Map(), 5, 40)
    expect([...o]).toEqual([0, 40, 80, 120, 160, 200])
  })

  it('混合高度：偏移累计各行的真实高度', () => {
    const h = new Map([[1, 100], [3, 20]])
    const o = buildOffsets(h, 5, 40)
    expect([...o]).toEqual([0, 40, 140, 180, 200, 240])
  })

  it('滚动位置落在行中段时从该行开始渲染', () => {
    const o = buildOffsets(new Map(), 100, 40)
    // scrollTop=90 时第 0~1 行（0-80）已滚出，首可见行 index=2
    const r = rangeAt(o, 100, 90, 300, 0)
    expect(r.start).toBe(2)
    // 300 高能放下 90→390：行 2..9 顶部 <390，行 9 部分可见 → end=10
    expect(r.end).toBe(10)
  })

  it('overscan 向上下扩展渲染范围', () => {
    const o = buildOffsets(new Map(), 100, 40)
    const r = rangeAt(o, 100, 90, 300, 3)
    expect(r.start).toBe(0) // 2-3= -1 → 0
    expect(r.end).toBe(13)  // 10+3
  })

  it('空列表返回空区间与零高度', () => {
    const o = buildOffsets(new Map(), 0, 40)
    const r = rangeAt(o, 0, 0, 300, 6)
    expect(r).toEqual({ start: 0, end: 0, totalHeight: 0, paddingTop: 0, paddingBottom: 0 })
  })

  it('滚动超出底部被夹紧，不越界', () => {
    const o = buildOffsets(new Map(), 10, 40)
    const r = rangeAt(o, 10, 1e6, 300, 6)
    expect(r.start).toBe(3) // 首可见行=9（无可视行），往前 6 行缓冲
    expect(r.end).toBe(10)
    expect(r.totalHeight).toBe(400)
  })

  it('paddingBottom = 总高 - 末渲染行顶部偏移（保持滚动条正确）', () => {
    const o = buildOffsets(new Map(), 10, 40)
    const r = rangeAt(o, 10, 80, 200, 0)
    // start=2(80), end=7(280>=280) → 渲染 2..6
    expect(r.paddingTop).toBe(80)
    expect(r.paddingBottom).toBe(400 - 280)
  })

  it('单行超高（展开详情）时该行本身完整渲染', () => {
    const h = new Map([[3, 240]])
    const o = buildOffsets(h, 6, 48)
    const r = rangeAt(o, 6, 144, 240, 0) // 行3顶=144，可见区 144-384
    expect(r.start).toBe(3)
    expect(r.end).toBe(4) // 行4（384）恰在底边，行5不可见
  })
})
