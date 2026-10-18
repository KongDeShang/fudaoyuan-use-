import { describe, it, expect } from 'vitest'
import {
  MONTH_CELL_LIMIT,
  WEEKDAY_LABELS,
  WEEK_CELL_LIMIT,
  dayText,
  monthCells,
  monthTitle,
  weekCells,
  weekTitle
} from '../src/renderer/src/utils/calendarGrid.js'

/**
 * 日历格子（周视图 / 月视图）。
 *
 * 这一层从 Tasks.vue 的 computed 里搬出来，是为了让"日历上到底画了什么"
 * 能被测：那四个 bug 里最难发现的一个（备忘录只在截止日当天露一次面）
 * 就藏在这里面。
 */

const node = (o) => ({ id: 'n1', title: '日程', category: '学校活动', startDate: '', endDate: '', ...o })
const task = (o) => ({ id: 't1', title: '备忘录', status: 'todo', priority: 'P1', dueDate: '', ...o })

const cellOf = (cells, dateStr) => cells.find(c => c.dateStr === dateStr)
const titlesIn = (cells, dateStr) => (cellOf(cells, dateStr)?.events || []).map(e => e.title)

/** 两种视图产出的格子必须是**同一个形状** —— 模板只有一份，靠的就是这个 */
const CELL_KEYS = ['dateStr', 'day', 'events', 'hiddenCount', 'isCurrentMonth', 'isToday', 'isWeekend', 'key', 'visibleEvents']

describe('月视图的 42 格', () => {
  const cells = monthCells(2026, 9, { todayStr: '2026-10-08' }) // 2026 年 10 月

  it('永远是 42 格，每格形状一致（模板一份）', () => {
    expect(cells).toHaveLength(42)
    for (const c of cells) expect(Object.keys(c).sort(), c.key).toEqual(CELL_KEYS)
  })

  it('2026-10-01 是周四，所以前面补 9/28~9/30 三格；31 天；后面补到 42', () => {
    expect(cells.slice(0, 3).map(c => c.key)).toEqual(['p28', 'p29', 'p30'])
    expect(cells.slice(0, 3).map(c => c.day)).toEqual([28, 29, 30])
    expect(cells[3].dateStr).toBe('2026-10-01')
    expect(cells.filter(c => c.isCurrentMonth)).toHaveLength(31)
  })

  it('补白格是空的：点不动、不画事件、也不算今天', () => {
    const fillers = cells.filter(c => !c.isCurrentMonth)
    expect(fillers).toHaveLength(11)
    for (const c of fillers) {
      expect(c.dateStr).toBe('')
      expect(c.events).toEqual([])
      expect(c.isToday).toBe(false)
    }
  })

  it('今天这一格标出来，别的格不标', () => {
    expect(cells.filter(c => c.isToday).map(c => c.dateStr)).toEqual(['2026-10-08'])
  })

  it('周末两列按真实星期标', () => {
    // 2026-10-01 周四 → 10-03 / 10-04 是周六周日
    expect(cellOf(cells, '2026-10-03').isWeekend).toBe(true)
    expect(cellOf(cells, '2026-10-04').isWeekend).toBe(true)
    expect(cellOf(cells, '2026-10-05').isWeekend).toBe(false) // 周一
    expect(cellOf(cells, '2026-10-11').isWeekend).toBe(true)  // 周日
  })
})

describe('周视图的 7 格', () => {
  const cells = weekCells('2026-10-08', { todayStr: '2026-10-08' }) // 周四

  it('周一到周日，7 格都是"真格子"', () => {
    expect(cells.map(c => c.dateStr)).toEqual([
      '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08',
      '2026-10-09', '2026-10-10', '2026-10-11'
    ])
    for (const c of cells) {
      expect(c.isCurrentMonth).toBe(true)
      expect(Object.keys(c).sort()).toEqual(CELL_KEYS)
    }
  })

  it('星期与列号对得上：第 1 列是周一', () => {
    expect(cells.map(c => new Date(`${c.dateStr}T00:00:00`).getDay())).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(WEEKDAY_LABELS).toEqual(['一', '二', '三', '四', '五', '六', '日'])
  })

  it('读不出来的日期 → 空数组，不抛', () => {
    expect(weekCells('')).toEqual([])
    expect(weekCells('不是日期')).toEqual([])
  })

  it('周视图一格比月视图放得下更多条', () => {
    expect(WEEK_CELL_LIMIT).toBeGreaterThan(MONTH_CELL_LIMIT)
  })
})

