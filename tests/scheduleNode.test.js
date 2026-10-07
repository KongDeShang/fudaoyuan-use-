import { describe, it, expect } from 'vitest'
import {
  NODE_STATE_LABELS,
  nodeEnd,
  nodeRangeLabel,
  nodeStart,
  nodeState,
  nodeWithinRange
} from '../src/renderer/src/utils/scheduleNode.js'

/**
 * 日程的读数口径。
 *
 * 这四条读法原先散在 Tasks.vue 里各写一遍，其中一条**写错了**：
 * `if (!s) return 'done'` —— 缺开始日的日程被判成「已结束」。用户建了一条
 * 还没定日期的日程，回头看见它灰着、写着"已结束"，还说"我明明建过"。
 * 所以这里钉住的不是"函数能跑"，是**这几句话的边界到底在哪**：
 *   · 缺开始日 → 单独一档（日期待补），不是已结束；
 *   · 只有开始日的记录，结束日就是开始日（与日历的"只占一天"一致）；
 *   · 区间两端都算在里面（当天开始、当天结束都还是"进行中"）；
 *   · 老记录只有 `date` 也读得出来（D2：读时回落，不改老数据）。
 */

// 全部按显式传入的"今天"算，别让用例的结论随真实日期变
const T = '2026-10-08'

describe('nodeStart / nodeEnd —— 一条日程占哪几天', () => {
  it('新数据读 startDate / endDate', () => {
    const n = { startDate: '2026-10-05', endDate: '2026-10-07' }
    expect(nodeStart(n)).toBe('2026-10-05')
    expect(nodeEnd(n)).toBe('2026-10-07')
  })

  it('老数据（只有 date）读得出来', () => {
    expect(nodeStart({ date: '2026-10-05' })).toBe('2026-10-05')
    expect(nodeEnd({ date: '2026-10-05' })).toBe('2026-10-05')
  })

  it('startDate 为空串时回落到 date（迁移到一半的记录）', () => {
    expect(nodeStart({ startDate: '', date: '2026-10-05' })).toBe('2026-10-05')
    expect(nodeEnd({ startDate: '', date: '2026-10-05' })).toBe('2026-10-05')
  })

  it('没有结束日 → 结束日就是开始日（一天的事）', () => {
    // 原先这里返回空串，于是列表印成「2026-10-05 ~ 」（尾巴空着），
    // 而日历按"只占一天"画 —— 同一条记录两个说法
    expect(nodeEnd({ startDate: '2026-10-05' })).toBe('2026-10-05')
    expect(nodeEnd({ startDate: '2026-10-05', endDate: '' })).toBe('2026-10-05')
  })

  it('连开始日都没有 → 空串（不是 NaN、不是今天）', () => {
    expect(nodeStart({})).toBe('')
    expect(nodeEnd({})).toBe('')
    expect(nodeStart(null)).toBe('')
    expect(nodeEnd(undefined)).toBe('')
  })

  it('结束日比开始日早这种脏数据也不抛（读的时候不修数据，编辑时才落定）', () => {
    expect(nodeEnd({ startDate: '2026-10-07', endDate: '2026-10-05' })).toBe('2026-10-05')
  })
})

describe('nodeRangeLabel —— 列表里那行日期文字', () => {
  it('一天就写一天，跨天的写「起 ~ 止」', () => {
    expect(nodeRangeLabel({ startDate: '2026-10-05' })).toBe('2026-10-05')
    expect(nodeRangeLabel({ startDate: '2026-10-05', endDate: '2026-10-05' })).toBe('2026-10-05')
    expect(nodeRangeLabel({ startDate: '2026-10-05', endDate: '2026-10-07' })).toBe('2026-10-05 ~ 2026-10-07')
  })

  it('缺开始日 → 空串（列表那边不印半截日期，改印「日期待补」）', () => {
    expect(nodeRangeLabel({})).toBe('')
    expect(nodeRangeLabel({ endDate: '2026-10-07' })).toBe('')
  })
})

