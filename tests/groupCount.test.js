import { describe, it, expect } from 'vitest'
import { groupCount, byLabel } from '../src/renderer/src/utils/group.js'

/**
 * `groupCount` 是从十几次"遍历累加 → Object.entries → sort"里回收出来的
 * 纯函数。测试只关心两件事：
 *   1. 它跟原来那种写法**结果一致**（含顺序）；
 *   2. 原来那种写法在数字样式的键上有个反直觉的行为，这里不复现它。
 */

const rec = (cls, name = '某') => ({ class: cls, name })
const byClass = (r) => r.class

describe('groupCount', () => {
  it('按 keyOf 计数，默认按 label 升序', () => {
    const list = [rec('B班'), rec('A班'), rec('B班'), rec('C班')]
    expect(groupCount(list, byClass)).toEqual([
      { key: 'A班', label: 'A班', count: 1 },
      { key: 'B班', label: 'B班', count: 2 },
      { key: 'C班', label: 'C班', count: 1 }
    ])
  })

  it('labelOf 只改显示文字，key 保持原样（钻取时用的是 key）', () => {
    const list = [rec('2026-10'), rec('2026-09')]
    expect(groupCount(list, byClass, { labelOf: (k) => `${k} 月` })).toEqual([
      { key: '2026-09', label: '2026-09 月', count: 1 },
      { key: '2026-10', label: '2026-10 月', count: 1 }
    ])
  })

  it('自定义排序优先于默认排序', () => {
    const list = [rec('A班'), rec('B班')]
    expect(groupCount(list, byClass, { sort: (a, b) => b.label.localeCompare(a.label) }).map(g => g.key))
      .toEqual(['B班', 'A班'])
  })

  it('数字样式的键不会被"提前并数值排序"（普通对象 map 的老毛病）', () => {
    // 原来的 `const map = {}; map[k] = ...` 写法里，键 '2022' 属于数组下标，
    // 遍历时会跑到 'A班' 前面 —— 跟插入顺序无关。Map 不会。
    const list = [rec('B班'), rec('2022'), rec('A班')]
    expect(groupCount(list, byClass, { sort: (a, b) => 0 }).map(g => g.key))
      .toEqual(['B班', '2022', 'A班'])
  })

  it('label 是数字时默认排序不抛，按字符串序排（不是数值序）', () => {
    const list = [{ w: 2 }, { w: 10 }, { w: 2 }]
    const out = groupCount(list, (r) => r.w)
    // '10' < '2'：这是字符串比较，跟原来各处 .localeCompare 的行为一致
    expect(out.map(g => [g.key, g.count])).toEqual([[10, 1], [2, 2]])
  })

  it('空数组给空结果，不是 null', () => {
    expect(groupCount([], byClass)).toEqual([])
  })

  it('skipEmptyKey 跳过没有键的记录（心理台账按周/月分组用）', () => {
    const list = [{ d: '2026-10-01' }, { d: '' }, { d: undefined }, { d: '2026-10-01' }]
    const keyOf = (r) => r.d
    expect(groupCount(list, keyOf, { skipEmptyKey: true })).toEqual([
      { key: '2026-10-01', label: '2026-10-01', count: 2 }
    ])
    // 不跳过时，空键归成一组（键为 null/undefined/''，各自一组，不与别的混）
    expect(groupCount(list, keyOf).reduce((n, g) => n + g.count, 0)).toBe(4)
  })

  it('byLabel 就是默认排序，可以显式传给别处复用', () => {
    expect(byLabel({ label: 'a' }, { label: 'b' })).toBeLessThan(0)
  })
})