describe('标题写法', () => {
  it('月视图：2026年 10月', () => {
    expect(monthTitle(2026, 9)).toBe('2026年 10月')
    expect(monthTitle(2026, 0)).toBe('2026年 1月')
  })

  it('周视图：周一 ~ 周日', () => {
    expect(weekTitle('2026-10-08')).toBe('10月5日 – 10月11日')
  })

  it('日期文字不补零（1月5日，不是 01月05日）', () => {
    expect(dayText('2026-01-05')).toBe('1月5日')
    expect(dayText('')).toBe('')
  })
})

describe('日程按区间铺满每一天', () => {
  const nodes = [node({ id: 'a', title: '国庆假期', startDate: '2026-10-01', endDate: '2026-10-07' })]
  const cells = monthCells(2026, 9, { nodes, todayStr: '2026-10-08' })

  it('7 天的假期在 7 个格子里都看得见', () => {
    for (const d of ['2026-10-01', '2026-10-04', '2026-10-07']) {
      expect(titlesIn(cells, d), d).toEqual(['国庆假期'])
    }
  })

  it('区间之外的日子不画（前一天、后一天都没有）', () => {
    expect(titlesIn(cells, '2026-10-08')).toEqual([])
    expect(titlesIn(cells, '2026-09-30')).toEqual([])  // 补白格
  })

  it('一天的日程只出现在那一天', () => {
    const one = monthCells(2026, 9, {
      nodes: [node({ id: 'b', title: '班会', startDate: '2026-10-14', endDate: '2026-10-14' })],
      todayStr: '2026-10-08'
    })
    expect(titlesIn(one, '2026-10-14')).toEqual(['班会'])
    expect(titlesIn(one, '2026-10-13')).toEqual([])
  })

  it('老记录只有 date 也照样铺（读时回落，不做迁移）', () => {
    const legacy = monthCells(2026, 9, {
      nodes: [{ id: 'c', title: '老日程', date: '2026-10-06' }],
      todayStr: '2026-10-08'
    })
    expect(titlesIn(legacy, '2026-10-06')).toEqual(['老日程'])
  })

  it('没有开始日的日程不属于任何一天（不会挤进 1 号）', () => {
    const undated = monthCells(2026, 9, {
      nodes: [node({ id: 'd', title: '待排期', startDate: '', endDate: '' })],
      todayStr: '2026-10-08'
    })
    expect(undated.every(c => c.events.length === 0)).toBe(true)
  })
})

describe('备忘录在日历上：截止日当天 + 逾期未完成', () => {
  const TODAY = '2026-10-08'
  const cells = monthCells(2026, 9, {
    tasks: [
      task({ id: 't1', title: '交材料', dueDate: '2026-10-05' }),          // 逾期未完成
      task({ id: 't2', title: '今天的事', dueDate: '2026-10-08' }),        // 当天
      task({ id: 't3', title: '下周的事', dueDate: '2026-10-20' }),        // 还没到
      task({ id: 't4', title: '做完的', dueDate: '2026-10-05', status: 'done' })
    ],
    todayStr: TODAY
  })

  it('截止日当天出现', () => {
    expect(titlesIn(cells, '2026-10-08')).toContain('今天的事')
  })

  it('逾期未完成的从截止日一直挂到今天 —— 这是原先最要命的那一条', () => {
    // 原写法 `t.dueDate === dateStr`：10-05 那天没翻开日历，这条就再也不出现了
    for (const d of ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08']) {
      expect(titlesIn(cells, d), d).toContain('交材料')
    }
  })

  it('但**不往将来铺**：明天及以后不再挂着它', () => {
    for (const d of ['2026-10-09', '2026-10-31']) {
      expect(titlesIn(cells, d), d).not.toContain('交材料')
    }
  })

  it('还没到截止日的不提前出现（只在它自己那一天）', () => {
    expect(titlesIn(cells, '2026-10-08')).not.toContain('下周的事')
    expect(titlesIn(cells, '2026-10-19')).not.toContain('下周的事')
    expect(titlesIn(cells, '2026-10-20')).toContain('下周的事')
  })

  it('做完的就不再挂了，哪怕截止日早过了', () => {
    expect(titlesIn(cells, '2026-10-08')).not.toContain('做完的')
    expect(titlesIn(cells, '2026-10-05')).not.toContain('做完的')
  })

  it('没有截止日的备忘录不上日历', () => {
    const none = monthCells(2026, 9, { tasks: [task({ title: '没有日期' })], todayStr: TODAY })
    expect(none.every(c => c.events.length === 0)).toBe(true)
  })
})

