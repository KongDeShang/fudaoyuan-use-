import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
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

/**
 * 源码守卫：高度表必须是响应式的。
 *
 * 组件里 `offsets` 是从 `heights` 算出来的 computed。若 heights 是普通 Map，
 * `heights.set(i, h)` 不会触发依赖 —— 动态行高模式下「测量后写回高度表」
 * 这一步等于没写，列表永远按估算行高排。症状是展开详情后下方内容重叠或露白，
 * 而纯函数测试（上面那些）全绿：它们直接调 buildOffsets，绕过了响应式这一层。
 *
 * 没有装 jsdom / @vue/test-utils，所以这条只能在源码上守 —— 它守的是
 * 「heights 被 reactive 包住」这个形状，而不是真实重渲染行为。
 */
describe('VirtualList.vue 源码守卫', () => {
  const src = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), '../src/renderer/src/components/data-display/VirtualList.vue'),
    'utf8'
  )

  it('heights 用 reactive(new Map()) 声明', () => {
    const m = src.match(/const\s+heights\s*=\s*([^\n]+)/)
    expect(m, '没找到 heights 的声明，守卫已失效').toBeTruthy()
    expect(m[1]).toContain('reactive(')
  })

  it('从 vue 里真的 import 了 reactive', () => {
    const m = src.match(/import\s*\{([^}]+)\}\s*from\s*'vue'/)
    expect(m).toBeTruthy()
    expect(m[1]).toContain('reactive')
  })

  it('offsets 确实依赖 heights（守卫的前提还在）', () => {
    expect(src).toMatch(/buildOffsets\(\s*heights/)
  })

  it('行 ref / 高度表都用绝对索引作 key（2.3.4 回归守卫）', () => {
    // buildOffsets 按**绝对索引**取高度表；若 setRowRef 用窗口内相对索引作 key，
    // 滚动一屏后测量值落到错误的行上，前缀和错位、行重叠（invalidate 同理永远落空）
    expect(src).toMatch(/setRowRef\s*\(\s*i\s*\)\s*\{[\s\S]*?range\.value\.start\s*\+\s*i/)
    expect(src).toMatch(/rowEls\.forEach\(\(el,\s*abs\)/)
    expect(src).toMatch(/heights\.set\(\s*abs,/)
  })
})
