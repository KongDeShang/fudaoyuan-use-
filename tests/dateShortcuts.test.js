import { describe, it, expect } from 'vitest'
import { rangeShortcuts, singleDateShortcuts } from '../src/renderer/src/utils/dateShortcuts.js'

/**
 * D1（2.3.4）：日期区间快捷项。口径钉两件事：
 * ① 本周从**周一起始**（中国习惯；getDay 的 0 是周日，算错会从周日开始）；
 * ② value 是**函数**（Element Plus 约定）—— 面板开着跨零点也现算，不是快照。
 */
const fmt = (d) => {
  const x = d instanceof Date ? d : new Date(d)
  const p = (n) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`
}

describe('rangeShortcuts', () => {
  it('四个快捷项：今天/昨天/本周/本月，value 都是函数', () => {
    const list = rangeShortcuts()
    expect(list.map(s => s.text)).toEqual(['今天', '昨天', '本周', '本月'])
    for (const s of list) expect(typeof s.value).toBe('function')
  })

  it('今天 = [今天, 今天]；昨天同理（都是零点起算的 Date）', () => {
    const [t] = rangeShortcuts()[0].value()
    const [y1, y2] = rangeShortcuts()[1].value()
    expect(fmt(t)).toBe(fmt(new Date()))
    expect(fmt(y1)).toBe(fmt(y2))
    expect(fmt(y1)).toBe(fmt(new Date(Date.now() - 86400000)))
    // 零点：今天的起点不带时间尾巴，区间筛选才不会漏掉当天
    expect(t.getHours()).toBe(0)
    expect(t.getMinutes()).toBe(0)
  })

  it('本周从周一起始（周日打开时，"本周"的起点是 6 天前那个周一）', () => {
    const [mon, end] = rangeShortcuts()[2].value()
    expect(mon.getDay()).toBe(1)              // 周一
    expect(fmt(end)).toBe(fmt(new Date()))    // 到今天
    // 周日当天：monday 应是 6 天前（而不是当天）
    const now = new Date()
    if (now.getDay() === 0) {
      // 比较两个“日期零点”的日历天数；直接拿下午的 now 和周一零点相减会在四舍五入时变成 7。
      const todayStart = new Date(fmt(now) + 'T00:00:00')
      expect(Math.round((todayStart - mon) / 86400000)).toBe(6)
    }
  })

  it('本月从 1 号到今天', () => {
    const [first, end] = rangeShortcuts()[3].value()
    expect(first.getDate()).toBe(1)
    expect(fmt(end)).toBe(fmt(new Date()))
  })
})

describe('singleDateShortcuts', () => {
  it('今天/昨天两项，value 返回单个 Date', () => {
    const list = singleDateShortcuts()
    expect(list.map(s => s.text)).toEqual(['今天', '昨天'])
    expect(list[0].value()).toBeInstanceOf(Date)
    expect(fmt(list[0].value())).toBe(fmt(new Date()))
  })
})