describe('nodeWithinRange —— 某一天在不在区间里', () => {
  const span = { startDate: '2026-10-05', endDate: '2026-10-07' }

  it('两端都算在里面', () => {
    expect(nodeWithinRange(span, '2026-10-05')).toBe(true)
    expect(nodeWithinRange(span, '2026-10-06')).toBe(true)
    expect(nodeWithinRange(span, '2026-10-07')).toBe(true)
  })

  it('区间外不算', () => {
    expect(nodeWithinRange(span, '2026-10-04')).toBe(false)
    expect(nodeWithinRange(span, '2026-10-08')).toBe(false)
  })

  it('只有开始日的记录，就占那一天', () => {
    expect(nodeWithinRange({ startDate: '2026-10-05' }, '2026-10-05')).toBe(true)
    expect(nodeWithinRange({ startDate: '2026-10-05' }, '2026-10-06')).toBe(false)
  })

  it('老记录（只有 date）只占那一天', () => {
    expect(nodeWithinRange({ date: '2026-10-05' }, '2026-10-05')).toBe(true)
    expect(nodeWithinRange({ date: '2026-10-05' }, '2026-10-06')).toBe(false)
  })

  it('没有开始日的记录**不属于任何一天**（日历上哪一格都不该出现它）', () => {
    expect(nodeWithinRange({}, '2026-10-05')).toBe(false)
    expect(nodeWithinRange(null, '2026-10-05')).toBe(false)
    expect(nodeWithinRange(span, '')).toBe(false)
    expect(nodeWithinRange(span, null)).toBe(false)
  })

  it('口径是 ISO 字符串比大小 —— 所以写进库里的日期必须是补零的', () => {
    // '2026-10-5' > '2026-10-05'（第 9 位 '5' > '0'）。落库前都过 dateStr() 补零，
    // 这里把这个前提写成断言：不补零的日期比大小是错的，不能靠它。
    expect(nodeWithinRange({ startDate: '2026-10-05' }, '2026-10-05')).toBe(true)
    expect(nodeWithinRange({ startDate: '2026-10-05' }, '2026-10-5')).toBe(false)
  })
})

describe('nodeState —— 这条日程现在处于哪一步', () => {
  it('缺开始日 → 单独一档「日期待补」，**不是「已结束」**', () => {
    // 这就是那个真 bug：原先第一句是 if (!s) return 'done'
    expect(nodeState({}, T)).toBe('unscheduled')
    expect(nodeState({ title: '还没排期' }, T)).toBe('unscheduled')
    expect(nodeState(null, T)).toBe('unscheduled')
    expect(NODE_STATE_LABELS.unscheduled).toBe('日期待补')
    expect(NODE_STATE_LABELS.unscheduled).not.toBe(NODE_STATE_LABELS.done)
  })

  it('还没到开始日 → 未开始', () => {
    expect(nodeState({ startDate: '2026-10-09' }, T)).toBe('upcoming')
    expect(nodeState({ startDate: '2026-10-09', endDate: '2026-10-11' }, T)).toBe('upcoming')
  })

  it('开始日当天 → 进行中（不是"未开始"，也不是"已结束"）', () => {
    expect(nodeState({ startDate: T }, T)).toBe('ongoing')
    expect(nodeState({ startDate: T, endDate: '2026-10-10' }, T)).toBe('ongoing')
  })

  it('结束日当天还算是进行中，过了结束日才算结束', () => {
    expect(nodeState({ startDate: '2026-10-05', endDate: T }, T)).toBe('ongoing')
    expect(nodeState({ startDate: '2026-10-05', endDate: '2026-10-07' }, T)).toBe('done')
  })

  it('只给开始日（一天的事）：当天进行中，第二天就结束', () => {
    expect(nodeState({ startDate: T }, T)).toBe('ongoing')
    expect(nodeState({ startDate: '2026-10-05' }, T)).toBe('done')
  })

  it('老记录（只有 date）一样判得出来', () => {
    expect(nodeState({ date: T }, T)).toBe('ongoing')
    expect(nodeState({ date: '2026-10-05' }, T)).toBe('done')
    expect(nodeState({ date: '2026-10-09' }, T)).toBe('upcoming')
  })

  it('"今天"是从参数来的（页面传当天的 00:00），不读真实时钟', () => {
    const n = { startDate: '2020-01-01', endDate: '2020-01-02' }
    expect(nodeState(n, '2020-01-01')).toBe('ongoing')
    expect(nodeState(n, '2030-01-01')).toBe('done')
    expect(nodeState(n, '2010-01-01')).toBe('upcoming')
  })

  it('四档的字都在（列表上直接印它）', () => {
    expect(NODE_STATE_LABELS).toEqual({
      ongoing: '进行中', upcoming: '未开始', done: '已结束', unscheduled: '日期待补'
    })
  })

  it('四个状态键就是这四个（多一个没标签的档 = 列表上会印出 undefined）', () => {
    const keys = new Set(['ongoing', 'upcoming', 'done', 'unscheduled'])
    for (const [k, v] of Object.entries(NODE_STATE_LABELS)) {
      expect(keys.has(k), k).toBe(true)
      expect(v, k).toBeTruthy()
    }
    expect(Object.keys(NODE_STATE_LABELS)).toHaveLength(keys.size)
  })
})