describe('格子内的事件', () => {
  it('日程在前、备忘录在后（日程是"天"级的，备忘录是"这一格的事"）', () => {
    const cells = monthCells(2026, 9, {
      nodes: [node({ id: 'a', title: '运动会', startDate: '2026-10-15', endDate: '2026-10-15' })],
      tasks: [task({ id: 't1', title: '报名表', dueDate: '2026-10-15' })],
      todayStr: '2026-10-08'
    })
    const kinds = cellOf(cells, '2026-10-15').events.map(e => e.kind)
    expect(kinds).toEqual(['schedule', 'memo'])
  })

  it('每个事件有自己的 key，日程与备忘录不会撞车', () => {
    const cells = monthCells(2026, 9, {
      nodes: [node({ id: 'same', title: '日程', startDate: '2026-10-15', endDate: '2026-10-15' })],
      tasks: [task({ id: 'same', title: '备忘录', dueDate: '2026-10-15' })],
      todayStr: '2026-10-08'
    })
    const keys = cellOf(cells, '2026-10-15').events.map(e => e.key)
    expect(new Set(keys).size).toBe(2)
  })

  it('备忘录事件带上优先级与完成态（日历上要区分样式）', () => {
    const cells = monthCells(2026, 9, {
      tasks: [task({ id: 't1', title: '急事', dueDate: '2026-10-08', priority: 'P0', status: 'doing' })],
      todayStr: '2026-10-08'
    })
    const evt = cellOf(cells, '2026-10-08').events[0]
    expect(evt).toMatchObject({ kind: 'memo', title: '急事', priority: 'P0', done: false, dueDate: '2026-10-08' })
  })

  it('空入参不抛：不传 nodes / tasks / todayStr', () => {
    expect(() => monthCells(2026, 9)).not.toThrow()
    expect(() => weekCells('2026-10-08')).not.toThrow()
    expect(monthCells(2026, 9).every(c => c.events.length === 0)).toBe(true)
  })

  it('显式传 todayStr 才认今天 —— 注入是为了让用例不随运行日期漂移', () => {
    const cells = monthCells(2026, 9, { todayStr: '2099-01-01' })
    expect(cells.some(c => c.isToday)).toBe(false)
  })
})

describe('格子内事件的折叠（visibleEvents / hiddenCount）', () => {
  const fourNodes = Array.from({ length: 4 }, (_, i) =>
    node({ id: `n${i}`, title: `日程${i + 1}`, startDate: '2026-10-15', endDate: '2026-10-15' })
  )

  it('月视图一格里最多画 2 条，第 3 条起折成 +N，完整 events 仍在', () => {
    const cell = cellOf(monthCells(2026, 9, { nodes: fourNodes, todayStr: '2026-10-08' }), '2026-10-15')
    expect(cell.events).toHaveLength(4)
    expect(cell.visibleEvents).toHaveLength(MONTH_CELL_LIMIT)
    expect(cell.hiddenCount).toBe(2)
    // 完整清单没被折叠吞掉 —— 当日详情 / 测试仍读得到全部
    expect(cell.visibleEvents.map(e => e.title)).toEqual(['日程1', '日程2'])
  })

  it('周视图一格比月视图放得下更多条，超出的同样给 +N', () => {
    const cell = cellOf(weekCells('2026-10-12', { nodes: fourNodes, todayStr: '2026-10-08' }), '2026-10-15')
    expect(cell.visibleEvents).toHaveLength(WEEK_CELL_LIMIT)
    expect(cell.hiddenCount).toBe(0)

    const six = Array.from({ length: 6 }, (_, i) =>
      node({ id: `m${i}`, title: `日程${i + 1}`, startDate: '2026-10-15', endDate: '2026-10-15' })
    )
    const overflow = cellOf(weekCells('2026-10-12', { nodes: six, todayStr: '2026-10-08' }), '2026-10-15')
    expect(overflow.visibleEvents).toHaveLength(WEEK_CELL_LIMIT)
    expect(overflow.hiddenCount).toBe(2)
  })

  it('不足上限时 hiddenCount 为 0，visibleEvents 与 events 等长', () => {
    const cell = cellOf(
      monthCells(2026, 9, { nodes: [node({ id: 'x', title: '一条', startDate: '2026-10-15', endDate: '2026-10-15' })], todayStr: '2026-10-08' }),
      '2026-10-15'
    )
    expect(cell.hiddenCount).toBe(0)
    expect(cell.visibleEvents).toHaveLength(1)
  })

  it('补白格也有 visibleEvents / hiddenCount，模板读起来不炸', () => {
    const filler = monthCells(2026, 9, { todayStr: '2026-10-08' }).find(c => !c.isCurrentMonth)
    expect(filler.visibleEvents).toEqual([])
    expect(filler.hiddenCount).toBe(0)
  })
})
